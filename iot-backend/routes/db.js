import express from 'express'
import { db } from '../database.js'
import {
  SUPPORTED_ENGINES,
  provisionDatabase,
  resetDatabasePassword,
  wipeDatabase,
  listTables,
  getTableRows,
  createTable,
  dropTable,
  insertRow,
  updateRow,
  deleteRow,
  runQuery,
  pingEngines
} from '../services/db_provisioner.js'
import {
  getTableStructure,
  getSchemaGraph,
  alterTable,
  bulkDeleteRows,
  runMultiQuery,
  exportTableData,
  exportDatabaseDump,
  importTableRows,
  importScript
} from '../services/db_advanced.js'

const router = express.Router()
const adminRouter = express.Router()

const VALID_PINS = [process.env.ADMIN_PIN || '2569', '07072569']

const ENGINE_CONNECTION_META = {
  mysql: { internalHost: 'iot-mysql', port: 3306, scheme: 'mysql' },
  postgres: { internalHost: 'iot-postgres', port: 5432, scheme: 'postgresql' },
  mongodb: { internalHost: 'iot-mongodb', port: 27017, scheme: 'mongodb' }
}

function getBaseDomain(req) {
  const host = (req?.headers?.['x-forwarded-host'] || req?.headers?.['host'] || '').toLowerCase()
  return host.includes('pichyy.qzz.io') ? 'pichyy.qzz.io' : 'techwork.in.th'
}

function formatDatabasePayload(record, req) {
  if (!record) return null
  const meta = ENGINE_CONNECTION_META[record.engine]
  const baseDomain = getBaseDomain(req)
  const externalHost = `db.${baseDomain}`
  const encUser = encodeURIComponent(record.username)
  const encPass = encodeURIComponent(record.password)
  const encDb = encodeURIComponent(record.dbName)
  const suffix = record.engine === 'mongodb' ? `?authSource=${encDb}` : ''

  return {
    ...record,
    internalHost: meta.internalHost,
    externalHost,
    directHost: '82.26.104.212',
    port: meta.port,
    internalUri: `${meta.scheme}://${encUser}:${encPass}@${meta.internalHost}:${meta.port}/${encDb}${suffix}`,
    externalUri: `${meta.scheme}://${encUser}:${encPass}@${externalHost}:${meta.port}/${encDb}${suffix}`
  }
}

function requireAdmin(req, res, next) {
  const pin = String(req.headers['x-admin-pin'] || req.query.pin || '').trim()
  if (VALID_PINS.includes(pin)) return next()
  return res.status(403).json({ error: 'ต้องใช้สิทธิ์อาจารย์ผู้ดูแลระบบ (Master PIN)' })
}

function requireStudentOrAdmin(req, res, next) {
  const pin = String(req.headers['x-admin-pin'] || '').trim()
  if (VALID_PINS.includes(pin)) return next()

  const studentId = String(req.params.studentId || '').trim()
  const student = db.getStudent(studentId)
  if (!student) {
    return res.status(404).json({ error: 'ไม่พบข้อมูลนักศึกษาในระบบ' })
  }

  const token = String(req.headers['x-student-token'] || '').trim()
  if (!token || (token !== student.token && token !== student.password)) {
    return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบใหม่เพื่อยืนยันตัวตน' })
  }

  req.studentRecord = student
  next()
}

function validateEngineAndRecord(req, res, requireExisting = true) {
  const engine = String(req.params.engine || '').toLowerCase()
  if (!SUPPORTED_ENGINES.includes(engine)) {
    res.status(400).json({ error: 'ไม่รองรับชนิดฐานข้อมูลนี้' })
    return null
  }
  const studentId = String(req.params.studentId || '').trim()
  if (!requireExisting) return { engine, studentId }

  const record = db.getStudentDatabase(studentId, engine)
  if (!record) {
    res.status(404).json({ error: `ยังไม่ได้สร้างฐานข้อมูล ${engine} สำหรับรหัสนี้` })
    return null
  }
  return { engine, studentId, record }
}

