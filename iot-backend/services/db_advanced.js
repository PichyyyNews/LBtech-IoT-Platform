import { ObjectId } from 'mongodb'
import {
  SQL_TYPE_MAP,
  validateSqlIdentifier,
  validateMongoCollection,
  quotePgIdent,
  quoteMysqlIdent,
  runAsStudent,
  listTables,
  parseMongoCommand
} from './db_provisioner.js'

const FK_ACTIONS = new Set(['CASCADE', 'SET NULL', 'RESTRICT', 'NO ACTION'])

function resolveModifySqlType(engine, rawType) {
  const key = String(rawType || 'VARCHAR').toUpperCase()
  if (engine === 'mysql') {
    if (key === 'DATETIME') return 'DATETIME'
    return SQL_TYPE_MAP.mysql[key] || SQL_TYPE_MAP.mysql.VARCHAR
  }
  if (key === 'DATETIME') return 'TIMESTAMP'
  return SQL_TYPE_MAP.postgres[key] || SQL_TYPE_MAP.postgres.VARCHAR
}

function sanitizeDefaultClause(defaultValue, engine) {
  if (defaultValue === undefined || defaultValue === null) return ''
  const trimmed = String(defaultValue).trim()
  if (!trimmed) return ''
  const upper = trimmed.toUpperCase()
  if (upper === 'NULL') return 'DEFAULT NULL'
  if (upper === 'CURRENT_TIMESTAMP') return 'DEFAULT CURRENT_TIMESTAMP'
  if (upper === 'TRUE' || upper === 'FALSE') {
    return engine === 'mysql' ? `DEFAULT ${upper === 'TRUE' ? 1 : 0}` : `DEFAULT ${upper}`
  }
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return `DEFAULT ${trimmed}`
  }
  const escaped = trimmed.replace(/\\/g, '\\\\').replace(/'/g, "''")
  return `DEFAULT '${escaped}'`
}

// =========================================================================
// SQL & MONGO STATEMENT SPLITTER
// =========================================================================

export function splitSqlStatements(sqlText) {
  const src = String(sqlText || '')
  const out = []
  let buf = ''
  let i = 0
  let inSingle = false
  let inDouble = false
  let inBacktick = false
  let dollarTag = null

  while (i < src.length) {
    const ch = src[i]
    const next = src[i + 1]

    if (dollarTag) {
      if (src.startsWith(dollarTag, i)) {
        buf += dollarTag
        i += dollarTag.length
        dollarTag = null
        continue
      }
      buf += ch
      i++
      continue
    }

    if (!inSingle && !inDouble && !inBacktick) {
      // Line comment (-- or #)
      if ((ch === '-' && next === '-') || ch === '#') {
        while (i < src.length && src[i] !== '\n') i++
        continue
      }
      // Block comment /* ... */
      if (ch === '/' && next === '*') {
        i += 2
        while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++
        i += 2
        buf += ' '
        continue
      }
      // Postgres $tag$ dollar-quoted literal
      if (ch === '$') {
        const match = src.slice(i).match(/^\$([a-zA-Z_][a-zA-Z0-9_]*)?\$/)
        if (match) {
          dollarTag = match[0]
          buf += dollarTag
          i += dollarTag.length
          continue
        }
      }
      if (ch === ';') {
        const stmt = buf.trim()
        if (stmt) out.push(stmt)
        buf = ''
        i++
        continue
      }
    }

    if (ch === "'" && !inDouble && !inBacktick) {
      if (inSingle && next === "'") {
        buf += "''"
        i += 2
        continue
      }
      if (inSingle && i > 0 && src[i - 1] === '\\') {
        buf += ch
        i++
        continue
      }
      inSingle = !inSingle
    } else if (ch === '"' && !inSingle && !inBacktick) {
      if (inDouble && i > 0 && src[i - 1] === '\\') {
        buf += ch
        i++
        continue
      }
      inDouble = !inDouble
    } else if (ch === '`' && !inSingle && !inDouble) {
      inBacktick = !inBacktick
    }

    buf += ch
    i++
  }

  const tail = buf.trim()
  if (tail) out.push(tail)
  return out
}

function splitMongoCommands(rawText) {
  const src = String(rawText || '').trim()
  if (!src) return []
  if (src.startsWith('{') || src.startsWith('[')) {
    return [src]
  }
  const cmds = []
  let buf = ''
  let depthParen = 0
  let depthBrace = 0
  let depthBracket = 0
  let inStr = false
  let strChar = ''

  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inStr) {
      buf += ch
      if (ch === strChar && src[i - 1] !== '\\') inStr = false
      continue
    }
    if (ch === '"' || ch === "'") {
      inStr = true
      strChar = ch
      buf += ch
      continue
    }
    if (ch === '(') depthParen++
    else if (ch === ')' && depthParen > 0) depthParen--
    else if (ch === '{') depthBrace++
    else if (ch === '}' && depthBrace > 0) depthBrace--
    else if (ch === '[') depthBracket++
    else if (ch === ']' && depthBracket > 0) depthBracket--

    if (ch === ';' && depthParen === 0 && depthBrace === 0 && depthBracket === 0) {
      const s = buf.trim()
      if (s) cmds.push(s)
      buf = ''
      continue
    }
    buf += ch
  }
  const tail = buf.trim()
  if (tail) cmds.push(tail)
  return cmds
}

// =========================================================================
// SCHEMA STRUCTURE, INDEXES, FOREIGN KEYS & ER GRAPH
// =========================================================================

