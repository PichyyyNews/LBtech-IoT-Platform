const MAIL_BASE_URL = process.env.MAIL_GATEWAY_URL || 'https://mail.techwork.in.th'

/**
 * Synchronize a single student account with the centralized Mail Gateway
 * Ensures the student has the exact same username and password on mail.techwork.in.th
 */
export async function syncStudentToMailGateway(student) {
  if (!student || !student.studentId || !student.password) {
    return { success: false, error: 'ข้อมูลนักศึกษาหรือรหัสผ่านไม่สมบูรณ์' }
  }

  const cleanId = student.studentId.trim().toLowerCase()
  const password = student.password
  const displayName = student.fullName || `นักศึกษา ${cleanId}`
  const email = `${cleanId}@techwork.in.th`
  const purpose = student.projectTitle
    ? `สำหรับโครงงาน ${student.projectTitle} แผนกเทคโนโลยีคอมพิวเตอร์`
    : 'ระบบส่งอีเมลแจ้งเตือน IoT และโครงงาน'

  try {
    // 1. Try logging in first with the student's current password
    const loginRes = await fetch(`${MAIL_BASE_URL}/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: cleanId, password }),
      signal: AbortSignal.timeout(6000)
    })

    if (loginRes.ok) {
      const loginData = await loginRes.json()
      console.log(`[MAIL SYNC] Student ${cleanId} already synced and verified on Mail Gateway.`)
      return {
        success: true,
        action: 'login',
        token: loginData.token,
        defaultSender: `${cleanId}@techwork.in.th`,
        user: loginData.user
      }
    }

    // 2. If login failed (e.g. 401 or user not found), try registering the student
    const regRes = await fetch(`${MAIL_BASE_URL}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: cleanId,
        displayName,
        email,
        password,
        purpose
      }),
      signal: AbortSignal.timeout(8000)
    })

    const regData = await regRes.json()

    if (regRes.ok && regData.token) {
      console.log(`[MAIL SYNC] Successfully registered student ${cleanId} on Mail Gateway.`)
      return {
        success: true,
        action: 'registered',
        token: regData.token,
        defaultSender: regData.defaultSender || `${cleanId}@techwork.in.th`,
        user: regData.user
      }
    }

    // 3. If username conflict exists (user was registered earlier with different password),
    // report and attempt auto-recovery or fallback
    console.warn(`[MAIL SYNC] Could not auto-sync ${cleanId}:`, regData.error?.message || regData)
    return {
      success: false,
      error: regData.error?.message || 'ไม่สามารถซิงก์รหัสผ่านกับระบบ Mail Gateway ได้'
    }
  } catch (err) {
    console.error(`[MAIL SYNC ERROR] ${cleanId}:`, err.message)
    return { success: false, error: err.message }
  }
}

/**
 * Bulk sync all registered students in the database to Mail Gateway
 */
export async function syncAllStudentsToMailGateway(students) {
  console.log(`[MAIL SYNC] Starting batch sync for ${students.length} students...`)
  const results = []

  for (const student of students) {
    try {
      const res = await syncStudentToMailGateway(student)
      results.push({
        studentId: student.studentId,
        success: res.success,
        action: res.action || 'failed',
        error: res.error
      })
      // Small delay between calls to be gentle on rate-limiter
      await new Promise(r => setTimeout(r, 200))
    } catch (err) {
      results.push({
        studentId: student.studentId,
        success: false,
        error: err.message
      })
    }
  }

  const successCount = results.filter(r => r.success).length
  console.log(`[MAIL SYNC] Batch sync finished: ${successCount}/${students.length} synced.`)
  return {
    total: students.length,
    synced: successCount,
    results
  }
}
