import assert from 'node:assert/strict'
import { resolveAiUrls } from './routes/ai.js'
import { getMcpBaseDomain } from './routes/mcp.js'

console.log('--- Testing Dual-Domain Resolution Logic ---')

// 1. Test resolveAiUrls
{
  // Default fallback (no req or empty)
  const defaultUrls = resolveAiUrls(null)
  assert.equal(defaultUrls.apiBaseUrl, 'https://ai-api.techwork.in.th/v1')
  assert.equal(defaultUrls.chatUrl, 'https://ai.techwork.in.th')

  // Explicit techwork.in.th Host
  const techworkUrls = resolveAiUrls({ headers: { host: 'iot.techwork.in.th' } })
  assert.equal(techworkUrls.apiBaseUrl, 'https://ai-api.techwork.in.th/v1')
  assert.equal(techworkUrls.chatUrl, 'https://ai.techwork.in.th')

  // Explicit pichyy.qzz.io Host
  const pichyyUrls = resolveAiUrls({ headers: { host: 'iot.pichyy.qzz.io' } })
  assert.equal(pichyyUrls.apiBaseUrl, 'https://ai-api.pichyy.qzz.io/v1')
  assert.equal(pichyyUrls.chatUrl, 'https://ai.pichyy.qzz.io')

  // X-Forwarded-Host header precedence
  const xfwdPichyy = resolveAiUrls({ headers: { 'x-forwarded-host': 'ai.pichyy.qzz.io', host: 'localhost:5000' } })
  assert.equal(xfwdPichyy.apiBaseUrl, 'https://ai-api.pichyy.qzz.io/v1')
  assert.equal(xfwdPichyy.chatUrl, 'https://ai.pichyy.qzz.io')

  const xfwdTechwork = resolveAiUrls({ headers: { 'x-forwarded-host': 'ai.techwork.in.th', host: 'localhost:5000' } })
  assert.equal(xfwdTechwork.apiBaseUrl, 'https://ai-api.techwork.in.th/v1')
  assert.equal(xfwdTechwork.chatUrl, 'https://ai.techwork.in.th')

  console.log('✓ resolveAiUrls passed all test cases')
}

// 2. Test getMcpBaseDomain
{
  assert.equal(getMcpBaseDomain(null), 'techwork.in.th')
  assert.equal(getMcpBaseDomain({ headers: { host: 'iot.techwork.in.th' } }), 'techwork.in.th')
  assert.equal(getMcpBaseDomain({ headers: { host: 'iot.pichyy.qzz.io' } }), 'pichyy.qzz.io')
  assert.equal(getMcpBaseDomain({ headers: { 'x-forwarded-host': 'iot.pichyy.qzz.io' } }), 'pichyy.qzz.io')
  assert.equal(getMcpBaseDomain({ headers: { 'x-forwarded-host': 'iot.techwork.in.th' } }), 'techwork.in.th')

  console.log('✓ getMcpBaseDomain passed all test cases')
}

// 3. Test Student Subdomain resolution
{
  const studentId = '6612345678'
  const resolveSubdomain = (req, server) => {
    const host = (req?.headers?.['x-forwarded-host'] || req?.headers?.['host'] || '').toLowerCase()
    const baseDomain = host.includes('pichyy.qzz.io') ? 'pichyy.qzz.io' : 'techwork.in.th'
    return `${server.studentId || server.vmid}.${baseDomain}`
  }

  assert.equal(
    resolveSubdomain({ headers: { host: 'iot.techwork.in.th' } }, { studentId }),
    '6612345678.techwork.in.th'
  )
  assert.equal(
    resolveSubdomain({ headers: { host: 'iot.pichyy.qzz.io' } }, { studentId }),
    '6612345678.pichyy.qzz.io'
  )

  console.log('✓ Student Subdomain resolution passed all test cases')
}

console.log('All backend dual-domain tests passed successfully!')