export async function getTableStructure(record, tableName) {
  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mysql') {
      const tbl = validateSqlIdentifier(tableName)
      const [colRows] = await conn.query(`SHOW FULL COLUMNS FROM ${quoteMysqlIdent(tbl)}`)
      const columns = colRows.map(c => ({
        name: c.Field,
        type: c.Type,
        nullable: c.Null === 'YES',
        primaryKey: c.Key === 'PRI',
        autoIncrement: String(c.Extra || '').includes('auto_increment'),
        defaultValue: c.Default
      }))

      const [idxRows] = await conn.query(`SHOW INDEX FROM ${quoteMysqlIdent(tbl)}`)
      const idxMap = {}
      for (const r of idxRows) {
        const keyName = r.Key_name
        if (!idxMap[keyName]) {
          idxMap[keyName] = {
            name: keyName,
            unique: Number(r.Non_unique) === 0,
            primary: keyName === 'PRIMARY',
            type: r.Index_type || 'BTREE',
            columns: []
          }
        }
        idxMap[keyName].columns.push(r.Column_name)
      }

      const [fkRows] = await conn.query(
        `SELECT kcu.CONSTRAINT_NAME AS constraintName,
                kcu.COLUMN_NAME AS colName,
                kcu.REFERENCED_TABLE_NAME AS refTable,
                kcu.REFERENCED_COLUMN_NAME AS refColumn,
                rc.DELETE_RULE AS onDelete,
                rc.UPDATE_RULE AS onUpdate
         FROM information_schema.KEY_COLUMN_USAGE kcu
         LEFT JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
           ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
          AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
          AND rc.TABLE_NAME = kcu.TABLE_NAME
         WHERE kcu.TABLE_SCHEMA = ? AND kcu.TABLE_NAME = ? AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
         ORDER BY kcu.CONSTRAINT_NAME, kcu.ORDINAL_POSITION`,
        [record.dbName, tbl]
      )
      const foreignKeys = fkRows.map(f => ({
        constraintName: f.constraintName,
        column: f.colName,
        refTable: f.refTable,
        refColumn: f.refColumn,
        onDelete: f.onDelete || 'NO ACTION',
        onUpdate: f.onUpdate || 'NO ACTION'
      }))

      return { table: tbl, columns, indexes: Object.values(idxMap), foreignKeys }
    }

    if (record.engine === 'postgres') {
      const tbl = validateSqlIdentifier(tableName)
      const colRes = await conn.query(
        `SELECT column_name, data_type, is_nullable, column_default
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = $1
         ORDER BY ordinal_position`,
        [tbl]
      )
      const pkRes = await conn.query(
        `SELECT kcu.column_name
         FROM information_schema.table_constraints tc
         JOIN information_schema.key_column_usage kcu
           ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
         WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = 'public' AND tc.table_name = $1`,
        [tbl]
      )
      const pkSet = new Set(pkRes.rows.map(r => r.column_name))
      const columns = colRes.rows.map(c => ({
        name: c.column_name,
        type: c.data_type,
        nullable: c.is_nullable === 'YES',
        primaryKey: pkSet.has(c.column_name),
        autoIncrement: String(c.column_default || '').startsWith('nextval('),
        defaultValue: c.column_default
      }))

      const idxRes = await conn.query(
        `SELECT i.relname AS index_name,
                ix.indisunique AS is_unique,
                ix.indisprimary AS is_primary,
                am.amname AS index_type,
                array_agg(a.attname ORDER BY array_position(ix.indkey::int2[], a.attnum)) AS cols
         FROM pg_class t
         JOIN pg_namespace ns ON ns.oid = t.relnamespace
         JOIN pg_index ix ON t.oid = ix.indrelid
         JOIN pg_class i ON i.oid = ix.indexrelid
         JOIN pg_am am ON i.relam = am.oid
         JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(ix.indkey)
         WHERE ns.nspname = 'public' AND t.relname = $1
         GROUP BY i.relname, ix.indisunique, ix.indisprimary, am.amname
         ORDER BY ix.indisprimary DESC, i.relname ASC`,
        [tbl]
      )
      const indexes = idxRes.rows.map(r => ({
        name: r.index_name,
        unique: Boolean(r.is_unique),
        primary: Boolean(r.is_primary),
        type: String(r.index_type || 'btree').toUpperCase(),
        columns: Array.isArray(r.cols) ? r.cols : []
      }))

      const fkRuleMap = { a: 'NO ACTION', r: 'RESTRICT', c: 'CASCADE', n: 'SET NULL', d: 'SET DEFAULT' }
      const fkRes = await conn.query(
        `SELECT con.conname AS constraint_name,
                att_from.attname AS column_name,
                rel_to.relname AS ref_table,
                att_to.attname AS ref_column,
                con.confdeltype AS del_code,
                con.confupdtype AS upd_code
         FROM pg_constraint con
         JOIN pg_class rel_from ON rel_from.oid = con.conrelid
         JOIN pg_namespace ns ON ns.oid = rel_from.relnamespace
         JOIN pg_class rel_to ON rel_to.oid = con.confrelid
         JOIN unnest(con.conkey, con.confkey) WITH ORDINALITY AS k(from_num, to_num, ord) ON TRUE
         JOIN pg_attribute att_from ON att_from.attrelid = con.conrelid AND att_from.attnum = k.from_num
         JOIN pg_attribute att_to ON att_to.attrelid = con.confrelid AND att_to.attnum = k.to_num
         WHERE con.contype = 'f' AND ns.nspname = 'public' AND rel_from.relname = $1
         ORDER BY con.conname, k.ord`,
        [tbl]
      )
      const foreignKeys = fkRes.rows.map(r => ({
        constraintName: r.constraint_name,
        column: r.column_name,
        refTable: r.ref_table,
        refColumn: r.ref_column,
        onDelete: fkRuleMap[r.del_code] || 'NO ACTION',
        onUpdate: fkRuleMap[r.upd_code] || 'NO ACTION'
      }))

      return { table: tbl, columns, indexes, foreignKeys }
    }

    // MongoDB
    const colName = validateMongoCollection(tableName)
    const collection = conn.collection(colName)
    const sampleDocs = await collection.find({}, { maxTimeMS: 2000 }).limit(10).toArray().catch(() => [])
    const fieldTypes = new Map([['_id', 'ObjectId']])
    for (const doc of sampleDocs) {
      for (const k of Object.keys(doc)) {
        if (k === '_id') continue
        const val = doc[k]
        const t = val === null ? 'null' : Array.isArray(val) ? 'array' : typeof val
        if (!fieldTypes.has(k)) fieldTypes.set(k, t)
      }
    }
    const columns = Array.from(fieldTypes.entries()).map(([name, type]) => ({
      name,
      type,
      nullable: name !== '_id',
      primaryKey: name === '_id',
      autoIncrement: name === '_id',
      defaultValue: null
    }))
    const rawIdx = await collection.indexes().catch(() => [])
    const indexes = rawIdx.map(idx => ({
      name: idx.name,
      unique: Boolean(idx.unique || idx.name === '_id_'),
      primary: idx.name === '_id_',
      type: Object.values(idx.key || {}).includes('text') ? 'TEXT' : 'BTREE',
      columns: Object.keys(idx.key || {})
    }))
    return { table: colName, columns, indexes, foreignKeys: [] }
  })
}

