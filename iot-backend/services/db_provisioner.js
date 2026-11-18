import crypto from 'crypto'
import mysql from 'mysql2/promise'
import pg from 'pg'
import { MongoClient, ObjectId } from 'mongodb'

const { Pool: PgPool } = pg

export const SUPPORTED_ENGINES = ['mysql', 'postgres', 'mongodb']

const MYSQL_CFG = {
  host: process.env.MYSQL_HOST || 'mysql',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_ROOT_USER || 'root',
  password: process.env.MYSQL_ROOT_PASSWORD || 'Techniccom.MySQL2026!'
}

const PG_ADMIN_CFG = {
  host: process.env.POSTGRES_HOST || 'postgres',
  port: Number(process.env.POSTGRES_PORT || 5432),
  user: process.env.POSTGRES_USER || 'iotuser',
  password: process.env.POSTGRES_PASSWORD || 'Techniccom.Postgres2026!',
  database: 'postgres'
}

const MONGO_CFG = {
  host: process.env.MONGO_HOST || 'mongodb',
  port: Number(process.env.MONGO_PORT || 27017),
  user: process.env.MONGO_ROOT_USER || 'mongoadmin',
  password: process.env.MONGO_ROOT_PASSWORD || 'Techniccom.Mongo2026!'
}

export const SQL_TYPE_MAP = {
  mysql: {
    INT: 'INT',
    BIGINT: 'BIGINT',
    VARCHAR: 'VARCHAR(255)',
    TEXT: 'TEXT',
    DOUBLE: 'DOUBLE',
    BOOLEAN: 'TINYINT(1)',
    DATETIME: 'DATETIME DEFAULT CURRENT_TIMESTAMP',
    JSON: 'JSON'
  },
  postgres: {
    INT: 'INTEGER',
    BIGINT: 'BIGINT',
    VARCHAR: 'VARCHAR(255)',
    TEXT: 'TEXT',
    DOUBLE: 'DOUBLE PRECISION',
    BOOLEAN: 'BOOLEAN',
    DATETIME: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
    JSON: 'JSONB'
  }
}

export function generateStrongPassword(len = 16) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const bytes = crypto.randomBytes(len)
  let out = ''
  for (let i = 0; i < len; i++) {
    out += chars[bytes[i] % chars.length]
  }
  return out
}

export function validateSqlIdentifier(name, label = 'ชื่อตาราง/คอลัมน์') {
  const clean = String(name || '').trim()
  if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(clean)) {
    throw new Error(`${label}ต้องขึ้นต้นด้วยตัวอักษรหรือ _ และประกอบด้วย a-z, A-Z, 0-9, _ เท่านั้น (ไม่เกิน 64 ตัวอักษร)`)
  }
  return clean
}

export function validateMongoCollection(name) {
  const clean = String(name || '').trim()
  if (!/^[a-zA-Z_][a-zA-Z0-9_.-]{0,63}$/.test(clean) || clean.startsWith('system.')) {
    throw new Error('ชื่อ Collection ต้องขึ้นต้นด้วยตัวอักษรหรือ _ และไม่ขึ้นต้นด้วย system.')
  }
  return clean
}

export function buildCredentials(studentId, customPassword = '') {
  const raw = String(studentId || '').trim().toLowerCase()
  const slug = raw.replace(/[^a-z0-9]/g, '_').replace(/^_+|_+$/g, '').slice(0, 20) || 'student'
  const dbName = `db_${slug}`
  const username = `u_${slug}`

  let password = String(customPassword || '').trim()
  if (!password) {
    password = generateStrongPassword(16)
  } else {
    if (password.length < 6) {
      throw new Error('รหัสผ่านฐานข้อมูลต้องมีอย่างน้อย 6 ตัวอักษร')
    }
    if (/[\r\n\0'"]/.test(password)) {
      throw new Error('รหัสผ่านไม่ควรมีเครื่องหมายคำพูด (\' หรือ ") หรือการขึ้นบรรทัดใหม่')
    }
  }

  return { dbName, username, password }
}

export function quotePgIdent(ident) {
  return `"${String(ident).replace(/"/g, '""')}"`
}

export function quoteMysqlIdent(ident) {
  return `\`${String(ident).replace(/`/g, '``')}\``
}

function buildMongoUri(username, password, host, port, dbName, authSource = dbName) {
  return `mongodb://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(dbName)}?authSource=${encodeURIComponent(authSource)}`
}

async function withPgClient(cfg, fn) {
  const pool = new PgPool({ ...cfg, connectionTimeoutMillis: 4000, max: 2 })
  let client
  try {
    client = await pool.connect()
    return await fn(client)
  } finally {
    if (client) client.release()
    await pool.end().catch(() => {})
  }
}

async function withMysqlConn(cfg, fn) {
  const conn = await mysql.createConnection({
    ...cfg,
    connectTimeout: 4000,
    multipleStatements: false
  })
  try {
    return await fn(conn)
  } finally {
    await conn.end().catch(() => {})
  }
}

async function withMongoDb(uri, dbName, fn) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 4000 })
  try {
    await client.connect()
    return await fn(client.db(dbName), client)
  } finally {
    await client.close().catch(() => {})
  }
}

// =========================================================================
// PROVISIONING, PASSWORD RESET & WIPE
// =========================================================================