// =========================================================================
// STUDENT ROUTES (/api/databases)
// =========================================================================

router.get('/:studentId', requireStudentOrAdmin, async (req, res) => {
  try {
    const studentId = String(req.params.studentId || '').trim()
    const rawMap = db.getStudentDatabases(studentId)
    const engines = await pingEngines()
    res.json({
      success: true,
      engines,
      databases: {
        mysql: formatDatabasePayload(rawMap.mysql, req),
        postgres: formatDatabasePayload(rawMap.postgres, req),
        mongodb: formatDatabasePayload(rawMap.mongodb, req)
      }
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.post('/:studentId/:engine/provision', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, false)
    if (!ctx) return
    const { password } = req.body || {}
    const provisioned = await provisionDatabase({
      studentId: ctx.studentId,
      engine: ctx.engine,
      password
    })
    const saved = db.saveStudentDatabase(provisioned)
    db.addLog('STUDENT_DB_PROVISIONED', { studentId: ctx.studentId, engine: ctx.engine, dbName: saved.dbName })
    res.json({ success: true, database: formatDatabasePayload(saved, req) })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.post('/:studentId/:engine/reset-password', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const { password } = req.body || {}
    const updated = await resetDatabasePassword({ record: ctx.record, newPassword: password })
    const saved = db.saveStudentDatabase(updated)
    db.addLog('STUDENT_DB_PASSWORD_RESET', { studentId: ctx.studentId, engine: ctx.engine })
    res.json({ success: true, database: formatDatabasePayload(saved, req) })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.delete('/:studentId/:engine/wipe', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    await wipeDatabase(ctx.record)
    db.addLog('STUDENT_DB_WIPED', { studentId: ctx.studentId, engine: ctx.engine, dbName: ctx.record.dbName })
    res.json({ success: true, message: 'ล้างข้อมูลและสร้างฐานข้อมูลใหม่เรียบร้อย' })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Mini Web DBMS Operations
router.get('/:studentId/:engine/tables', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const tables = await listTables(ctx.record)
    res.json({ success: true, tables })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.post('/:studentId/:engine/tables', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const result = await createTable(ctx.record, req.body || {})
    res.status(201).json({ success: true, ...result })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.delete('/:studentId/:engine/tables/:tableName', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const result = await dropTable(ctx.record, req.params.tableName)
    res.json({ success: true, ...result })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.get('/:studentId/:engine/tables/:tableName/rows', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    let parsedFilters = []
    if (req.query.filters) {
      try {
        parsedFilters = JSON.parse(String(req.query.filters))
      } catch {
        parsedFilters = []
      }
    }
    const data = await getTableRows(ctx.record, req.params.tableName, {
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.search,
      sortBy: req.query.sortBy,
      sortDir: req.query.sortDir,
      filters: parsedFilters
    })
    res.json({ success: true, ...data })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.post('/:studentId/:engine/tables/:tableName/rows', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const result = await insertRow(ctx.record, req.params.tableName, req.body?.row || req.body || {})
    res.status(201).json({ success: true, ...result })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.put('/:studentId/:engine/tables/:tableName/rows', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const result = await updateRow(ctx.record, req.params.tableName, req.body || {})
    res.json({ success: true, ...result })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.delete('/:studentId/:engine/tables/:tableName/rows', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const result = await deleteRow(ctx.record, req.params.tableName, req.body || {})
    res.json({ success: true, ...result })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.post('/:studentId/:engine/tables/:tableName/bulk-delete', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const result = await bulkDeleteRows(ctx.record, req.params.tableName, req.body?.items || [])
    res.json({ success: true, ...result })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.get('/:studentId/:engine/schema', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const graph = await getSchemaGraph(ctx.record)
    res.json({ success: true, ...graph })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.get('/:studentId/:engine/tables/:tableName/structure', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const structure = await getTableStructure(ctx.record, req.params.tableName)
    res.json({ success: true, ...structure })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.post('/:studentId/:engine/tables/:tableName/alter', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const result = await alterTable(ctx.record, req.params.tableName, req.body || {})
    res.json({ success: true, ...result })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.get('/:studentId/:engine/export', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const scope = String(req.query.scope || 'table')
    if (scope === 'db') {
      const dump = await exportDatabaseDump(ctx.record)
      return res.json({ success: true, ...dump })
    }
    const tableName = String(req.query.tableName || '')
    if (!tableName) return res.status(400).json({ error: 'กรุณาระบุชื่อตาราง' })
    const exported = await exportTableData(ctx.record, tableName, {
      format: req.query.format || 'csv',
      limit: req.query.limit
    })
    res.json({ success: true, ...exported })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.post('/:studentId/:engine/import', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const { mode = 'table', tableName, rows, content, format } = req.body || {}
    if (mode === 'script') {
      const result = await importScript(ctx.record, { content, format })
      return res.json({ success: true, ...result })
    }
    if (!tableName) return res.status(400).json({ error: 'กรุณาระบุตารางเป้าหมาย' })
    const result = await importTableRows(ctx.record, tableName, rows)
    res.json({ success: true, ...result })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.get('/:studentId/:engine/workspace-meta', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const extras = db.getStudentDbExtras(ctx.studentId, ctx.engine)
    res.json({ success: true, ...extras })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.post('/:studentId/:engine/saved-queries', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const savedQueries = db.saveStudentQueryItem(ctx.studentId, ctx.engine, req.body || {})
    res.json({ success: true, savedQueries })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.delete('/:studentId/:engine/saved-queries/:queryId', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const savedQueries = db.deleteStudentQueryItem(ctx.studentId, ctx.engine, req.params.queryId)
    res.json({ success: true, savedQueries })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.delete('/:studentId/:engine/history', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const queryHistory = db.clearStudentQueryHistory(ctx.studentId, ctx.engine)
    res.json({ success: true, queryHistory })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.post('/:studentId/:engine/query', requireStudentOrAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const queryText = req.body?.query
    const explain = Boolean(req.body?.explain)
    const result = await runMultiQuery(ctx.record, queryText, { explain })
    const queryHistory = db.recordStudentQueryHistory(ctx.studentId, ctx.engine, {
      query: queryText,
      durationMs: result.durationMs,
      ok: result.ok !== false,
      summary: result.message
    })
    if (result.ok === false) {
      return res.status(400).json({ ...result, queryHistory })
    }
    res.json({ success: true, ...result, queryHistory })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

// =========================================================================
// ADMIN ROUTES (/api/admin/databases)
// =========================================================================

adminRouter.get('/overview', requireAdmin, async (req, res) => {
  try {
    const engines = await pingEngines()
    const students = db.getAllStudents()
    const studentMap = Object.fromEntries(students.map(s => [s.studentId, s]))
    const records = db.getAllStudentDatabases().map(rec => ({
      ...formatDatabasePayload(rec, req),
      studentName: studentMap[rec.studentId]?.fullName || rec.studentId
    }))
    res.json({
      success: true,
      engines,
      summary: {
        totalProvisioned: records.length,
        mysqlCount: records.filter(r => r.engine === 'mysql').length,
        postgresCount: records.filter(r => r.engine === 'postgres').length,
        mongodbCount: records.filter(r => r.engine === 'mongodb').length
      },
      records
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

adminRouter.post('/:studentId/:engine/reset-password', requireAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    const updated = await resetDatabasePassword({ record: ctx.record, newPassword: req.body?.password })
    const saved = db.saveStudentDatabase(updated)
    res.json({ success: true, database: formatDatabasePayload(saved, req) })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

adminRouter.delete('/:studentId/:engine/wipe', requireAdmin, async (req, res) => {
  try {
    const ctx = validateEngineAndRecord(req, res, true)
    if (!ctx) return
    await wipeDatabase(ctx.record)
    res.json({ success: true, message: 'ล้างฐานข้อมูลเรียบร้อย' })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

export { router as dbRoutes, adminRouter as adminDbRoutes }