export async function getSchemaGraph(record) {
  const tables = await listTables(record)
  if (record.engine === 'mongodb') {
    return { tables, relations: [] }
  }

  const relations = await runAsStudent(record, async (conn) => {
    if (record.engine === 'mysql') {
      const [rows] = await conn.query(
        `SELECT kcu.CONSTRAINT_NAME AS constraintName,
                kcu.TABLE_NAME AS fromTable,
                kcu.COLUMN_NAME AS fromColumn,
                kcu.REFERENCED_TABLE_NAME AS toTable,
                kcu.REFERENCED_COLUMN_NAME AS toColumn,
                rc.DELETE_RULE AS onDelete,
                rc.UPDATE_RULE AS onUpdate
         FROM information_schema.KEY_COLUMN_USAGE kcu
         LEFT JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
           ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
          AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
          AND rc.TABLE_NAME = kcu.TABLE_NAME
         WHERE kcu.TABLE_SCHEMA = ? AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
         ORDER BY kcu.TABLE_NAME, kcu.CONSTRAINT_NAME`,
        [record.dbName]
      )
      return rows.map(r => ({
        constraintName: r.constraintName,
        fromTable: r.fromTable,
        fromColumn: r.fromColumn,
        toTable: r.toTable,
        toColumn: r.toColumn,
        onDelete: r.onDelete || 'NO ACTION',
        onUpdate: r.onUpdate || 'NO ACTION'
      }))
    }

    const fkRuleMap = { a: 'NO ACTION', r: 'RESTRICT', c: 'CASCADE', n: 'SET NULL', d: 'SET DEFAULT' }
    const res = await conn.query(
      `SELECT con.conname AS constraint_name,
              rel_from.relname AS from_table,
              att_from.attname AS from_column,
              rel_to.relname AS to_table,
              att_to.attname AS to_column,
              con.confdeltype AS del_code,
              con.confupdtype AS upd_code
       FROM pg_constraint con
       JOIN pg_class rel_from ON rel_from.oid = con.conrelid
       JOIN pg_namespace ns ON ns.oid = rel_from.relnamespace
       JOIN pg_class rel_to ON rel_to.oid = con.confrelid
       JOIN unnest(con.conkey, con.confkey) WITH ORDINALITY AS k(from_num, to_num, ord) ON TRUE
       JOIN pg_attribute att_from ON att_from.attrelid = con.conrelid AND att_from.attnum = k.from_num
       JOIN pg_attribute att_to ON att_to.attrelid = con.confrelid AND att_to.attnum = k.to_num
       WHERE con.contype = 'f' AND ns.nspname = 'public'
       ORDER BY rel_from.relname, con.conname, k.ord`
    )
    return res.rows.map(r => ({
      constraintName: r.constraint_name,
      fromTable: r.from_table,
      fromColumn: r.from_column,
      toTable: r.to_table,
      toColumn: r.to_column,
      onDelete: fkRuleMap[r.del_code] || 'NO ACTION',
      onUpdate: fkRuleMap[r.upd_code] || 'NO ACTION'
    }))
  })

  return { tables, relations }
}

// =========================================================================
// ALTER TABLE / COLLECTION OPERATIONS
// =========================================================================

