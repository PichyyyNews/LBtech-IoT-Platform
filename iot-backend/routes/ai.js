import express from 'express'
import pg from 'pg'
import { Readable } from 'stream'
import { db } from '../database.js'

const { Pool } = pg
const router = express.Router()

const LITELLM_URL = process.env.LITELLM_URL || 'http://litellm:4000'
const LITELLM_MASTER_KEY = process.env.LITELLM_MASTER_KEY || 'sk-master-lbtech-ai-2026'

export function resolveAiUrls(req = null) {
  const host = (req?.headers?.['x-forwarded-host'] || req?.headers?.['host'] || '').toLowerCase()
  const isFallback = host.includes('pichyy.qzz.io')
  const baseDomain = isFallback ? 'pichyy.qzz.io' : 'techwork.in.th'
  return {
    apiBaseUrl: process.env.PUBLIC_AI_API_BASE || `https://ai-api.${baseDomain}/v1`,
    chatUrl: process.env.PUBLIC_CHAT_URL || `https://ai.${baseDomain}`
  }
}

const PUBLIC_API_BASE = 'https://ai-api.techwork.in.th/v1'
const PUBLIC_CHAT_URL = 'https://ai.techwork.in.th'
const ALLOWED_MODELS = ['gemma', 'nemotron-3-ultra', 'glm-5.3-flash', 'nemotron-fallback', 'glm-fallback']

// PostgreSQL pool for real-time LiteLLM spend and token logs
export const litellmPgPool = new Pool({
  connectionString: process.env.LITELLM_PG_URL || 'postgresql://iotuser:Techniccom.Postgres2026!@postgres:5432/litellm',
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
})
litellmPgPool.on('error', (err) => {
  console.warn('[AI-GATEWAY] LiteLLM PG Pool background warning:', err.message)
})

// Active SSE subscribers per studentId for instant ring-chart updates
const usageStreams = new Map()

export function getEffectiveAiLimits(student = null) {
  const globalCfg = db.getAiConfig()
  const custom = (student && student.aiLimits && typeof student.aiLimits === 'object') ? student.aiLimits : {}
  return {
    monthlyBudget: Number(custom.monthlyBudget ?? globalCfg.monthlyBudget),
    fiveHourLimit: Number(custom.fiveHourLimit ?? globalCfg.fiveHourLimit),
    rpmLimit: Number(custom.rpmLimit ?? globalCfg.rpmLimit),
    maxTokensPerReq: Number(custom.maxTokensPerReq ?? globalCfg.maxTokensPerReq),
    durationDays: Number(custom.durationDays ?? globalCfg.durationDays)
  }
}

function calcRemainingPercent(remaining, total) {
  if (!total || total <= 0) return 0
  if (remaining <= 0) return 0
  if (remaining >= total) return 100
  const pct = (remaining / total) * 100
  return Math.min(99.9, Math.max(0.1, Number(pct.toFixed(1))))
}

async function callLiteLlmAdmin(path, body) {
  const resp = await fetch(`${LITELLM_URL}${path}`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${LITELLM_MASTER_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  })
  if (!resp.ok) {
    const errText = await resp.text()
    throw new Error(`LiteLLM ${path} error (${resp.status}): ${errText}`)
  }
  return resp.json().catch(() => ({}))
}