async function provisionMysql(dbName, username, password) {
  return withMysqlConn(MYSQL_CFG, async (conn) => {
    await conn.query(`CREATE DATABASE IF NOT EXISTS ${quoteMysqlIdent(dbName)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
    await conn.query(`CREATE USER IF NOT EXISTS ?@'%' IDENTIFIED BY ?`, [username, password])
    await conn.query(`ALTER USER ?@'%' IDENTIFIED BY ?`, [username, password])
    await conn.query(`GRANT ALL PRIVILEGES ON ${quoteMysqlIdent(dbName)}.* TO ?@'%'`, [username])
    await conn.query(`FLUSH PRIVILEGES`)
  })
}

async function provisionPostgres(dbName, username, password) {
  await withPgClient(PG_ADMIN_CFG, async (client) => {
    // Isolate core platform DBs from student roles
    for (const sysDb of ['lbtech_iot', 'litellm', 'postgres']) {
      await client.query(`REVOKE CONNECT ON DATABASE ${quotePgIdent(sysDb)} FROM PUBLIC`).catch(() => {})
    }

    const roleCheck = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = $1`, [username])
    const literalPass = password.replace(/'/g, "''")
    if (roleCheck.rowCount === 0) {
      await client.query(`CREATE ROLE ${quotePgIdent(username)} WITH LOGIN PASSWORD '${literalPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE`)
    } else {
      await client.query(`ALTER ROLE ${quotePgIdent(username)} WITH LOGIN PASSWORD '${literalPass}'`)
    }

    const dbCheck = await client.query(`SELECT 1 FROM pg_database WHERE datname = $1`, [dbName])
    if (dbCheck.rowCount === 0) {
      await client.query(`CREATE DATABASE ${quotePgIdent(dbName)} OWNER ${quotePgIdent(username)}`)
    } else {
      await client.query(`ALTER DATABASE ${quotePgIdent(dbName)} OWNER TO ${quotePgIdent(username)}`)
    }

    await client.query(`REVOKE ALL ON DATABASE ${quotePgIdent(dbName)} FROM PUBLIC`)
    await client.query(`GRANT ALL PRIVILEGES ON DATABASE ${quotePgIdent(dbName)} TO ${quotePgIdent(username)}`)
  })

  await withPgClient({ ...PG_ADMIN_CFG, database: dbName }, async (client) => {
    await client.query(`ALTER SCHEMA public OWNER TO ${quotePgIdent(username)}`)
    await client.query(`GRANT ALL ON SCHEMA public TO ${quotePgIdent(username)}`)
  })
}

async function provisionMongo(dbName, username, password) {
  const adminUri = buildMongoUri(MONGO_CFG.user, MONGO_CFG.password, MONGO_CFG.host, MONGO_CFG.port, 'admin', 'admin')
  return withMongoDb(adminUri, dbName, async (db) => {
    const roles = [
      { role: 'readWrite', db: dbName },
      { role: 'dbAdmin', db: dbName }
    ]
    const info = await db.command({ usersInfo: username }).catch(() => ({ users: [] }))
    if (info.users && info.users.length > 0) {
      await db.command({ updateUser: username, pwd: password, roles })
    } else {
      await db.command({ createUser: username, pwd: password, roles })
    }
  })
}

export async function provisionDatabase({ studentId, engine, password = '' }) {
  if (!SUPPORTED_ENGINES.includes(engine)) {
    throw new Error(`ไม่รองรับชนิดฐานข้อมูล: ${engine}`)
  }
  const creds = buildCredentials(studentId, password)
  if (engine === 'mysql') await provisionMysql(creds.dbName, creds.username, creds.password)
  if (engine === 'postgres') await provisionPostgres(creds.dbName, creds.username, creds.password)
  if (engine === 'mongodb') await provisionMongo(creds.dbName, creds.username, creds.password)

  return {
    studentId: String(studentId).trim(),
    engine,
    ...creds,
    createdAt: new Date().toISOString()
  }
}

export async function resetDatabasePassword({ record, newPassword = '' }) {
  const creds = buildCredentials(record.studentId, newPassword)
  if (record.engine === 'mysql') await provisionMysql(record.dbName, record.username, creds.password)
  if (record.engine === 'postgres') await provisionPostgres(record.dbName, record.username, creds.password)
  if (record.engine === 'mongodb') await provisionMongo(record.dbName, record.username, creds.password)
  return { ...record, password: creds.password }
}

export async function wipeDatabase(record) {
  const { engine, dbName, username, password } = record
  if (engine === 'mysql') {
    await withMysqlConn(MYSQL_CFG, async (conn) => {
      await conn.query(`DROP DATABASE IF EXISTS ${quoteMysqlIdent(dbName)}`)
      await conn.query(`CREATE DATABASE ${quoteMysqlIdent(dbName)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
      await conn.query(`GRANT ALL PRIVILEGES ON ${quoteMysqlIdent(dbName)}.* TO ?@'%'`, [username])
      await conn.query(`FLUSH PRIVILEGES`)
    })
  } else if (engine === 'postgres') {
    await withPgClient(PG_ADMIN_CFG, async (client) => {
      await client.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [dbName]).catch(() => {})
      await client.query(`DROP DATABASE IF EXISTS ${quotePgIdent(dbName)}`)
      await client.query(`CREATE DATABASE ${quotePgIdent(dbName)} OWNER ${quotePgIdent(username)}`)
      await client.query(`REVOKE ALL ON DATABASE ${quotePgIdent(dbName)} FROM PUBLIC`)
      await client.query(`GRANT ALL PRIVILEGES ON DATABASE ${quotePgIdent(dbName)} TO ${quotePgIdent(username)}`)
    })
    await withPgClient({ ...PG_ADMIN_CFG, database: dbName }, async (client) => {
      await client.query(`ALTER SCHEMA public OWNER TO ${quotePgIdent(username)}`)
      await client.query(`GRANT ALL ON SCHEMA public TO ${quotePgIdent(username)}`)
    })
  } else if (engine === 'mongodb') {
    const adminUri = buildMongoUri(MONGO_CFG.user, MONGO_CFG.password, MONGO_CFG.host, MONGO_CFG.port, 'admin', 'admin')
    await withMongoDb(adminUri, dbName, async (db) => {
      await db.dropDatabase()
    })
    await provisionMongo(dbName, username, password)
  }
}

// =========================================================================
// SANDBOXED MINI WEB DBMS (EXECUTES STRICTLY AS STUDENT USER!)
// =========================================================================

export async function runAsStudent(record, fn) {
  const { engine, dbName, username, password } = record
  if (engine === 'mysql') {
    return withMysqlConn({
      host: MYSQL_CFG.host,
      port: MYSQL_CFG.port,
      user: username,
      password,
      database: dbName
    }, fn)
  }
  if (engine === 'postgres') {
    return withPgClient({
      host: PG_ADMIN_CFG.host,
      port: PG_ADMIN_CFG.port,
      user: username,
      password,
      database: dbName
    }, fn)
  }
  if (engine === 'mongodb') {
    const uri = buildMongoUri(username, password, MONGO_CFG.host, MONGO_CFG.port, dbName, dbName)
    return withMongoDb(uri, dbName, fn)
  }
  throw new Error(`Unsupported engine: ${engine}`)
}

export async function listTables(record) {
  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mysql') {
      const [tables] = await conn.query(
        `SELECT table_name AS name, COALESCE(table_rows, 0) AS rowCount,
         ROUND((COALESCE(data_length, 0) + COALESCE(index_length, 0)) / 1024, 2) AS sizeKb
         FROM information_schema.tables
         WHERE table_schema = ? AND table_type = 'BASE TABLE'
         ORDER BY table_name ASC`,
        [record.dbName]
      )
      const [cols] = await conn.query(
        `SELECT table_name AS tableName, column_name AS name, column_type AS type,
         is_nullable AS isNullable, column_key AS columnKey, extra AS extraInfo
         FROM information_schema.columns
         WHERE table_schema = ?
         ORDER BY table_name, ordinal_position`,
        [record.dbName]
      )
      const colMap = {}
      for (const c of cols) {
        if (!colMap[c.tableName]) colMap[c.tableName] = []
        colMap[c.tableName].push({
          name: c.name,
          type: c.type,
          nullable: c.isNullable === 'YES',
          primaryKey: c.columnKey === 'PRI',
          autoIncrement: String(c.extraInfo || '').includes('auto_increment')
        })
      }
      return tables.map(t => ({
        name: t.name,
        rows: Number(t.rowCount || 0),
        sizeKb: Number(t.sizeKb || 0),
        columns: colMap[t.name] || []
      }))
    }

    if (record.engine === 'postgres') {
      const tRes = await conn.query(
        `SELECT c.relname AS name,
         COALESCE(s.n_live_tup, 0)::bigint AS rows,
         ROUND(pg_total_relation_size(c.oid) / 1024.0, 2) AS size_kb
         FROM pg_class c
         LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
         WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
         ORDER BY c.relname ASC`
      )
      const pkRes = await conn.query(
        `SELECT kcu.table_name, kcu.column_name
         FROM information_schema.table_constraints tc
         JOIN information_schema.key_column_usage kcu
           ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
         WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = 'public'`
      )
      const pkSet = new Set(pkRes.rows.map(r => `${r.table_name}.${r.column_name}`))
      const cRes = await conn.query(
        `SELECT table_name, column_name, data_type, is_nullable, column_default
         FROM information_schema.columns
         WHERE table_schema = 'public'
         ORDER BY table_name, ordinal_position`
      )
      const colMap = {}
      for (const c of cRes.rows) {
        if (!colMap[c.table_name]) colMap[c.table_name] = []
        colMap[c.table_name].push({
          name: c.column_name,
          type: c.data_type,
          nullable: c.is_nullable === 'YES',
          primaryKey: pkSet.has(`${c.table_name}.${c.column_name}`),
          autoIncrement: String(c.column_default || '').startsWith('nextval(')
        })
      }
      return tRes.rows.map(t => ({
        name: t.name,
        rows: Number(t.rows || 0),
        sizeKb: Number(t.size_kb || 0),
        columns: colMap[t.name] || []
      }))
    }

    // MongoDB
    const cols = await conn.listCollections().toArray()
    const items = []
    for (const col of cols.sort((a, b) => a.name.localeCompare(b.name))) {
      const c = conn.collection(col.name)
      const count = await c.estimatedDocumentCount().catch(() => 0)
      const sample = await c.findOne({}, { maxTimeMS: 2000 }).catch(() => null)
      const fields = sample
        ? Object.keys(sample).map(k => ({ name: k, type: typeof sample[k], primaryKey: k === '_id' }))
        : [{ name: '_id', type: 'ObjectId', primaryKey: true }]
      items.push({
        name: col.name,
        rows: count,
        sizeKb: 0,
        columns: fields
      })
    }
    return items
  })
}

function buildMongoFilterRule(rule) {
  const col = String(rule.column || '').trim()
  if (!col) return null
  const op = String(rule.op || 'eq')
  const rawVal = rule.value === undefined || rule.value === null ? '' : String(rule.value)

  if (op === 'is_null') return { [col]: null }
  if (op === 'not_null') return { [col]: { $ne: null } }

  let typedVal = rawVal
  if (col === '_id' && ObjectId.isValid(rawVal) && rawVal.length === 24) {
    typedVal = new ObjectId(rawVal)
  } else if (rawVal !== '' && !Number.isNaN(Number(rawVal)) && ['gt', 'lt', 'gte', 'lte'].includes(op)) {
    typedVal = Number(rawVal)
  } else if (rawVal === 'true' && (op === 'eq' || op === 'neq')) {
    typedVal = true
  } else if (rawVal === 'false' && (op === 'eq' || op === 'neq')) {
    typedVal = false
  }

  if (op === 'eq') return { [col]: typedVal }
  if (op === 'neq') return { [col]: { $ne: typedVal } }
  if (op === 'gt') return { [col]: { $gt: typedVal } }
  if (op === 'lt') return { [col]: { $lt: typedVal } }
  if (op === 'gte') return { [col]: { $gte: typedVal } }
  if (op === 'lte') return { [col]: { $lte: typedVal } }
  if (op === 'contains') {
    const escaped = rawVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return { [col]: { $regex: escaped, $options: 'i' } }
  }
  return null
}

function normalizeFilterRules(rawFilters, validColumnSet) {
  if (!Array.isArray(rawFilters)) return []
  const allowedOps = new Set(['eq', 'neq', 'contains', 'gt', 'lt', 'gte', 'lte', 'is_null', 'not_null'])
  return rawFilters
    .filter(f => f && typeof f === 'object' && validColumnSet.has(f.column) && allowedOps.has(f.op))
    .slice(0, 12)
}

export async function getTableRows(
  record,
  tableName,
  { page = 1, limit = 25, search = '', sortBy = '', sortDir = 'DESC', filters = [] } = {}
) {
  const safePage = Math.max(1, Number(page) || 1)
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 25))
  const offset = (safePage - 1) * safeLimit
  const cleanSearch = String(search || '').trim()
  const safeDir = String(sortDir || '').toUpperCase() === 'ASC' ? 'ASC' : 'DESC'

  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mysql') {
      const tbl = validateSqlIdentifier(tableName)
      const [colRows] = await conn.query(`SHOW COLUMNS FROM ${quoteMysqlIdent(tbl)}`)
      const columns = colRows.map(c => ({
        name: c.Field,
        type: c.Type,
        nullable: c.Null === 'YES',
        primaryKey: c.Key === 'PRI',
        autoIncrement: String(c.Extra || '').includes('auto_increment')
      }))
      const validColSet = new Set(columns.map(c => c.name))
      const primaryKey = columns.find(c => c.primaryKey)?.name || null
      const activeSortCol = validColSet.has(sortBy) ? sortBy : primaryKey

      const clauses = []
      const params = []
      if (cleanSearch && columns.length > 0) {
        const likes = columns.map(c => `CAST(${quoteMysqlIdent(c.name)} AS CHAR) LIKE ?`).join(' OR ')
        clauses.push(`(${likes})`)
        for (let i = 0; i < columns.length; i++) params.push(`%${cleanSearch}%`)
      }

      for (const f of normalizeFilterRules(filters, validColSet)) {
        const qCol = quoteMysqlIdent(f.column)
        if (f.op === 'is_null') clauses.push(`${qCol} IS NULL`)
        else if (f.op === 'not_null') clauses.push(`${qCol} IS NOT NULL`)
        else if (f.op === 'contains') {
          clauses.push(`CAST(${qCol} AS CHAR) LIKE ?`)
          params.push(`%${String(f.value ?? '')}%`)
        } else {
          const sqlOpMap = { eq: '=', neq: '!=', gt: '>', lt: '<', gte: '>=', lte: '<=' }
          clauses.push(`${qCol} ${sqlOpMap[f.op]} ?`)
          params.push(f.value ?? '')
        }
      }

      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
      const [countRes] = await conn.query(`SELECT COUNT(*) AS cnt FROM ${quoteMysqlIdent(tbl)} ${whereSql}`, params)
      const total = Number(countRes[0]?.cnt || 0)
      const orderSql = activeSortCol ? `ORDER BY ${quoteMysqlIdent(activeSortCol)} ${safeDir}` : ''
      const [rows] = await conn.query(
        `SELECT * FROM ${quoteMysqlIdent(tbl)} ${whereSql} ${orderSql} LIMIT ? OFFSET ?`,
        [...params, safeLimit, offset]
      )
      return { columns, primaryKey, rows, total, page: safePage, limit: safeLimit }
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
        autoIncrement: String(c.column_default || '').startsWith('nextval(')
      }))
      const validColSet = new Set(columns.map(c => c.name))
      const primaryKey = columns.find(c => c.primaryKey)?.name || null
      const activeSortCol = validColSet.has(sortBy) ? sortBy : primaryKey

      const clauses = []
      const params = []
      if (cleanSearch && columns.length > 0) {
        params.push(`%${cleanSearch}%`)
        const pIdx = params.length
        const likes = columns.map(c => `CAST(${quotePgIdent(c.name)} AS TEXT) ILIKE $${pIdx}`).join(' OR ')
        clauses.push(`(${likes})`)
      }

      for (const f of normalizeFilterRules(filters, validColSet)) {
        const qCol = quotePgIdent(f.column)
        if (f.op === 'is_null') clauses.push(`${qCol} IS NULL`)
        else if (f.op === 'not_null') clauses.push(`${qCol} IS NOT NULL`)
        else if (f.op === 'contains') {
          params.push(`%${String(f.value ?? '')}%`)
          clauses.push(`CAST(${qCol} AS TEXT) ILIKE $${params.length}`)
        } else if (f.op === 'eq' || f.op === 'neq') {
          params.push(String(f.value ?? ''))
          clauses.push(`CAST(${qCol} AS TEXT) ${f.op === 'eq' ? '=' : '!='} $${params.length}`)
        } else {
          const sqlOpMap = { gt: '>', lt: '<', gte: '>=', lte: '<=' }
          params.push(f.value ?? '')
          clauses.push(`${qCol} ${sqlOpMap[f.op]} $${params.length}`)
        }
      }

      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
      const countRes = await conn.query(`SELECT COUNT(*)::int AS cnt FROM ${quotePgIdent(tbl)} ${whereSql}`, params)
      const total = Number(countRes.rows[0]?.cnt || 0)
      const orderSql = activeSortCol ? `ORDER BY ${quotePgIdent(activeSortCol)} ${safeDir}` : `ORDER BY ctid DESC`
      const limitIdx = params.length + 1
      const offsetIdx = params.length + 2
      const rowRes = await conn.query(
        `SELECT ctid::text AS __ctid, * FROM ${quotePgIdent(tbl)} ${whereSql} ${orderSql} LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, safeLimit, offset]
      )
      return { columns, primaryKey, rows: rowRes.rows, total, page: safePage, limit: safeLimit }
    }

    // MongoDB
    const colName = validateMongoCollection(tableName)
    const collection = conn.collection(colName)
    const andClauses = []
    if (cleanSearch) {
      if (cleanSearch.startsWith('{')) {
        try {
          andClauses.push(JSON.parse(cleanSearch))
        } catch {
          // ignore malformed JSON filter
        }
      } else {
        const sample = await collection.findOne({}, { maxTimeMS: 2000 }).catch(() => null)
        const textKeys = sample ? Object.keys(sample).filter(k => k !== '_id') : []
        if (textKeys.length > 0) {
          const escaped = cleanSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          andClauses.push({ $or: textKeys.map(k => ({ [k]: { $regex: escaped, $options: 'i' } })) })
        }
      }
    }

    if (Array.isArray(filters)) {
      for (const f of filters.slice(0, 12)) {
        if (f && typeof f === 'object' && f.column) {
          const clause = buildMongoFilterRule(f)
          if (clause) andClauses.push(clause)
        }
      }
    }

    const filter = andClauses.length === 0 ? {} : (andClauses.length === 1 ? andClauses[0] : { $and: andClauses })
    const sortSpec = sortBy && /^[a-zA-Z0-9_.-]+$/.test(sortBy)
      ? { [sortBy]: safeDir === 'ASC' ? 1 : -1 }
      : { _id: -1 }

    const total = await collection.countDocuments(filter, { maxTimeMS: 3000 })
    const rawRows = await collection
      .find(filter, { maxTimeMS: 3000 })
      .sort(sortSpec)
      .skip(offset)
      .limit(safeLimit)
      .toArray()

    const rows = rawRows.map(doc => ({
      ...doc,
      _id: doc._id instanceof ObjectId ? doc._id.toHexString() : doc._id
    }))
    const keySet = new Set(['_id'])
    for (const r of rows) {
      for (const k of Object.keys(r)) keySet.add(k)
    }
    const columns = Array.from(keySet).map(name => ({
      name,
      type: name === '_id' ? 'ObjectId' : 'mixed',
      nullable: true,
      primaryKey: name === '_id',
      autoIncrement: name === '_id'
    }))
    return { columns, primaryKey: '_id', rows, total, page: safePage, limit: safeLimit }
  })
}