export async function alterTable(record, tableName, op = {}) {
  const action = String(op.action || '').trim()
  if (!action) throw new Error('กรุณาระบุ action ที่ต้องการปรับปรุงโครงสร้าง')

  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mongodb') {
      const colName = validateMongoCollection(tableName)
      const col = conn.collection(colName)

      if (action === 'renameTable') {
        const nextName = validateMongoCollection(op.newName)
        await col.rename(nextName)
        return { message: `เปลี่ยนชื่อ Collection เป็น "${nextName}" สำเร็จ`, newName: nextName }
      }
      if (action === 'truncateTable') {
        const res = await col.deleteMany({}, { maxTimeMS: 4000 })
        return { message: `ล้างข้อมูลใน "${colName}" สำเร็จ (${res.deletedCount} documents)` }
      }
      if (action === 'addIndex') {
        const fields = Array.isArray(op.columns) ? op.columns : []
        if (fields.length === 0) throw new Error('กรุณาระบุ Field ที่ต้องการสร้าง Index')
        const spec = {}
        for (const f of fields) {
          const cleanField = String(f || '').trim()
          if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(cleanField)) throw new Error(`ชื่อ Field ไม่ถูกต้อง: ${cleanField}`)
          spec[cleanField] = 1
        }
        const idxName = await col.createIndex(spec, { unique: Boolean(op.unique) })
        return { message: `สร้าง Index "${idxName}" สำเร็จ` }
      }
      if (action === 'dropIndex') {
        const idxName = String(op.indexName || '').trim()
        if (!idxName || idxName === '_id_') throw new Error('ไม่สามารถลบ Index _id_ ได้')
        await col.dropIndex(idxName)
        return { message: `ลบ Index "${idxName}" สำเร็จ` }
      }
      throw new Error(`MongoDB ไม่รองรับคำสั่งโครงสร้าง: ${action}`)
    }

    const tbl = validateSqlIdentifier(tableName, 'ชื่อตาราง')
    const q = record.engine === 'mysql' ? quoteMysqlIdent : quotePgIdent
    const qTbl = q(tbl)

    if (action === 'renameTable') {
      const nextName = validateSqlIdentifier(op.newName, 'ชื่อตารางใหม่')
      const sql = record.engine === 'mysql'
        ? `RENAME TABLE ${qTbl} TO ${q(nextName)}`
        : `ALTER TABLE ${qTbl} RENAME TO ${q(nextName)}`
      await conn.query(sql)
      return { message: `เปลี่ยนชื่อตารางเป็น "${nextName}" สำเร็จ`, newName: nextName }
    }

    if (action === 'truncateTable') {
      await conn.query(`TRUNCATE TABLE ${qTbl}`)
      return { message: `ล้างข้อมูลทั้งหมดในตาราง "${tbl}" เรียบร้อยแล้ว` }
    }

    if (action === 'addColumn') {
      const colName = validateSqlIdentifier(op.name, 'ชื่อคอลัมน์')
      const sqlType = resolveModifySqlType(record.engine, op.type)
      const nullSql = op.nullable === false ? 'NOT NULL' : ''
      const defSql = sanitizeDefaultClause(op.defaultValue, record.engine)
      const parts = [q(colName), sqlType, nullSql, defSql].filter(Boolean).join(' ')
      await conn.query(`ALTER TABLE ${qTbl} ADD COLUMN ${parts}`)
      return { message: `เพิ่มคอลัมน์ "${colName}" สำเร็จ` }
    }

    if (action === 'dropColumn') {
      const colName = validateSqlIdentifier(op.name, 'ชื่อคอลัมน์')
      await conn.query(`ALTER TABLE ${qTbl} DROP COLUMN ${q(colName)}`)
      return { message: `ลบคอลัมน์ "${colName}" สำเร็จ` }
    }

    if (action === 'renameColumn') {
      const oldName = validateSqlIdentifier(op.oldName, 'ชื่อคอลัมน์เดิม')
      const newName = validateSqlIdentifier(op.newName, 'ชื่อคอลัมน์ใหม่')
      await conn.query(`ALTER TABLE ${qTbl} RENAME COLUMN ${q(oldName)} TO ${q(newName)}`)
      return { message: `เปลี่ยนชื่อคอลัมน์เป็น "${newName}" สำเร็จ` }
    }

    if (action === 'modifyColumn') {
      const colName = validateSqlIdentifier(op.name, 'ชื่อคอลัมน์')
      const sqlType = resolveModifySqlType(record.engine, op.type)
      if (record.engine === 'mysql') {
        const nullSql = op.nullable === false ? 'NOT NULL' : 'NULL'
        await conn.query(`ALTER TABLE ${qTbl} MODIFY COLUMN ${q(colName)} ${sqlType} ${nullSql}`)
      } else {
        await conn.query(`ALTER TABLE ${qTbl} ALTER COLUMN ${q(colName)} TYPE ${sqlType} USING ${q(colName)}::${sqlType}`)
        await conn.query(`ALTER TABLE ${qTbl} ALTER COLUMN ${q(colName)} ${op.nullable === false ? 'SET NOT NULL' : 'DROP NOT NULL'}`)
      }
      return { message: `แก้ไขคอลัมน์ "${colName}" สำเร็จ` }
    }

    if (action === 'addIndex') {
      const cols = Array.isArray(op.columns) ? op.columns.map(c => validateSqlIdentifier(c, 'คอลัมน์ Index')) : []
      if (cols.length === 0) throw new Error('กรุณาเลือกอย่างน้อย 1 คอลัมน์สำหรับ Index')
      const rawIdxName = String(op.indexName || `idx_${tbl}_${cols[0]}_${Date.now().toString().slice(-4)}`).trim()
      const idxName = validateSqlIdentifier(rawIdxName, 'ชื่อ Index')
      const uniqueSql = op.unique ? 'UNIQUE ' : ''
      const colSql = cols.map(q).join(', ')
      await conn.query(`CREATE ${uniqueSql}INDEX ${q(idxName)} ON ${qTbl} (${colSql})`)
      return { message: `สร้าง Index "${idxName}" สำเร็จ` }
    }

    if (action === 'dropIndex') {
      const idxName = validateSqlIdentifier(op.indexName, 'ชื่อ Index')
      if (idxName.toUpperCase() === 'PRIMARY') throw new Error('ไม่สามารถลบ PRIMARY Key Index ด้วยคำสั่งนี้ได้')
      if (record.engine === 'mysql') {
        await conn.query(`DROP INDEX ${q(idxName)} ON ${qTbl}`)
      } else {
        await conn.query(`DROP INDEX ${q(idxName)}`)
      }
      return { message: `ลบ Index "${idxName}" สำเร็จ` }
    }

    if (action === 'addForeignKey') {
      const colName = validateSqlIdentifier(op.column, 'คอลัมน์ต้นทาง')
      const refTable = validateSqlIdentifier(op.refTable, 'ตารางปลายทาง')
      const refColumn = validateSqlIdentifier(op.refColumn, 'คอลัมน์ปลายทาง')
      const onDelete = FK_ACTIONS.has(String(op.onDelete || '').toUpperCase())
        ? String(op.onDelete).toUpperCase()
        : 'CASCADE'
      const onUpdate = FK_ACTIONS.has(String(op.onUpdate || '').toUpperCase())
        ? String(op.onUpdate).toUpperCase()
        : 'CASCADE'
      const rawFkName = String(op.constraintName || `fk_${tbl}_${colName}_${Date.now().toString().slice(-4)}`).trim()
      const fkName = validateSqlIdentifier(rawFkName, 'ชื่อ Foreign Key')

      await conn.query(
        `ALTER TABLE ${qTbl} ADD CONSTRAINT ${q(fkName)} FOREIGN KEY (${q(colName)}) REFERENCES ${q(refTable)} (${q(refColumn)}) ON DELETE ${onDelete} ON UPDATE ${onUpdate}`
      )
      return { message: `สร้าง Foreign Key "${fkName}" สำเร็จ` }
    }

    if (action === 'dropForeignKey') {
      const fkName = validateSqlIdentifier(op.constraintName, 'ชื่อ Foreign Key')
      if (record.engine === 'mysql') {
        await conn.query(`ALTER TABLE ${qTbl} DROP FOREIGN KEY ${q(fkName)}`)
      } else {
        await conn.query(`ALTER TABLE ${qTbl} DROP CONSTRAINT ${q(fkName)}`)
      }
      return { message: `ลบ Foreign Key "${fkName}" สำเร็จ` }
    }

    throw new Error(`ไม่รองรับ action: ${action}`)
  })
}

// =========================================================================
// BULK ROW OPERATIONS
// =========================================================================