export async function ensureStudentAiKey(student, forceRegenerate = false) {
  const cleanId = String(student.studentId || '').trim()
  const limits = getEffectiveAiLimits(student)

  if (!forceRegenerate && student.aiKey) {
    const expiresAt = new Date(student.aiKeyExpiresAt || Date.now() + limits.durationDays * 86400000)
    if (expiresAt > new Date()) {
      return { created: false, student }
    }
  }

  // Delete old key alias on regenerate so LiteLLM doesn't conflict on alias
  if (forceRegenerate && student.aiKey) {
    try {
      await callLiteLlmAdmin('/key/delete', { keys: [student.aiKey] })
    } catch (delErr) {
      console.warn(`[AI-GATEWAY] Old key delete warning for ${cleanId}:`, delErr.message)
    }
  }

  console.log(`[AI-GATEWAY] Generating virtual key for student ${cleanId}...`)
  const keyData = await callLiteLlmAdmin('/key/generate', {
    key_alias: `std-${cleanId}-${Date.now().toString(36).slice(-4)}`,
    duration: `${limits.durationDays}d`,
    rpm_limit: limits.rpmLimit,
    max_budget: limits.monthlyBudget,
    models: ALLOWED_MODELS,
    metadata: {
      studentId: cleanId,
      fullName: student.fullName || 'Student',
      role: 'student'
    }
  })

  student.aiKey = keyData.key
  student.aiKeyAlias = keyData.key_alias || `std-${cleanId}`
  student.aiKeyCreatedAt = keyData.created_at || new Date().toISOString()
  student.aiKeyExpiresAt = keyData.expires || new Date(Date.now() + limits.durationDays * 24 * 3600 * 1000).toISOString()
  student.aiBlocked = false
  if (forceRegenerate) {
    student.aiUsageResetAt = new Date().toISOString()
    student.aiTokensUsed = 0
  } else {
    student.aiTokensUsed = student.aiTokensUsed || 0
  }

  db.saveStudent(student)
  db.addLog(forceRegenerate ? 'AI_KEY_REGENERATED' : 'AI_KEY_CLAIMED', { studentId: cleanId, alias: student.aiKeyAlias })
  return { created: true, student }
}

export async function syncStudentKeyWithLiteLLM(student) {
  if (!student?.aiKey) return null
  const limits = getEffectiveAiLimits(student)
  const payload = {
    key: student.aiKey,
    rpm_limit: limits.rpmLimit,
    max_budget: limits.monthlyBudget,
    duration: `${limits.durationDays}d`
  }
  const result = await callLiteLlmAdmin('/key/update', payload)
  if (result?.expires) {
    student.aiKeyExpiresAt = result.expires
  } else {
    student.aiKeyExpiresAt = new Date(Date.now() + limits.durationDays * 24 * 3600 * 1000).toISOString()
  }
  db.saveStudent(student)
  return result
}

export async function setStudentAiKeyBlocked(student, blocked) {
  student.aiBlocked = Boolean(blocked)
  db.saveStudent(student)
  if (student.aiKey) {
    await callLiteLlmAdmin(blocked ? '/key/block' : '/key/unblock', { key: student.aiKey })
  }
  return student
}

export async function queryAllStudentSpendStats() {
  const statsByAlias = new Map()
  try {
    const res = await litellmPgPool.query(`
      SELECT
        v.key_alias,
        COUNT(s.request_id)::int AS total_requests,
        COALESCE(SUM(s.total_tokens), 0)::int AS total_tokens,
        COALESCE(SUM(CASE WHEN s."startTime" >= (NOW() AT TIME ZONE 'UTC') - INTERVAL '5 hour' THEN s.total_tokens ELSE 0 END), 0)::int AS tokens_last_5h,
        COALESCE(SUM(CASE WHEN s."startTime" >= (NOW() AT TIME ZONE 'UTC') - INTERVAL '1 minute' THEN 1 ELSE 0 END), 0)::int AS requests_last_minute,
        MAX(s."startTime") AS last_used_at
      FROM "LiteLLM_VerificationToken" v
      LEFT JOIN "LiteLLM_SpendLogs" s ON s.api_key = v.token
      WHERE v.key_alias IS NOT NULL
      GROUP BY v.key_alias;
    `)
    for (const row of res.rows) {
      statsByAlias.set(row.key_alias, row)
    }
  } catch (err) {
    console.warn('[AI-GATEWAY] Aggregate spend query warning:', err.message)
  }
  return statsByAlias
}

