import assert from 'node:assert/strict'

function getBaseDomain(hostname) {
  if (!hostname) return 'techwork.in.th'
  const host = hostname.toLowerCase()
  if (host.includes('pichyy.qzz.io')) return 'pichyy.qzz.io'
  return 'techwork.in.th'
}

function getCookieDomain(hostname) {
  if (!hostname) return ''
  const host = hostname.toLowerCase()
  if (host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return ''
  const baseDomain = getBaseDomain(hostname)
  return `; domain=.${baseDomain}`
}

console.log('--- Testing Frontend Domain & Cookie Helpers ---')

// 1. techwork.in.th testing
assert.equal(getBaseDomain('techwork.in.th'), 'techwork.in.th')
assert.equal(getBaseDomain('iot.techwork.in.th'), 'techwork.in.th')
assert.equal(getBaseDomain('ai.techwork.in.th'), 'techwork.in.th')
assert.equal(getCookieDomain('iot.techwork.in.th'), '; domain=.techwork.in.th')

// 2. pichyy.qzz.io testing
assert.equal(getBaseDomain('pichyy.qzz.io'), 'pichyy.qzz.io')
assert.equal(getBaseDomain('iot.pichyy.qzz.io'), 'pichyy.qzz.io')
assert.equal(getBaseDomain('ai.pichyy.qzz.io'), 'pichyy.qzz.io')
assert.equal(getCookieDomain('iot.pichyy.qzz.io'), '; domain=.pichyy.qzz.io')

// 3. Localhost & IP testing (cookie domain should be empty string to allow host-only cookie)
assert.equal(getCookieDomain('localhost'), '')
assert.equal(getCookieDomain('127.0.0.1'), '')
assert.equal(getCookieDomain('10.10.10.108'), '')

console.log('✓ All frontend domain & cookie tests passed successfully!')