export async function bulkDeleteRows(record, tableName, items = []) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('กรุณาเลือกอย่างน้อย 1 รายการที่ต้องการลบ')
  }
  const safeItems = items.slice(0, 200)

  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mongodb') {
      const colName = validateMongoCollection(tableName)
      const ids = safeItems
        .map(it => it.keyValue)
        .filter(v => v !== undefined && v !== null)
        .map(v => (ObjectId.isValid(v) && String(v).length === 24 ? new ObjectId(v) : v))
      if (ids.length === 0) throw new Error('ไม่พบ _id สำหรับลบ')
      const r = await conn.collection(colName).deleteMany({ _id: { $in: ids } }, { maxTimeMS: 4000 })
      return { deletedCount: r.deletedCount }
    }

    const tbl = validateSqlIdentifier(tableName)
    const firstKeyCol = safeItems.find(it => it.keyColumn)?.keyColumn

    if (record.engine === 'mysql') {
      if (!firstKeyCol) throw new Error('ตาราง MySQL ต้องมี Primary Key เพื่อลบหลายแถว')
      const pk = validateSqlIdentifier(firstKeyCol)
      const vals = safeItems.map(it => it.keyValue).filter(v => v !== undefined && v !== null)
      if (vals.length === 0) throw new Error('ไม่พบค่า Primary Key สำหรับลบ')
      const ph = vals.map(() => '?').join(', ')
      const [r] = await conn.query(
        `DELETE FROM ${quoteMysqlIdent(tbl)} WHERE ${quoteMysqlIdent(pk)} IN (${ph})`,
        vals
      )
      return { deletedCount: r.affectedRows || 0 }
    }

    // Postgres
    if (firstKeyCol) {
      const pk = validateSqlIdentifier(firstKeyCol)
      const vals = safeItems.map(it => it.keyValue).filter(v => v !== undefined && v !== null)
      const ph = vals.map((_, i) => `$${i + 1}`).join(', ')
      const r = await conn.query(
        `DELETE FROM ${quotePgIdent(tbl)} WHERE ${quotePgIdent(pk)} IN (${ph})`,
        vals
      )
      return { deletedCount: r.rowCount || 0 }
    }

    const ctids = safeItems.map(it => it.ctid).filter(Boolean)
    if (ctids.length === 0) throw new Error('ไม่พบ Primary Key หรือ ctid สำหรับลบ')
    const r = await conn.query(
      `DELETE FROM ${quotePgIdent(tbl)} WHERE ctid = ANY($1::tid[])`,
      [ctids]
    )
    return { deletedCount: r.rowCount || 0 }
  })
}

// =========================================================================
// MULTI-STATEMENT QUERY & EXPLAIN ENGINE
// =========================================================================

async function execMongoSingle(conn, rawCmd, { explain = false } = {}) {
  const start = Date.now()
  const cmd = parseMongoCommand(rawCmd)
  const colName = validateMongoCollection(cmd.collection)
  const action = cmd.action || 'find'

  if (action === 'createCollection') {
    await conn.createCollection(colName)
    return { columns: [], rows: [], rowCount: 0, affectedRows: 0, durationMs: Date.now() - start, message: `สร้าง Collection "${colName}" สำเร็จ` }
  }
  if (action === 'drop') {
    await conn.collection(colName).drop()
    return { columns: [], rows: [], rowCount: 0, affectedRows: 0, durationMs: Date.now() - start, message: `ลบ Collection "${colName}" สำเร็จ` }
  }

  const col = conn.collection(colName)

  if (explain && (action === 'find' || action === 'findOne' || action === 'countDocuments' || action === 'aggregate')) {
    let plan
    if (action === 'aggregate') {
      plan = await col.aggregate(Array.isArray(cmd.pipeline) ? cmd.pipeline : []).explain('executionStats')
    } else {
      plan = await col.find(cmd.filter || {}).explain('executionStats')
    }
    const planRow = {
      winningPlan: JSON.stringify(plan?.queryPlanner?.winningPlan || {}),
      nReturned: plan?.executionStats?.nReturned ?? '-',
      totalDocsExamined: plan?.executionStats?.totalDocsExamined ?? '-',
      executionTimeMillis: plan?.executionStats?.executionTimeMillis ?? '-'
    }
    return {
      columns: Object.keys(planRow),
      rows: [planRow],
      rowCount: 1,
      durationMs: Date.now() - start,
      message: 'EXPLAIN executionStats'
    }
  }

  if (action === 'find' || action === 'findOne') {
    const limit = Math.min(200, Number(cmd.limit) || (action === 'findOne' ? 1 : 50))
    const docs = await col.find(cmd.filter || {}, { maxTimeMS: 4000 }).limit(limit).toArray()
    const rows = docs.map(d => ({ ...d, _id: d._id instanceof ObjectId ? d._id.toHexString() : d._id }))
    const keySet = new Set()
    for (const r of rows) for (const k of Object.keys(r)) keySet.add(k)
    return {
      columns: Array.from(keySet),
      rows,
      rowCount: rows.length,
      durationMs: Date.now() - start,
      message: `พบ ${rows.length} Documents`
    }
  }
  if (action === 'countDocuments') {
    const cnt = await col.countDocuments(cmd.filter || {}, { maxTimeMS: 4000 })
    return { columns: ['count'], rows: [{ count: cnt }], rowCount: 1, durationMs: Date.now() - start, message: `จำนวนทั้งหมด ${cnt} Documents` }
  }
  if (action === 'insertOne') {
    const r = await col.insertOne(cmd.data || {}, { maxTimeMS: 4000 })
    return { columns: ['insertedId'], rows: [{ insertedId: String(r.insertedId) }], rowCount: 1, affectedRows: 1, durationMs: Date.now() - start, message: 'เพิ่ม Document สำเร็จ' }
  }
  if (action === 'insertMany') {
    const docs = Array.isArray(cmd.data) ? cmd.data : []
    const r = await col.insertMany(docs, { maxTimeMS: 4000 })
    return { columns: ['insertedCount'], rows: [{ insertedCount: r.insertedCount }], rowCount: 1, affectedRows: r.insertedCount, durationMs: Date.now() - start, message: `เพิ่ม ${r.insertedCount} Documents สำเร็จ` }
  }
  if (action === 'updateOne' || action === 'updateMany') {
    const upd = cmd.update || cmd.data || {}
    const payload = Object.keys(upd).some(k => k.startsWith('$')) ? upd : { $set: upd }
    const r = action === 'updateOne'
      ? await col.updateOne(cmd.filter || {}, payload, { maxTimeMS: 4000 })
      : await col.updateMany(cmd.filter || {}, payload, { maxTimeMS: 4000 })
    return { columns: ['matchedCount', 'modifiedCount'], rows: [{ matchedCount: r.matchedCount, modifiedCount: r.modifiedCount }], rowCount: 1, affectedRows: r.modifiedCount, durationMs: Date.now() - start, message: `อัปเดต ${r.modifiedCount} Documents` }
  }
  if (action === 'deleteOne' || action === 'deleteMany') {
    const r = action === 'deleteOne'
      ? await col.deleteOne(cmd.filter || {}, { maxTimeMS: 4000 })
      : await col.deleteMany(cmd.filter || {}, { maxTimeMS: 4000 })
    return { columns: ['deletedCount'], rows: [{ deletedCount: r.deletedCount }], rowCount: 1, affectedRows: r.deletedCount, durationMs: Date.now() - start, message: `ลบ ${r.deletedCount} Documents` }
  }
  if (action === 'aggregate') {
    const docs = await col.aggregate(Array.isArray(cmd.pipeline) ? cmd.pipeline : [], { maxTimeMS: 4000 }).toArray()
    const rows = docs.slice(0, 200).map(d => ({ ...d, _id: d._id instanceof ObjectId ? d._id.toHexString() : d._id }))
    const keySet = new Set()
    for (const r of rows) for (const k of Object.keys(r)) keySet.add(k)
    return { columns: Array.from(keySet), rows, rowCount: rows.length, durationMs: Date.now() - start, message: `คืนค่า ${rows.length} รายการ` }
  }

  throw new Error(`ไม่รองรับ action: ${action}`)
}

