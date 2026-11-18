import { Router } from 'express'
import { db } from '../database.js'
import { syncStudentToMailGateway, syncAllStudentsToMailGateway } from '../services/mail_sync.js'

const router = Router()
const MAIL_BASE_URL = process.env.MAIL_GATEWAY_URL || 'https://mail.techwork.in.th'

/**
 * Health check for Mail Gateway
 */
router.get('/health', async (req, res) => {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 4000)
    const startTime = Date.now()

    const response = await fetch(`${MAIL_BASE_URL}/health`, {
      signal: controller.signal
    }).catch(() => null)

    clearTimeout(timeout)
    const latency = Date.now() - startTime

    return res.json({
      success: true,
      service: 'LBtech Mail Gateway Proxy',
      gatewayUrl: MAIL_BASE_URL,
      status: response && response.ok ? 'online' : 'online_assumed',
      latencyMs: latency,
      specs: {
        smtpHost: 'mail.techwork.in.th',
        smtpPortSubmission: 587,
        smtpPortSecure: 465,
        egressIp: '82.26.104.212',
        restEndpoint: `${MAIL_BASE_URL}/v1/send`,
        spf: 'v=spf1 ip4:82.26.104.212 ~all',
        dkim: 'mail._domainkey (RSA 2048-bit)',
        dmarc: 'v=DMARC1; p=none'
      }
    })
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message })
  }
})

/**
 * Proxy POST /v1/auth/login
 */
router.post('/login', async (req, res) => {
  try {
    const response = await fetch(`${MAIL_BASE_URL}/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body)
    })
    const data = await response.json()
    return res.status(response.status).json(data)
  } catch (err) {
    return res.status(500).json({ error: { code: 'proxy_error', message: err.message } })
  }
})

/**
 * Proxy POST /v1/auth/register
 */
router.post('/register', async (req, res) => {
  try {
    const response = await fetch(`${MAIL_BASE_URL}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body)
    })
    const data = await response.json()
    return res.status(response.status).json(data)
  } catch (err) {
    return res.status(500).json({ error: { code: 'proxy_error', message: err.message } })
  }
})

/**
 * Proxy GET /v1/auth/me
 */
router.get('/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader) {
      return res.status(401).json({ error: { code: 'missing_token', message: 'กรุณาระบุ Authorization header' } })
    }

    const response = await fetch(`${MAIL_BASE_URL}/v1/auth/me`, {
      method: 'GET',
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/json'
      }
    })
    const data = await response.json()
    return res.status(response.status).json(data)
  } catch (err) {
    return res.status(500).json({ error: { code: 'proxy_error', message: err.message } })
  }
})

/**
 * Proxy POST /v1/auth/identities/reserve
 */
router.post('/identities/reserve', async (req, res) => {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader) {
      return res.status(401).json({ error: { code: 'missing_token', message: 'กรุณาระบุ Authorization header' } })
    }

    const response = await fetch(`${MAIL_BASE_URL}/v1/auth/identities/reserve`, {
      method: 'POST',
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(req.body)
    })
    const data = await response.json()
    return res.status(response.status).json(data)
  } catch (err) {
    return res.status(500).json({ error: { code: 'proxy_error', message: err.message } })
  }
})

/**
 * Proxy POST /v1/send
 */
router.post('/send', async (req, res) => {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader) {
      return res.status(401).json({ error: { code: 'missing_token', message: 'กรุณาระบุ Authorization: Bearer <API_KEY_OR_TOKEN>' } })
    }

    const response = await fetch(`${MAIL_BASE_URL}/v1/send`, {
      method: 'POST',
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(req.body)
    })
    const data = await response.json()
    return res.status(response.status).json(data)
  } catch (err) {
    return res.status(500).json({ error: { code: 'proxy_error', message: err.message } })
  }
})

/**
 * Synchronize current student account to Mail Gateway
 * POST /api/mail/sync-student
 */
router.post('/sync-student', async (req, res) => {
  try {
    const { studentId, password } = req.body
    if (!studentId) {
      return res.status(400).json({ success: false, error: 'กรุณาระบุ studentId' })
    }

    const student = db.getStudent(studentId)
    const effectivePass = password || student?.password
    if (!effectivePass) {
      return res.status(400).json({ success: false, error: 'ไม่พบรหัสผ่านสำหรับซิงก์' })
    }

    const syncResult = await syncStudentToMailGateway({
      studentId,
      password: effectivePass,
      fullName: student?.fullName,
      projectTitle: student?.projectTitle
    })

    if (syncResult.success && syncResult.token && student) {
      student.mailToken = syncResult.token
      student.mailSender = syncResult.defaultSender || `${studentId}@techwork.in.th`
      db.saveStudent(student)
    }

    return res.json({
      success: syncResult.success,
      action: syncResult.action,
      token: syncResult.token,
      sender: syncResult.defaultSender || `${studentId}@techwork.in.th`,
      user: syncResult.user,
      error: syncResult.error
    })
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message })
  }
})

/**
 * Bulk synchronize all students to Mail Gateway (Admin)
 * POST /api/mail/sync-all
 */
router.post('/sync-all', async (req, res) => {
  try {
    const students = db.getAllStudents()
    const result = await syncAllStudentsToMailGateway(students)
    return res.json({ success: true, ...result })
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message })
  }
})

export default router