export async function queryStudentUsageMetrics(student) {
  const cleanId = String(student.studentId || '').trim()
  const keyAlias = student.aiKeyAlias || `std-${cleanId}`
  const resetAtIso = student.aiUsageResetAt ? new Date(student.aiUsageResetAt).toISOString() : '1970-01-01T00:00:00.000Z'

  let usedTokens = student.aiTokensUsed || 0
  let totalRequests = 0
  let requestsLastMinute = 0
  let tokensLast5h = 0
  let lastUsedAt = null

  try {
    const statsRes = await litellmPgPool.query(`
      SELECT
        COALESCE(SUM(total_tokens), 0)::int AS used_tokens,
        COUNT(*)::int AS total_requests,
        COALESCE(SUM(CASE WHEN "startTime" >= (NOW() AT TIME ZONE 'UTC') - INTERVAL '1 minute' THEN 1 ELSE 0 END), 0)::int AS requests_last_minute,
        COALESCE(SUM(CASE WHEN "startTime" >= GREATEST((NOW() AT TIME ZONE 'UTC') - INTERVAL '5 hour', $2::timestamp) THEN total_tokens ELSE 0 END), 0)::int AS tokens_last_5h,
        MAX("startTime") AS last_used_at
      FROM "LiteLLM_SpendLogs"
      WHERE api_key IN (
        SELECT token FROM "LiteLLM_VerificationToken" WHERE key_alias = $1
      )
      AND "startTime" >= $2::timestamp;
    `, [keyAlias, resetAtIso.replace('Z', '')])

    if (statsRes.rows && statsRes.rows[0]) {
      usedTokens = statsRes.rows[0].used_tokens || 0
      totalRequests = statsRes.rows[0].total_requests || 0
      requestsLastMinute = statsRes.rows[0].requests_last_minute || 0
      tokensLast5h = statsRes.rows[0].tokens_last_5h || 0
      lastUsedAt = statsRes.rows[0].last_used_at || null
      if (usedTokens !== student.aiTokensUsed) {
        student.aiTokensUsed = usedTokens
        db.saveStudent(student)
      }
    }
  } catch (pgErr) {
    console.warn('[AI-GATEWAY] PostgreSQL real-time stats query warning:', pgErr.message)
  }

  return { usedTokens, totalRequests, requestsLastMinute, tokensLast5h, lastUsedAt }
}