export async function runMultiQuery(record, rawQuery, { explain = false, maxStatements = 50 } = {}) {
  const input = String(rawQuery || '').trim()
  if (!input) throw new Error('กรุณากรอกคำสั่งก่อนรัน')
  const totalStart = Date.now()

  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mongodb') {
      const cmds = splitMongoCommands(input).slice(0, maxStatements)
      if (cmds.length === 0) throw new Error('ไม่พบคำสั่ง MongoDB ที่ถูกต้อง')
      const results = []
      for (let i = 0; i < cmds.length; i++) {
        const stmtStart = Date.now()
        try {
          const r = await execMongoSingle(conn, cmds[i], { explain: explain && i === 0 })
          results.push({ index: i + 1, sql: cmds[i], ok: true, ...r })
        } catch (err) {
          results.push({
            index: i + 1,
            sql: cmds[i],
            ok: false,
            columns: [],
            rows: [],
            rowCount: 0,
            durationMs: Date.now() - stmtStart,
            message: err.message,
            error: err.message
          })
          return {
            ok: false,
            error: `Statement #${i + 1}: ${err.message}`,
            results,
            columns: [],
            rows: [],
            rowCount: 0,
            durationMs: Date.now() - totalStart,
            message: err.message
          }
        }
      }
      const last = results[results.length - 1]
      return {
        ok: true,
        results,
        columns: last.columns,
        rows: last.rows,
        rowCount: last.rowCount,
        affectedRows: last.affectedRows ?? 0,
        durationMs: Date.now() - totalStart,
        message: results.length > 1 ? `รันสำเร็จ ${results.length} คำสั่ง` : last.message
      }
    }

    const statements = splitSqlStatements(input)
    if (statements.length === 0) throw new Error('ไม่พบคำสั่ง SQL ที่ถูกต้อง')
    if (statements.length > maxStatements) {
      throw new Error(`รันได้สูงสุด ${maxStatements} คำสั่งต่อครั้ง (พบ ${statements.length} คำสั่ง)`)
    }

    if (record.engine === 'mysql') {
      await conn.query(`SET SESSION max_execution_time = 5000`).catch(() => {})
    } else {
      await conn.query(`SET statement_timeout = 5000`).catch(() => {})
    }

    const targetStmts = explain ? [statements[0]] : statements
    const results = []

    for (let i = 0; i < targetStmts.length; i++) {
      let sqlStmt = targetStmts[i]
      if (explain) {
        sqlStmt = record.engine === 'mysql'
          ? (/^EXPLAIN\b/i.test(sqlStmt) ? sqlStmt : `EXPLAIN ${sqlStmt}`)
          : (/^EXPLAIN\b/i.test(sqlStmt) ? sqlStmt : `EXPLAIN (ANALYZE false, FORMAT TEXT) ${sqlStmt}`)
      }
      const stmtStart = Date.now()
      try {
        if (record.engine === 'mysql') {
          const [result, fields] = await conn.query(sqlStmt)
          const durationMs = Date.now() - stmtStart
          if (Array.isArray(result)) {
            const sliced = result.slice(0, 200)
            const columns = fields ? fields.map(f => f.name) : (sliced[0] ? Object.keys(sliced[0]) : [])
            results.push({
              index: i + 1,
              sql: sqlStmt,
              ok: true,
              columns,
              rows: sliced,
              rowCount: result.length,
              truncated: result.length > 200,
              durationMs,
              message: `คืนค่า ${result.length} แถว${result.length > 200 ? ' (แสดง 200 แถวแรก)' : ''}`
            })
          } else {
            results.push({
              index: i + 1,
              sql: sqlStmt,
              ok: true,
              columns: [],
              rows: [],
              rowCount: 0,
              affectedRows: result?.affectedRows ?? 0,
              durationMs,
              message: `สำเร็จ (affectedRows: ${result?.affectedRows ?? 0})`
            })
          }
        } else {
          const res = await conn.query(sqlStmt)
          const durationMs = Date.now() - stmtStart
          const rows = Array.isArray(res.rows) ? res.rows.slice(0, 200) : []
          const columns = res.fields ? res.fields.map(f => f.name) : (rows[0] ? Object.keys(rows[0]) : [])
          results.push({
            index: i + 1,
            sql: sqlStmt,
            ok: true,
            columns,
            rows,
            rowCount: res.rowCount ?? rows.length,
            affectedRows: res.rowCount ?? 0,
            truncated: Array.isArray(res.rows) && res.rows.length > 200,
            durationMs,
            message: columns.length > 0
              ? `คืนค่า ${rows.length} แถว (${res.command || 'OK'})`
              : `สำเร็จ (${res.command || 'OK'}, rowCount: ${res.rowCount ?? 0})`
          })
        }
      } catch (err) {
        results.push({
          index: i + 1,
          sql: sqlStmt,
          ok: false,
          columns: [],
          rows: [],
          rowCount: 0,
          durationMs: Date.now() - stmtStart,
          message: err.message,
          error: err.message
        })
        return {
          ok: false,
          error: `Statement #${i + 1}: ${err.message}`,
          results,
          columns: [],
          rows: [],
          rowCount: 0,
          durationMs: Date.now() - totalStart,
          message: err.message
        }
      }
    }

    const withRows = [...results].reverse().find(r => r.columns && r.columns.length > 0) || results[results.length - 1]
    return {
      ok: true,
      results,
      columns: withRows.columns,
      rows: withRows.rows,
      rowCount: withRows.rowCount,
      affectedRows: withRows.affectedRows ?? 0,
      truncated: withRows.truncated ?? false,
      durationMs: Date.now() - totalStart,
      message: results.length > 1 ? `รันสำเร็จครบ ${results.length} คำสั่ง` : withRows.message
    }
  })
}