export async function createTable(record, { name, columns = [] }) {
  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mongodb') {
      const colName = validateMongoCollection(name)
      await conn.createCollection(colName)
      return { created: colName }
    }

    const tbl = validateSqlIdentifier(name, 'ชื่อตาราง')
    if (!Array.isArray(columns) || columns.length === 0) {
      throw new Error('กรุณากำหนดอย่างน้อย 1 คอลัมน์')
    }

    const typeMap = SQL_TYPE_MAP[record.engine]
    const defs = []
    const pkCols = []

    for (const col of columns) {
      const colName = validateSqlIdentifier(col.name, 'ชื่อคอลัมน์')
      const baseKey = String(col.type || 'VARCHAR').toUpperCase()
      let sqlType = typeMap[baseKey] || typeMap.VARCHAR

      if (col.autoIncrement) {
        if (record.engine === 'mysql') {
          sqlType = `${baseKey === 'BIGINT' ? 'BIGINT' : 'INT'} AUTO_INCREMENT`
        } else {
          sqlType = baseKey === 'BIGINT' ? 'BIGSERIAL' : 'SERIAL'
        }
      }

      const nullClause = (col.primaryKey || col.nullable === false) && !sqlType.includes('DEFAULT')
        ? ' NOT NULL'
        : ''
      defs.push(
        record.engine === 'mysql'
          ? `${quoteMysqlIdent(colName)} ${sqlType}${nullClause}`
          : `${quotePgIdent(colName)} ${sqlType}${nullClause}`
      )
      if (col.primaryKey) pkCols.push(colName)
    }

    if (pkCols.length > 0) {
      const pkQuoted = pkCols.map(c => record.engine === 'mysql' ? quoteMysqlIdent(c) : quotePgIdent(c)).join(', ')
      defs.push(`PRIMARY KEY (${pkQuoted})`)
    }

    const sql = record.engine === 'mysql'
      ? `CREATE TABLE ${quoteMysqlIdent(tbl)} (${defs.join(', ')}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
      : `CREATE TABLE ${quotePgIdent(tbl)} (${defs.join(', ')})`

    await conn.query(sql)
    return { created: tbl }
  })
}

export async function dropTable(record, tableName) {
  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mongodb') {
      const colName = validateMongoCollection(tableName)
      await conn.collection(colName).drop()
      return { dropped: colName }
    }
    const tbl = validateSqlIdentifier(tableName)
    const sql = record.engine === 'mysql'
      ? `DROP TABLE ${quoteMysqlIdent(tbl)}`
      : `DROP TABLE ${quotePgIdent(tbl)}`
    await conn.query(sql)
    return { dropped: tbl }
  })
}

export async function insertRow(record, tableName, rowData) {
  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mongodb') {
      const colName = validateMongoCollection(tableName)
      const doc = { ...(rowData || {}) }
      delete doc.__ctid
      if (doc._id === '' || doc._id === undefined || doc._id === null) delete doc._id
      const res = await conn.collection(colName).insertOne(doc, { maxTimeMS: 3000 })
      return { insertedId: res.insertedId }
    }

    const tbl = validateSqlIdentifier(tableName)
    const entries = Object.entries(rowData || {}).filter(([k, v]) => k !== '__ctid' && v !== undefined && v !== '')
    if (entries.length === 0) {
      if (record.engine === 'mysql') {
        const [r] = await conn.query(`INSERT INTO ${quoteMysqlIdent(tbl)} () VALUES ()`)
        return { affectedRows: r.affectedRows }
      }
      const r = await conn.query(`INSERT INTO ${quotePgIdent(tbl)} DEFAULT VALUES`)
      return { affectedRows: r.rowCount }
    }

    const cols = entries.map(([k]) => validateSqlIdentifier(k, 'ชื่อคอลัมน์'))
    const vals = entries.map(([, v]) => v)

    if (record.engine === 'mysql') {
      const colSql = cols.map(quoteMysqlIdent).join(', ')
      const ph = vals.map(() => '?').join(', ')
      const [r] = await conn.query(`INSERT INTO ${quoteMysqlIdent(tbl)} (${colSql}) VALUES (${ph})`, vals)
      return { affectedRows: r.affectedRows, insertId: r.insertId }
    }

    const colSql = cols.map(quotePgIdent).join(', ')
    const ph = vals.map((_, i) => `$${i + 1}`).join(', ')
    const r = await conn.query(`INSERT INTO ${quotePgIdent(tbl)} (${colSql}) VALUES (${ph})`, vals)
    return { affectedRows: r.rowCount }
  })
}

export async function updateRow(record, tableName, { keyColumn, keyValue, ctid, updates }) {
  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mongodb') {
      const colName = validateMongoCollection(tableName)
      const cleanUpdates = { ...(updates || {}) }
      delete cleanUpdates._id
      delete cleanUpdates.__ctid
      const filter = ObjectId.isValid(keyValue) && String(keyValue).length === 24
        ? { _id: new ObjectId(keyValue) }
        : { _id: keyValue }
      const res = await conn.collection(colName).updateOne(filter, { $set: cleanUpdates }, { maxTimeMS: 3000 })
      return { modifiedCount: res.modifiedCount }
    }

    const tbl = validateSqlIdentifier(tableName)
    const entries = Object.entries(updates || {}).filter(([k]) => k !== '__ctid')
    if (entries.length === 0) throw new Error('ไม่มีข้อมูลที่ต้องการแก้ไข')

    const cols = entries.map(([k]) => validateSqlIdentifier(k, 'ชื่อคอลัมน์'))
    const vals = entries.map(([, v]) => (v === '' ? null : v))

    if (record.engine === 'mysql') {
      if (!keyColumn) throw new Error('ตาราง MySQL ต้องมี Primary Key เพื่อแก้ไขแถวผ่าน Grid')
      const pk = validateSqlIdentifier(keyColumn)
      const setSql = cols.map(c => `${quoteMysqlIdent(c)} = ?`).join(', ')
      const [r] = await conn.query(
        `UPDATE ${quoteMysqlIdent(tbl)} SET ${setSql} WHERE ${quoteMysqlIdent(pk)} = ? LIMIT 1`,
        [...vals, keyValue]
      )
      return { affectedRows: r.affectedRows }
    }

    const setSql = cols.map((c, i) => `${quotePgIdent(c)} = $${i + 1}`).join(', ')
    if (keyColumn && keyValue !== undefined) {
      const pk = validateSqlIdentifier(keyColumn)
      const r = await conn.query(
        `UPDATE ${quotePgIdent(tbl)} SET ${setSql} WHERE ${quotePgIdent(pk)} = $${vals.length + 1}`,
        [...vals, keyValue]
      )
      return { affectedRows: r.rowCount }
    }
    if (ctid) {
      const r = await conn.query(
        `UPDATE ${quotePgIdent(tbl)} SET ${setSql} WHERE ctid = $${vals.length + 1}::tid`,
        [...vals, ctid]
      )
      return { affectedRows: r.rowCount }
    }
    throw new Error('ไม่พบ Primary Key หรือ Row ID สำหรับแก้ไข')
  })
}

export async function deleteRow(record, tableName, { keyColumn, keyValue, ctid }) {
  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mongodb') {
      const colName = validateMongoCollection(tableName)
      const filter = ObjectId.isValid(keyValue) && String(keyValue).length === 24
        ? { _id: new ObjectId(keyValue) }
        : { _id: keyValue }
      const res = await conn.collection(colName).deleteOne(filter, { maxTimeMS: 3000 })
      return { deletedCount: res.deletedCount }
    }

    const tbl = validateSqlIdentifier(tableName)
    if (record.engine === 'mysql') {
      if (!keyColumn) throw new Error('ตาราง MySQL ต้องมี Primary Key เพื่อลบแถวผ่าน Grid')
      const pk = validateSqlIdentifier(keyColumn)
      const [r] = await conn.query(`DELETE FROM ${quoteMysqlIdent(tbl)} WHERE ${quoteMysqlIdent(pk)} = ? LIMIT 1`, [keyValue])
      return { affectedRows: r.affectedRows }
    }

    if (keyColumn && keyValue !== undefined) {
      const pk = validateSqlIdentifier(keyColumn)
      const r = await conn.query(`DELETE FROM ${quotePgIdent(tbl)} WHERE ${quotePgIdent(pk)} = $1`, [keyValue])
      return { affectedRows: r.rowCount }
    }
    if (ctid) {
      const r = await conn.query(`DELETE FROM ${quotePgIdent(tbl)} WHERE ctid = $1::tid`, [ctid])
      return { affectedRows: r.rowCount }
    }
    throw new Error('ไม่พบ Primary Key หรือ Row ID สำหรับลบ')
  })
}

export function parseMongoCommand(rawQuery) {
  const trimmed = String(rawQuery || '').trim()
  if (!trimmed) throw new Error('กรุณาพิมพ์คำสั่ง JSON หรือ db.<collection>.<method>(...)')

  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed)
  }

  // Support familiar db.<collection>.<action>(<jsonArgs>) syntax safely without eval
  const createMatch = trimmed.match(/^db\.createCollection\(\s*["']([^"']+)["']\s*\)\s*;?$/i)
  if (createMatch) {
    return { collection: createMatch[1], action: 'createCollection' }
  }

  const m = trimmed.match(/^db\.([a-zA-Z_][a-zA-Z0-9_.-]*)\.(find|findOne|countDocuments|insertOne|insertMany|updateOne|updateMany|deleteOne|deleteMany|aggregate|drop)\s*\(([\s\S]*)\)\s*;?$/i)
  if (!m) {
    throw new Error('รองรับรูปแบบ JSON เช่น {"collection":"sensors","action":"find","filter":{}} หรือ db.sensors.find({})')
  }

  const [, collection, action, rawArgs] = m
  const argText = rawArgs.trim()
  if (!argText) {
    return { collection, action, filter: {} }
  }

  // Wrap args as JSON array to parse 1 or 2 arguments safely
  const parsedArgs = JSON.parse(`[${argText}]`)
  if (action === 'aggregate') {
    return { collection, action, pipeline: parsedArgs[0] || [] }
  }
  if (action === 'insertOne' || action === 'insertMany') {
    return { collection, action, data: parsedArgs[0] }
  }
  if (action === 'updateOne' || action === 'updateMany') {
    return { collection, action, filter: parsedArgs[0] || {}, update: parsedArgs[1] || {} }
  }
  return { collection, action, filter: parsedArgs[0] || {} }
}

export async function runQuery(record, rawQuery) {
  const sql = String(rawQuery || '').trim()
  if (!sql) throw new Error('กรุณากรอกคำสั่งก่อนรัน')
  const start = Date.now()

  return runAsStudent(record, async (conn) => {
    if (record.engine === 'mysql') {
      await conn.query(`SET SESSION max_execution_time = 5000`).catch(() => {})
      const [result, fields] = await conn.query(sql)
      const durationMs = Date.now() - start
      if (Array.isArray(result)) {
        const sliced = result.slice(0, 200)
        const columns = fields ? fields.map(f => f.name) : (sliced[0] ? Object.keys(sliced[0]) : [])
        return {
          columns,
          rows: sliced,
          rowCount: result.length,
          truncated: result.length > 200,
          durationMs,
          message: `คืนค่า ${result.length} แถว${result.length > 200 ? ' (แสดง 200 แถวแรก)' : ''}`
        }
      }
      return {
        columns: [],
        rows: [],
        rowCount: 0,
        affectedRows: result?.affectedRows ?? 0,
        durationMs,
        message: `สำเร็จ (affectedRows: ${result?.affectedRows ?? 0})`
      }
    }

    if (record.engine === 'postgres') {
      await conn.query(`SET statement_timeout = 5000`).catch(() => {})
      const res = await conn.query(sql)
      const durationMs = Date.now() - start
      const rows = Array.isArray(res.rows) ? res.rows.slice(0, 200) : []
      const columns = res.fields ? res.fields.map(f => f.name) : (rows[0] ? Object.keys(rows[0]) : [])
      return {
        columns,
        rows,
        rowCount: res.rowCount ?? rows.length,
        affectedRows: res.rowCount ?? 0,
        truncated: Array.isArray(res.rows) && res.rows.length > 200,
        durationMs,
        message: columns.length > 0
          ? `คืนค่า ${rows.length} แถว (${res.command || 'OK'})`
          : `สำเร็จ (${res.command || 'OK'}, rowCount: ${res.rowCount ?? 0})`
      }
    }

    // MongoDB
    const cmd = parseMongoCommand(sql)
    const colName = validateMongoCollection(cmd.collection)
    const action = cmd.action || 'find'

    if (action === 'createCollection') {
      await conn.createCollection(colName)
      return { columns: [], rows: [], rowCount: 0, durationMs: Date.now() - start, message: `สร้าง Collection "${colName}" สำเร็จ` }
    }
    if (action === 'drop') {
      await conn.collection(colName).drop()
      return { columns: [], rows: [], rowCount: 0, durationMs: Date.now() - start, message: `ลบ Collection "${colName}" สำเร็จ` }
    }

    const col = conn.collection(colName)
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
      return { columns: ['insertedId'], rows: [{ insertedId: String(r.insertedId) }], rowCount: 1, durationMs: Date.now() - start, message: 'เพิ่ม Document สำเร็จ' }
    }
    if (action === 'insertMany') {
      const docs = Array.isArray(cmd.data) ? cmd.data : []
      const r = await col.insertMany(docs, { maxTimeMS: 4000 })
      return { columns: ['insertedCount'], rows: [{ insertedCount: r.insertedCount }], rowCount: 1, durationMs: Date.now() - start, message: `เพิ่ม ${r.insertedCount} Documents สำเร็จ` }
    }
    if (action === 'updateOne' || action === 'updateMany') {
      const upd = cmd.update || cmd.data || {}
      const payload = Object.keys(upd).some(k => k.startsWith('$')) ? upd : { $set: upd }
      const r = action === 'updateOne'
        ? await col.updateOne(cmd.filter || {}, payload, { maxTimeMS: 4000 })
        : await col.updateMany(cmd.filter || {}, payload, { maxTimeMS: 4000 })
      return { columns: ['matchedCount', 'modifiedCount'], rows: [{ matchedCount: r.matchedCount, modifiedCount: r.modifiedCount }], rowCount: 1, durationMs: Date.now() - start, message: `อัปเดต ${r.modifiedCount} Documents` }
    }
    if (action === 'deleteOne' || action === 'deleteMany') {
      const r = action === 'deleteOne'
        ? await col.deleteOne(cmd.filter || {}, { maxTimeMS: 4000 })
        : await col.deleteMany(cmd.filter || {}, { maxTimeMS: 4000 })
      return { columns: ['deletedCount'], rows: [{ deletedCount: r.deletedCount }], rowCount: 1, durationMs: Date.now() - start, message: `ลบ ${r.deletedCount} Documents` }
    }
    if (action === 'aggregate') {
      const docs = await col.aggregate(Array.isArray(cmd.pipeline) ? cmd.pipeline : [], { maxTimeMS: 4000 }).toArray()
      const rows = docs.slice(0, 200).map(d => ({ ...d, _id: d._id instanceof ObjectId ? d._id.toHexString() : d._id }))
      const keySet = new Set()
      for (const r of rows) for (const k of Object.keys(r)) keySet.add(k)
      return { columns: Array.from(keySet), rows, rowCount: rows.length, durationMs: Date.now() - start, message: `คืนค่า ${rows.length} รายการ` }
    }

    throw new Error(`ไม่รองรับ action: ${action}`)
  })
}

export async function pingEngines() {
  const checkMysql = withMysqlConn(MYSQL_CFG, c => c.ping()).then(() => true).catch(() => false)
  const checkPg = withPgClient(PG_ADMIN_CFG, c => c.query('SELECT 1')).then(() => true).catch(() => false)
  const adminUri = buildMongoUri(MONGO_CFG.user, MONGO_CFG.password, MONGO_CFG.host, MONGO_CFG.port, 'admin', 'admin')
  const checkMongo = withMongoDb(adminUri, 'admin', db => db.command({ ping: 1 })).then(() => true).catch(() => false)
  const [mysqlOk, postgresOk, mongodbOk] = await Promise.all([checkMysql, checkPg, checkMongo])
  return { mysql: mysqlOk, postgres: postgresOk, mongodb: mongodbOk }
}
