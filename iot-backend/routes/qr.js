import { Router } from 'express'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const router = Router()
export const uploadsDir = path.resolve(__dirname, '../data/uploads')

// Ensure uploads directory exists
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true })
}

/**
 * POST /api/qr/upload
 * Upload an image or file to be encoded in a QR code with a permanent public URL
 */
router.post('/upload', (req, res) => {
  try {
    const { filename, fileData, contentType } = req.body

    if (!filename || !fileData) {
      return res.status(400).json({
        success: false,
        error: 'กรุณาส่งชื่อไฟล์ (filename) และข้อมูลไฟล์ (fileData)'
      })
    }

    // Clean filename
    const ext = path.extname(filename) || ''
    const base = path.basename(filename, ext).replace(/[^a-zA-Z0-9_\-\u0E00-\u0E7F]/g, '_').substring(0, 50)
    const uniqueFilename = `qr_${Date.now()}_${base}${ext}`
    const targetFilePath = path.join(uploadsDir, uniqueFilename)

    // Strip data URI header if provided (e.g. data:image/png;base64,...)
    const cleanBase64 = fileData.replace(/^data:[^;]+;base64,/, '')
    const fileBuffer = Buffer.from(cleanBase64, 'base64')

    // File size guard (30MB max)
    if (fileBuffer.length > 30 * 1024 * 1024) {
      return res.status(413).json({
        success: false,
        error: 'ขนาดไฟล์เกินกำหนด (สูงสุดไม่เกิน 30 MB)'
      })
    }

    fs.writeFileSync(targetFilePath, fileBuffer)

    // Determine host and proto from request (default to https for mobile scanning compatibility)
    const forwardedHost = req.headers['x-forwarded-host']
    const hostHeader = req.headers.host || 'iot.techwork.in.th'
    const host = (forwardedHost || hostHeader).split(',')[0].trim()
    const isLocalhost = host.includes('localhost') || host.includes('127.0.0.1')
    const proto = isLocalhost ? 'http' : 'https'

    const publicUrl = `${proto}://${host}/api/uploads/${encodeURIComponent(uniqueFilename)}`

    return res.json({
      success: true,
      filename: uniqueFilename,
      originalName: filename,
      size: fileBuffer.length,
      contentType: contentType || 'application/octet-stream',
      url: publicUrl
    })
  } catch (err) {
    console.error('[QR Upload Router Error]', err)
    return res.status(500).json({
      success: false,
      error: 'เกิดข้อผิดพลาดในการบันทึกไฟล์: ' + err.message
    })
  }
})

/**
 * GET /api/qr/files
 * List recent uploaded files for QR codes
 */
router.get('/files', (req, res) => {
  try {
    if (!fs.existsSync(uploadsDir)) {
      return res.json({ success: true, files: [] })
    }

    const fileList = fs.readdirSync(uploadsDir)
      .filter(f => f.startsWith('qr_'))
      .map(name => {
        const fullPath = path.join(uploadsDir, name)
        const stats = fs.statSync(fullPath)
        return {
          name,
          size: stats.size,
          createdAt: stats.birthtime || stats.mtime
        }
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 25)

    const forwardedHost = req.headers['x-forwarded-host']
    const hostHeader = req.headers.host || 'iot.techwork.in.th'
    const host = (forwardedHost || hostHeader).split(',')[0].trim()
    const isLocalhost = host.includes('localhost') || host.includes('127.0.0.1')
    const proto = isLocalhost ? 'http' : 'https'

    const files = fileList.map(f => ({
      ...f,
      url: `${proto}://${host}/api/uploads/${encodeURIComponent(f.name)}`
    }))

    return res.json({ success: true, files })
  } catch (err) {
    console.error('[QR Files Router Error]', err)
    return res.status(500).json({ success: false, error: err.message })
  }
})

/**
 * DELETE /api/qr/files/:filename
 * Remove an uploaded QR file
 */
router.delete('/files/:filename', (req, res) => {
  try {
    const rawName = path.basename(req.params.filename)
    if (!rawName.startsWith('qr_')) {
      return res.status(400).json({ success: false, error: 'ไม่อนุญาตให้ลบไฟล์นี้' })
    }
    const target = path.join(uploadsDir, rawName)
    if (fs.existsSync(target)) {
      fs.unlinkSync(target)
      return res.json({ success: true, message: 'ลบไฟล์สำเร็จ' })
    }
    return res.status(404).json({ success: false, error: 'ไม่พบไฟล์' })
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message })
  }
})

export default router