// =========================================================================
// EXPORT & IMPORT (TABLE & FULL DATABASE)
// =========================================================================

function escapeCsvCell(val) {
  if (val === null || val === undefined) return ''
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function escapeSqlLiteral(val) {
  if (val === null || val === undefined) return 'NULL'
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL'
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE'
  if (val instanceof Date) return `'${val.toISOString().slice(0, 19).replace('T', ' ')}'`
  if (typeof val === 'object') {
    const s = JSON.stringify(val).replace(/\\/g, '\\\\').replace(/'/g, "''")
    return `'${s}'`
  }
  const s = String(val).replace(/\\/g, '\\\\').replace(/'/g, "''")
  return `'${s}'`
}

function rowsToCsv(columns, rows) {
  const header = columns.map(escapeCsvCell).join(',')
  const body = rows.map(r => columns.map(c => escapeCsvCell(r[c])).join(','))
  return [header, ...body].join('\r\n')
}

function rowsToSqlInserts(engine, tableName, columns, rows) {
  if (rows.length === 0 || columns.length === 0) return `-- No rows in ${tableName}\n`
  const q = engine === 'mysql' ? quoteMysqlIdent : quotePgIdent
  const colList = columns.map(q).join(', ')
  const lines = rows.map(r => {
    const vals = columns.map(c => escapeSqlLiteral(r[c])).join(', ')
    return `INSERT INTO ${q(tableName)} (${colList}) VALUES (${vals});`
  })
  return lines.join('\n') + '\n'
}

export async function exportTableData(record, tableName, { format = 'csv', limit = 5000 } = {}) {
  const safeLimit = Math.min(5000, Math.max(1, Number(limit) || 5000))
  const cleanFormat = ['csv', 'json', 'sql'].includes(String(format).toLowerCase())
    ? String(format).toLowerCase()
    : 'csv'

  return runAsStudent(record, async (conn) => {
    let columns = []
    let rows = []

    if (record.engine === 'mysql') {
      const tbl = validateSqlIdentifier(tableName)
      const [colRows] = await conn.query(`SHOW COLUMNS FROM ${quoteMysqlIdent(tbl)}`)
      columns = colRows.map(c => c.Field)
      const [dataRows] = await conn.query(`SELECT * FROM ${quoteMysqlIdent(tbl)} LIMIT ?`, [safeLimit])
      rows = dataRows
    } else if (record.engine === 'postgres') {
      const tbl = validateSqlIdentifier(tableName)
      const colRes = await conn.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
        [tbl]
      )
      columns = colRes.rows.map(c => c.column_name)
      const dataRes = await conn.query(`SELECT * FROM ${quotePgIdent(tbl)} LIMIT $1`, [safeLimit])
      rows = dataRes.rows
    } else {
      const colName = validateMongoCollection(tableName)
      if (cleanFormat === 'sql') throw new Error('MongoDB ไม่รองรับการ Export เป็น SQL (กรุณาเลือก CSV หรือ JSON)')
      const docs = await conn.collection(colName).find({}, { maxTimeMS: 5000 }).limit(safeLimit).toArray()
      rows = docs.map(d => ({ ...d, _id: d._id instanceof ObjectId ? d._id.toHexString() : d._id }))
      const keySet = new Set()
      for (const r of rows) for (const k of Object.keys(r)) keySet.add(k)
      columns = Array.from(keySet)
    }

    if (cleanFormat === 'json') {
      return {
        filename: `${tableName}.json`,
        mimeType: 'application/json; charset=utf-8',
        content: JSON.stringify(rows, null, 2),
        rowCount: rows.length
      }
    }
    if (cleanFormat === 'sql') {
      return {
        filename: `${tableName}.sql`,
        mimeType: 'application/sql; charset=utf-8',
        content: rowsToSqlInserts(record.engine, tableName, columns, rows),
        rowCount: rows.length
      }
    }
    return {
      filename: `${tableName}.csv`,
      mimeType: 'text/csv; charset=utf-8',
      content: '\uFEFF' + rowsToCsv(columns, rows),
      rowCount: rows.length
    }
  })
}

export async function exportDatabaseDump(record) {
  if (record.engine === 'mongodb') {
    return runAsStudent(record, async (conn) => {
      const cols = await conn.listCollections().toArray()
      const collections = {}
      for (const c of cols.sort((a, b) => a.name.localeCompare(b.name))) {
        const docs = await conn.collection(c.name).find({}, { maxTimeMS: 5000 }).limit(5000).toArray()
        const indexes = await conn.collection(c.name).indexes().catch(() => [])
        collections[c.name] = {
          indexes: indexes.filter(ix => ix.name !== '_id_'),
          documents: docs.map(d => ({ ...d, _id: d._id instanceof ObjectId ? d._id.toHexString() : d._id }))
        }
      }
      return {
        filename: `${record.dbName}_backup.json`,
        mimeType: 'application/json; charset=utf-8',
        content: JSON.stringify({
          engine: 'mongodb',
          dbName: record.dbName,
          exportedAt: new Date().toISOString(),
          collections
        }, null, 2)
      }
    })
  }

  const graph = await getSchemaGraph(record)
  return runAsStudent(record, async (conn) => {
    const chunks = [
      `-- LBTech IoT Platform ${record.engine.toUpperCase()} Dump`,
      `-- Database: ${record.dbName}`,
      `-- Exported: ${new Date().toISOString()}`,
      ''
    ]
    const q = record.engine === 'mysql' ? quoteMysqlIdent : quotePgIdent

    for (const tbl of graph.tables) {
      if (record.engine === 'mysql') {
        const [ddlRows] = await conn.query(`SHOW CREATE TABLE ${q(tbl.name)}`)
        const createSql = ddlRows[0]?.['Create Table'] || ''
        chunks.push(`DROP TABLE IF EXISTS ${q(tbl.name)};`)
        chunks.push(`${createSql};`)
      } else {
        const struct = await getTableStructure(record, tbl.name)
        const colDefs = struct.columns.map(c => {
          const nullStr = c.nullable ? '' : ' NOT NULL'
          const defStr = c.defaultValue ? ` DEFAULT ${c.defaultValue}` : ''
          return `  ${q(c.name)} ${c.type}${defStr}${nullStr}`
        })
        const pkCols = struct.columns.filter(c => c.primaryKey).map(c => q(c.name))
        if (pkCols.length > 0) colDefs.push(`  PRIMARY KEY (${pkCols.join(', ')})`)
        chunks.push(`DROP TABLE IF EXISTS ${q(tbl.name)} CASCADE;`)
        chunks.push(`CREATE TABLE ${q(tbl.name)} (\n${colDefs.join(',\n')}\n);`)
      }

      const [dataRows] = record.engine === 'mysql'
        ? await conn.query(`SELECT * FROM ${q(tbl.name)} LIMIT 5000`)
        : [(await conn.query(`SELECT * FROM ${q(tbl.name)} LIMIT 5000`)).rows]

      const cols = tbl.columns.map(c => c.name)
      chunks.push(rowsToSqlInserts(record.engine, tbl.name, cols, dataRows))
      chunks.push('')
    }

    if (record.engine === 'postgres' && graph.relations.length > 0) {
      chunks.push('-- Foreign Key Constraints')
      for (const rel of graph.relations) {
        chunks.push(
          `ALTER TABLE ${q(rel.fromTable)} ADD CONSTRAINT ${q(rel.constraintName)} FOREIGN KEY (${q(rel.fromColumn)}) REFERENCES ${q(rel.toTable)} (${q(rel.toColumn)}) ON DELETE ${rel.onDelete} ON UPDATE ${rel.onUpdate};`
        )
      }
    }

    return {
      filename: `${record.dbName}_backup.sql`,
      mimeType: 'application/sql; charset=utf-8',
      content: chunks.join('\n')
    }
  })
}

export async function importTableRows(record, tableName, rows = []) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('ไม่มีข้อมูลแถวที่ต้องการ Import')
  }
  const safeRows = rows.slice(0, 2000)

  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mongodb') {
      const colName = validateMongoCollection(tableName)
      const docs = safeRows.map(r => {
        const doc = { ...(r || {}) }
        if (doc._id === '' || doc._id === undefined || doc._id === null) delete doc._id
        return doc
      })
      const res = await conn.collection(colName).insertMany(docs, { maxTimeMS: 10000 })
      return { insertedCount: res.insertedCount }
    }

    const tbl = validateSqlIdentifier(tableName)
    const q = record.engine === 'mysql' ? quoteMysqlIdent : quotePgIdent

    // Gather column whitelist from real table schema
    const colNames = new Set()
    if (record.engine === 'mysql') {
      const [cRows] = await conn.query(`SHOW COLUMNS FROM ${q(tbl)}`)
      for (const c of cRows) colNames.add(c.Field)
    } else {
      const cRes = await conn.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
        [tbl]
      )
      for (const c of cRes.rows) colNames.add(c.column_name)
    }

    const cols = Object.keys(safeRows[0] || {}).filter(k => colNames.has(k))
    if (cols.length === 0) {
      throw new Error('ไม่พบชื่อคอลัมน์ในไฟล์ที่ตรงกับโครงสร้างตารางเป้าหมาย')
    }

    let insertedCount = 0
    await conn.query('BEGIN')
    try {
      const colSql = cols.map(q).join(', ')
      for (const row of safeRows) {
        const vals = cols.map(c => (row[c] === undefined || row[c] === '' ? null : row[c]))
        if (record.engine === 'mysql') {
          const ph = vals.map(() => '?').join(', ')
          await conn.query(`INSERT INTO ${q(tbl)} (${colSql}) VALUES (${ph})`, vals)
        } else {
          const ph = vals.map((_, idx) => `$${idx + 1}`).join(', ')
          await conn.query(`INSERT INTO ${q(tbl)} (${colSql}) VALUES (${ph})`, vals)
        }
        insertedCount++
      }
      await conn.query('COMMIT')
    } catch (err) {
      await conn.query('ROLLBACK').catch(() => {})
      throw err
    }

    return { insertedCount }
  })
}