export async function buildStudentAiUsage(student, req = null) {
  const cleanId = String(student.studentId || '').trim()
  const limits = getEffectiveAiLimits(student)
  const urls = resolveAiUrls(req)
  if (!student.aiKey) {
    return {
      claimed: false,
      message: 'ยังไม่ได้ขอรับ API Key ส่วนตัว',
      aiBlocked: Boolean(student.aiBlocked)
    }
  }

  const keyAlias = student.aiKeyAlias || `std-${cleanId}`
  const { usedTokens, totalRequests, requestsLastMinute, tokensLast5h } = await queryStudentUsageMetrics(student)
  let keyStatus = student.aiBlocked ? 'blocked' : 'active'
  let expiresAt = student.aiKeyExpiresAt

  try {
    const infoResp = await fetch(`${LITELLM_URL}/key/info?key=${encodeURIComponent(student.aiKey)}`, {
      headers: { 'Authorization': `Bearer ${LITELLM_MASTER_KEY}` }
    })
    if (infoResp.ok) {
      const infoData = await infoResp.json()
      const info = infoData.info || {}
      if (!student.aiBlocked) keyStatus = info.status || 'active'
      if (info.expires && !student.aiKeyExpiresAt) expiresAt = info.expires
    }
  } catch {
    // Use cached status if LiteLLM query fails
  }

  const remainingTokens = Math.max(0, limits.monthlyBudget - usedTokens)
  const tokenRemainingPercent = calcRemainingPercent(remainingTokens, limits.monthlyBudget)

  const fiveHourRemainingTokens = Math.max(0, limits.fiveHourLimit - tokensLast5h)
  const fiveHourPercent = calcRemainingPercent(fiveHourRemainingTokens, limits.fiveHourLimit)

  const rpmRemaining = Math.max(0, limits.rpmLimit - requestsLastMinute)
  const rpmPercent = calcRemainingPercent(rpmRemaining, limits.rpmLimit)

  const expDate = new Date(expiresAt)
  const msRemaining = Math.max(0, expDate.getTime() - Date.now())
  const daysRemaining = Math.floor(msRemaining / (1000 * 60 * 60 * 24))
  const hoursRemaining = Math.floor((msRemaining % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
  const keyDaysPercent = Math.min(100, Math.max(0, Number(((msRemaining / (limits.durationDays * 86400000)) * 100).toFixed(1))))

  return {
    claimed: true,
    key: student.aiKey,
    keyAlias,
    apiBaseUrl: urls.apiBaseUrl,
    chatUrl: urls.chatUrl,
    model: 'gemma',
    modelLabel: 'Gemma 4:26B',
    status: keyStatus,
    aiBlocked: Boolean(student.aiBlocked),
    lastUpdated: new Date().toISOString(),
    totalRequests,
    limits: {
      monthlyBudget: limits.monthlyBudget,
      usedTokens,
      remainingTokens,
      tokenRemainingPercent,
      tokenRefreshText: usedTokens > 0
        ? `ใช้ไป ${usedTokens.toLocaleString()} / ${limits.monthlyBudget.toLocaleString()} โทเค็น · รีเฟรชในอีก ${daysRemaining} วัน ${hoursRemaining} ชม.`
        : `คงเหลือ ${limits.monthlyBudget.toLocaleString()} โทเค็น · รีเฟรชในอีก ${daysRemaining} วัน ${hoursRemaining} ชม.`,

      fiveHourLimit: limits.fiveHourLimit,
      tokensLast5h,
      fiveHourRemainingTokens,
      fiveHourPercent,
      fiveHourRefreshText: tokensLast5h > 0
        ? `ใช้ไป ${tokensLast5h.toLocaleString()} / ${limits.fiveHourLimit.toLocaleString()} โทเค็น ในรอบ 5 ชั่วโมงล่าสุด`
        : `พร้อมใช้งาน ${limits.fiveHourLimit.toLocaleString()} โทเค็น ในรอบ 5 ชั่วโมง`,

      rpmLimit: limits.rpmLimit,
      requestsLastMinute,
      rpmRemaining,
      rpmPercent,
      rpmRefreshText: requestsLastMinute > 0
        ? `ใช้งาน ${requestsLastMinute} / ${limits.rpmLimit} ครั้ง ใน 1 นาทีล่าสุด`
        : `รองรับสูงสุด ${limits.rpmLimit} คำขอต่อนาที`,

      maxTokensPerReq: limits.maxTokensPerReq,
      maxTokensPercent: 100,
      maxTokensText: `จำกัดสูงสุด ${limits.maxTokensPerReq.toLocaleString()} โทเค็นต่อคำตอบ`,

      expiresAt,
      daysRemaining,
      hoursRemaining,
      keyDaysPercent,
      keyRefreshText: `คงเหลือ ${daysRemaining} วัน ${hoursRemaining} ชั่วโมง (หมดอายุ ${expDate.toLocaleDateString('th-TH')})`,
      isExpired: msRemaining <= 0,

      fallbackAvailabilityPercent: 100,
      fallbackText: 'สลับใช้งาน Nemotron / GLM อัตโนมัติเมื่อโมเดลหลักไม่ว่าง'
    }
  }
}

export async function broadcastStudentUsage(studentId) {
  const subs = usageStreams.get(studentId)
  if (!subs || subs.size === 0) return
  const student = db.getStudent(studentId)
  if (!student) return
  try {
    const payload = `data: ${JSON.stringify(await buildStudentAiUsage(student))}\n\n`
    for (const res of subs) {
      if (!res.writableEnded) res.write(payload)
    }
  } catch (err) {
    console.warn('[AI-GATEWAY] SSE broadcast error:', err.message)
  }
}

export function broadcastAllUsageStreams() {
  for (const studentId of usageStreams.keys()) {
    broadcastStudentUsage(studentId)
  }
}

function scheduleUsageBroadcast(studentId) {
  if (!studentId) return
  setTimeout(() => broadcastStudentUsage(studentId), 350)
  setTimeout(() => broadcastStudentUsage(studentId), 1500)
}

// 1. Get Public AI Config & Limits
router.get('/config', (req, res) => {
  const cfg = db.getAiConfig()
  const urls = resolveAiUrls(req)
  res.json({
    status: 'ok',
    model: 'gemma',
    modelLabel: 'Gemma 4:26B (Thai Instruction Tuned)',
    apiBaseUrl: urls.apiBaseUrl,
    chatUrl: urls.chatUrl,
    limits: {
      rpm: cfg.rpmLimit,
      maxTokens: cfg.maxTokensPerReq,
      monthlyBudget: cfg.monthlyBudget,
      fiveHourLimit: cfg.fiveHourLimit,
      durationDays: cfg.durationDays
    }
  })
})

// 2. Claim Personal Virtual API Key
router.post('/claim', async (req, res) => {
  try {
    const cleanId = String(req.body?.studentId || '').trim()
    if (!cleanId) {
      return res.status(400).json({ error: 'กรุณาระบุรหัสนักศึกษา' })
    }

    const student = db.getStudent(cleanId)
    if (!student) {
      return res.status(404).json({ error: 'ไม่พบบัญชีนักศึกษานี้ในระบบ' })
    }

    const { created } = await ensureStudentAiKey(student)
    const usage = await buildStudentAiUsage(student, req)

    return res.json({
      success: true,
      message: created
        ? 'สร้าง API Key ส่วนตัวสำหรับโครงงานเรียบร้อยแล้ว!'
        : 'พบ API Key ส่วนตัวเดิมของคุณ พร้อมใช้งานทันที',
      ...usage
    })
  } catch (err) {
    console.error('[AI-GATEWAY] Claim error:', err)
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการขอรับ API Key: ' + err.message })
  }
})

// 3. Get Student Usage & Limits
router.get('/usage/:studentId', async (req, res) => {
  try {
    const cleanId = String(req.params.studentId || '').trim()
    const student = db.getStudent(cleanId)
    if (!student) {
      return res.status(404).json({ error: 'ไม่พบข้อมูลนักศึกษา' })
    }
    return res.json(await buildStudentAiUsage(student, req))
  } catch (err) {
    console.error('[AI-GATEWAY] Usage error:', err)
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการดึงข้อมูลโควตา: ' + err.message })
  }
})

// 4. Real-Time SSE Stream for Student Usage Ring Charts
router.get('/usage/:studentId/stream', async (req, res) => {
  const cleanId = String(req.params.studentId || '').trim()
  const student = db.getStudent(cleanId)
  if (!student) {
    return res.status(404).json({ error: 'ไม่พบข้อมูลนักศึกษา' })
  }

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders?.()

  if (!usageStreams.has(cleanId)) usageStreams.set(cleanId, new Set())
  usageStreams.get(cleanId).add(res)

  try {
    const initial = await buildStudentAiUsage(student, req)
    res.write(`data: ${JSON.stringify(initial)}\n\n`)
  } catch (err) {
    console.warn('[AI-GATEWAY] Initial SSE error:', err.message)
  }

  const interval = setInterval(async () => {
    if (res.writableEnded) return
    const latest = db.getStudent(cleanId)
    if (!latest) return
    try {
      res.write(`data: ${JSON.stringify(await buildStudentAiUsage(latest, req))}\n\n`)
    } catch {
      // ignore transient poll errors
    }
  }, 4000)

  req.on('close', () => {
    clearInterval(interval)
    const set = usageStreams.get(cleanId)
    if (set) {
      set.delete(res)
      if (set.size === 0) usageStreams.delete(cleanId)
    }
  })
})

// 5. Open WebUI Identity-Aware Proxy -> LiteLLM (enforces block, 5h & monthly limits, max_tokens)
router.all(['/owui/v1', '/owui/v1/*'], async (req, res) => {
  const subPath = req.originalUrl.replace(/^\/api\/ai\/owui/, '') || '/v1'
  const targetUrl = `${LITELLM_URL}${subPath}`
  let resolvedStudentId = null
  let effectiveLimits = null

  try {
    const owuiEmail = String(req.headers['x-openwebui-user-email'] || '').trim().toLowerCase()
    const match = owuiEmail.match(/^([a-z0-9_-]+)@lbtech\.ac\.th$/i)

    let authHeader = `Bearer ${LITELLM_MASTER_KEY}`
    if (match) {
      const student = db.getStudent(match[1])
      if (student) {
        resolvedStudentId = student.studentId
        effectiveLimits = getEffectiveAiLimits(student)

        if (subPath.includes('completions')) {
          if (student.aiBlocked) {
            return res.status(403).json({
              error: { message: 'สิทธิ์การใช้งาน AI ของบัญชีนี้ถูกระงับชั่วคราว กรุณาติดต่ออาจารย์ผู้สอน' }
            })
          }
          const metrics = await queryStudentUsageMetrics(student)
          if (metrics.usedTokens >= effectiveLimits.monthlyBudget) {
            return res.status(429).json({
              error: { message: `ใช้งานครบโควตารายเดือน (${effectiveLimits.monthlyBudget.toLocaleString()} โทเค็น) แล้ว กรุณาติดต่ออาจารย์เพื่อขอเพิ่มโควตา` }
            })
          }
          if (metrics.tokensLast5h >= effectiveLimits.fiveHourLimit) {
            return res.status(429).json({
              error: { message: `ใช้งานครบโควตารอบ 5 ชั่วโมง (${effectiveLimits.fiveHourLimit.toLocaleString()} โทเค็น) แล้ว กรุณารอสักครู่หรือติดต่ออาจารย์` }
            })
          }
        }

        try {
          await ensureStudentAiKey(student)
          if (student.aiKey) authHeader = `Bearer ${student.aiKey}`
        } catch (keyErr) {
          console.warn(`[AI-OWUI-PROXY] Could not resolve virtual key for ${student.studentId}:`, keyErr.message)
        }
      }
    }

    const forwardHeaders = {}
    for (const [k, v] of Object.entries(req.headers)) {
      const lk = k.toLowerCase()
      if (lk === 'host' || lk === 'content-length' || lk === 'authorization' || lk === 'connection') continue
      if (typeof v === 'string') forwardHeaders[k] = v
    }
    forwardHeaders['authorization'] = authHeader

    const fetchOpts = {
      method: req.method,
      headers: forwardHeaders
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const contentType = String(req.headers['content-type'] || '')
      if (contentType.includes('application/json') && req.body && typeof req.body === 'object') {
        const payloadBody = { ...req.body }
        if (effectiveLimits && subPath.includes('completions')) {
          const reqMax = Number(payloadBody.max_tokens)
          if (!reqMax || reqMax > effectiveLimits.maxTokensPerReq) {
            payloadBody.max_tokens = effectiveLimits.maxTokensPerReq
          }
        }
        forwardHeaders['content-type'] = 'application/json'
        fetchOpts.body = JSON.stringify(payloadBody)
      } else if (typeof req.body === 'string') {
        fetchOpts.body = req.body
      } else {
        fetchOpts.body = req
        fetchOpts.duplex = 'half'
      }
    }

    const upstream = await fetch(targetUrl, fetchOpts)
    res.status(upstream.status)

    upstream.headers.forEach((val, key) => {
      const lk = key.toLowerCase()
      if (lk === 'transfer-encoding' || lk === 'connection' || lk === 'content-length') return
      res.setHeader(key, val)
    })

    if (!upstream.body) {
      const buf = Buffer.from(await upstream.arrayBuffer())
      res.end(buf)
      if (resolvedStudentId && subPath.includes('completions')) scheduleUsageBroadcast(resolvedStudentId)
      return
    }

    const nodeStream = Readable.fromWeb(upstream.body)
    nodeStream.on('end', () => {
      if (resolvedStudentId && subPath.includes('completions')) {
        scheduleUsageBroadcast(resolvedStudentId)
      }
    })
    nodeStream.on('error', (err) => {
      console.warn('[AI-OWUI-PROXY] Upstream stream error:', err.message)
      if (!res.headersSent) res.status(502).end()
      else res.end()
    })
    nodeStream.pipe(res)
  } catch (err) {
    console.error('[AI-OWUI-PROXY] Proxy error:', err.message)
    if (!res.headersSent) {
      res.status(502).json({ error: { message: 'AI Gateway proxy error: ' + err.message } })
    }
  }
})

export default router