export async function importScript(record, { content, format }) {
  const raw = String(content || '').trim()
  if (!raw) throw new Error('ไฟล์สคริปต์ว่างเปล่า')

  if (record.engine === 'mongodb' || format === 'json') {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || !parsed.collections) {
      throw new Error('รูปแบบ MongoDB Backup JSON ไม่ถูกต้อง (ต้องมี property collections)')
    }
    return runAsStudent(record, async (conn) => {
      let totalDocs = 0
      let colCount = 0
      for (const [colName, bundle] of Object.entries(parsed.collections)) {
        const cleanCol = validateMongoCollection(colName)
        await conn.createCollection(cleanCol).catch(() => {})
        const col = conn.collection(cleanCol)
        const docs = Array.isArray(bundle?.documents) ? bundle.documents.slice(0, 5000) : []
        if (docs.length > 0) {
          const normalized = docs.map(d => ({
            ...d,
            ...(d._id && ObjectId.isValid(d._id) && String(d._id).length === 24 ? { _id: new ObjectId(d._id) } : {})
          }))
          await col.insertMany(normalized, { ordered: false }).catch(() => {})
          totalDocs += normalized.length
        }
        colCount++
      }
      return { executedCount: colCount, message: `Restore สำเร็จ ${colCount} Collections (${totalDocs} Documents)` }
    })
  }

  const statements = splitSqlStatements(raw)
  if (statements.length === 0) throw new Error('ไม่พบคำสั่ง SQL ในไฟล์')
  if (statements.length > 500) {
    throw new Error(`ไฟล์สคริปต์มีคำสั่งมากเกินไป (${statements.length} คำสั่ง — รองรับสูงสุด 500 คำสั่งต่อครั้ง)`)
  }

  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mysql') {
      await conn.query(`SET SESSION max_execution_time = 10000`).catch(() => {})
    } else {
      await conn.query(`SET statement_timeout = 10000`).catch(() => {})
    }

    let executed = 0
    for (let i = 0; i < statements.length; i++) {
      try {
        await conn.query(statements[i])
        executed++
      } catch (err) {
        throw new Error(`Import หยุดที่คำสั่ง #${i + 1}: ${err.message}`)
      }
    }
    return { executedCount: executed, message: `Import สำเร็จครบ ${executed} คำสั่ง SQL` }
  })
}
