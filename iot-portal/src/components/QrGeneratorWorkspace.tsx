import React, { useState, useEffect, useRef } from 'react'
import QRCodeStyling, {
  DotType,
  CornerSquareType,
  CornerDotType,
  ErrorCorrectionLevel,
  Options as QrOptions
} from 'qr-code-styling'
import {
  QrCode,
  Link as LinkIcon,
  Image as ImageIcon,
  FileText,
  Download,
  Copy,
  Check,
  Upload,
  RefreshCw,
  Sparkles,
  Palette,
  Eye,
  Trash2,
  ExternalLink,
  ShieldCheck,
  Sliders,
  FileCode,
  Printer,
  Maximize2
} from 'lucide-react'

interface StudentSession {
  studentId: string
  fullName: string
  projectTitle: string
  department: string
  token: string
}

interface QrGeneratorProps {
  session?: StudentSession | null
  baseDomain?: string
  isStandalone?: boolean
  resolvedTheme?: 'light' | 'dark'
}

type SourceTab = 'link' | 'image' | 'file'

interface PresetStyle {
  id: string
  name: string
  dotType: DotType
  cornerSquareType: CornerSquareType
  cornerDotType: CornerDotType
  dotColor: string
  cornerSquareColor: string
  cornerDotColor: string
  bgColor: string
}

const PRESET_STYLES: PresetStyle[] = [
  {
    id: 'clean-mono',
    name: 'คลาสสิก เรียบหรู (Clean Mono)',
    dotType: 'rounded',
    cornerSquareType: 'extra-rounded',
    cornerDotType: 'dot',
    dotColor: '#18181b',
    cornerSquareColor: '#18181b',
    cornerDotColor: '#18181b',
    bgColor: '#ffffff'
  },
  {
    id: 'modern-blue',
    name: 'โมเดิร์น บลู (Modern Blue)',
    dotType: 'dots',
    cornerSquareType: 'extra-rounded',
    cornerDotType: 'dot',
    dotColor: '#09090b',
    cornerSquareColor: '#09090b',
    cornerDotColor: '#2563eb',
    bgColor: '#ffffff'
  },
  {
    id: 'lbtech-blue',
    name: 'สีกรมท่า เทคนิคอล (Technical Blue)',
    dotType: 'rounded',
    cornerSquareType: 'extra-rounded',
    cornerDotType: 'square',
    dotColor: '#1d4ed8',
    cornerSquareColor: '#1e40af',
    cornerDotColor: '#1d4ed8',
    bgColor: '#ffffff'
  },
  {
    id: 'emerald-dark',
    name: 'ดาร์ก เอเมอรัลด์ (Emerald)',
    dotType: 'classy',
    cornerSquareType: 'square',
    cornerDotType: 'square',
    dotColor: '#047857',
    cornerSquareColor: '#065f46',
    cornerDotColor: '#047857',
    bgColor: '#ffffff'
  },
  {
    id: 'dark-mode',
    name: 'ดาร์กโหมด (Dark Minimal)',
    dotType: 'rounded',
    cornerSquareType: 'extra-rounded',
    cornerDotType: 'dot',
    dotColor: '#f4f4f5',
    cornerSquareColor: '#fafafa',
    cornerDotColor: '#fafafa',
    bgColor: '#18181b'
  }
]

export const QrGeneratorWorkspace: React.FC<QrGeneratorProps> = ({
  session,
  baseDomain = 'techwork.in.th',
  isStandalone = false,
  resolvedTheme = 'light'
}) => {
  // Source Mode: 'link' | 'image' | 'file'
  const [sourceTab, setSourceTab] = useState<SourceTab>('link')

  // Text / URL Source
  const defaultUrl = session?.studentId
    ? `https://${session.studentId}.${baseDomain}`
    : isStandalone
    ? `https://qr.${baseDomain}`
    : `https://iot.${baseDomain}`
  const [qrText, setQrText] = useState<string>(defaultUrl)

  // Uploaded Image State
  const [imageFile, setImageFile] = useState<{
    name: string
    size: number
    url: string
    previewUrl: string
  } | null>(null)
  const [isUploadingImage, setIsUploadingImage] = useState(false)
  const [imageUploadError, setImageUploadError] = useState<string>('')

  // Uploaded File State
  const [docFile, setDocFile] = useState<{
    name: string
    size: number
    url: string
    contentType: string
  } | null>(null)
  const [isUploadingDoc, setIsUploadingDoc] = useState(false)
  const [docUploadError, setDocUploadError] = useState<string>('')

  // Logo Settings - Default larger logo (0.38) per user request "ชอบ ใหญ่ๆ"
  const [useLogo, setUseLogo] = useState<boolean>(true)
  const [logoSource, setLogoSource] = useState<'default' | 'custom'>('default')
  const [customLogoUrl, setCustomLogoUrl] = useState<string>('')
  const [logoSize, setLogoSize] = useState<number>(0.38)
  const [logoMargin, setLogoMargin] = useState<number>(6)

  // Selected Preset ID
  const [activePresetId, setActivePresetId] = useState<string>('clean-mono')

  // Appearance Settings
  const [dotType, setDotType] = useState<DotType>('rounded')
  const [cornerSquareType, setCornerSquareType] = useState<CornerSquareType>('extra-rounded')
  const [cornerDotType, setCornerDotType] = useState<CornerDotType>('dot')

  // Colors
  const [dotColor, setDotColor] = useState<string>('#18181b')
  const [cornerSquareColor, setCornerSquareColor] = useState<string>('#18181b')
  const [cornerDotColor, setCornerDotColor] = useState<string>('#18181b')
  const [bgColor, setBgColor] = useState<string>('#ffffff')
  const [isTransparentBg, setIsTransparentBg] = useState<boolean>(false)

  // Advanced QR Settings
  const [errorCorrection, setErrorCorrection] = useState<ErrorCorrectionLevel>('H')
  const [qrMargin, setQrMargin] = useState<number>(8)
  const [downloadSize, setDownloadSize] = useState<number>(1024)

  // Action Feedbacks
  const [copiedLink, setCopiedLink] = useState(false)
  const [copiedImage, setCopiedImage] = useState(false)
  const [isExporting, setIsExporting] = useState(false)

  // QR Engine Instance & DOM Container
  const containerRef = useRef<HTMLDivElement>(null)
  const qrEngineRef = useRef<QRCodeStyling | null>(null)

  // Determine effective QR data based on active tab
  const getEffectiveData = (): string => {
    if (sourceTab === 'link') {
      return qrText.trim() || `https://qr.${baseDomain}`
    }
    if (sourceTab === 'image') {
      return imageFile?.url || `https://qr.${baseDomain}`
    }
    if (sourceTab === 'file') {
      return docFile?.url || `https://qr.${baseDomain}`
    }
    return `https://qr.${baseDomain}`
  }

  // Determine effective logo URL
  const getEffectiveLogo = (): string | undefined => {
    if (!useLogo) return undefined
    if (logoSource === 'default') {
      return '/logo.png'
    }
    return customLogoUrl || undefined
  }

  // Build options object
  const buildOptions = (): QrOptions => {
    const data = getEffectiveData()
    const logoUrl = getEffectiveLogo()
    const effectiveBg = isTransparentBg ? 'transparent' : bgColor

    // When logo is enabled or logoSize is large (>0.30), lock to 'H' (30% recovery)
    const effectiveEcc = (useLogo || logoSize >= 0.30) ? 'H' : errorCorrection

    return {
      width: 340,
      height: 340,
      type: 'canvas',
      data: data,
      image: logoUrl,
      margin: qrMargin,
      qrOptions: {
        errorCorrectionLevel: effectiveEcc
      },
      imageOptions: {
        hideBackgroundDots: true,
        imageSize: logoSize,
        margin: logoMargin,
        crossOrigin: 'anonymous'
      },
      dotsOptions: {
        type: dotType,
        color: dotColor
      },
      cornersSquareOptions: {
        type: cornerSquareType,
        color: cornerSquareColor || dotColor
      },
      cornersDotOptions: {
        type: cornerDotType,
        color: cornerDotColor || dotColor
      },
      backgroundOptions: {
        color: effectiveBg
      }
    }
  }

  // Mount or update QR code
  useEffect(() => {
    if (!containerRef.current) return

    const opts = buildOptions()

    if (!qrEngineRef.current) {
      qrEngineRef.current = new QRCodeStyling(opts)
      containerRef.current.innerHTML = ''
      qrEngineRef.current.append(containerRef.current)
    } else {
      qrEngineRef.current.update(opts)
    }
  }, [
    sourceTab,
    qrText,
    imageFile?.url,
    docFile?.url,
    useLogo,
    logoSource,
    customLogoUrl,
    logoSize,
    logoMargin,
    dotType,
    cornerSquareType,
    cornerDotType,
    dotColor,
    cornerSquareColor,
    cornerDotColor,
    bgColor,
    isTransparentBg,
    errorCorrection,
    qrMargin
  ])

  // Handle Image Upload
  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setImageUploadError('')
    setIsUploadingImage(true)

    try {
      const localPreview = URL.createObjectURL(file)

      const reader = new FileReader()
      reader.onload = async () => {
        const base64Data = reader.result as string
        try {
          const res = await fetch('/api/qr/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              filename: file.name,
              fileData: base64Data,
              contentType: file.type || 'image/png'
            })
          })

          const data = await res.json()
          if (!res.ok || !data.success) {
            throw new Error(data.error || 'อัปโหลดภาพไม่สำเร็จ')
          }

          const safeUrl = window.location.protocol === 'https:' && data.url.startsWith('http://')
            ? data.url.replace(/^http:\/\//, 'https://')
            : data.url

          setImageFile({
            name: file.name,
            size: file.size,
            url: safeUrl,
            previewUrl: localPreview
          })
        } catch (err: any) {
          console.error(err)
          setImageUploadError(err.message || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่ออัปโหลดได้')
          setImageFile({
            name: file.name,
            size: file.size,
            url: base64Data,
            previewUrl: localPreview
          })
        } finally {
          setIsUploadingImage(false)
        }
      }
      reader.readAsDataURL(file)
    } catch (err: any) {
      setImageUploadError(err.message || 'เกิดข้อผิดพลาดในการอ่านไฟล์')
      setIsUploadingImage(false)
    }
  }

  // Handle Document / File Upload
  const handleDocFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setDocUploadError('')
    setIsUploadingDoc(true)

    try {
      const reader = new FileReader()
      reader.onload = async () => {
        const base64Data = reader.result as string
        try {
          const res = await fetch('/api/qr/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              filename: file.name,
              fileData: base64Data,
              contentType: file.type || 'application/octet-stream'
            })
          })

          const data = await res.json()
          if (!res.ok || !data.success) {
            throw new Error(data.error || 'อัปโหลดไฟล์ไม่สำเร็จ')
          }

          const safeUrl = window.location.protocol === 'https:' && data.url.startsWith('http://')
            ? data.url.replace(/^http:\/\//, 'https://')
            : data.url

          setDocFile({
            name: file.name,
            size: file.size,
            url: safeUrl,
            contentType: file.type || 'application/octet-stream'
          })
        } catch (err: any) {
          console.error(err)
          setDocUploadError(err.message || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่ออัปโหลดได้')
        } finally {
          setIsUploadingDoc(false)
        }
      }
      reader.readAsDataURL(file)
    } catch (err: any) {
      setDocUploadError(err.message || 'เกิดข้อผิดพลาดในการอ่านไฟล์')
      setIsUploadingDoc(false)
    }
  }

  // Handle Custom Center Logo Upload
  const handleCustomLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = () => {
      setCustomLogoUrl(reader.result as string)
      setLogoSource('custom')
      setUseLogo(true)
    }
    reader.readAsDataURL(file)
  }

  // Apply Preset
  const applyPreset = (preset: PresetStyle) => {
    setActivePresetId(preset.id)
    setDotType(preset.dotType)
    setCornerSquareType(preset.cornerSquareType)
    setCornerDotType(preset.cornerDotType)
    setDotColor(preset.dotColor)
    setCornerSquareColor(preset.cornerSquareColor)
    setCornerDotColor(preset.cornerDotColor)
    setBgColor(preset.bgColor)
    setIsTransparentBg(false)
  }

  // Download High-Res PNG / SVG
  const handleDownload = async (extension: 'png' | 'svg') => {
    if (!qrEngineRef.current) return
    setIsExporting(true)
    try {
      const baseFilename = `qr_${Date.now()}`
      if (extension === 'png') {
        const downloadEngine = new QRCodeStyling({
          ...buildOptions(),
          width: downloadSize,
          height: downloadSize
        })
        await downloadEngine.download({ name: baseFilename, extension: 'png' })
      } else {
        const downloadEngine = new QRCodeStyling({
          ...buildOptions(),
          type: 'svg',
          width: 1024,
          height: 1024
        })
        await downloadEngine.download({ name: baseFilename, extension: 'svg' })
      }
    } catch (err) {
      console.error('Export error:', err)
    } finally {
      setIsExporting(false)
    }
  }

  // Copy PNG to Clipboard
  const handleCopyToClipboard = async () => {
    if (!qrEngineRef.current) return
    try {
      const exportEngine = new QRCodeStyling({
        ...buildOptions(),
        width: 1024,
        height: 1024
      })
      const blob = await exportEngine.getRawData('png')
      if (blob && blob instanceof Blob) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': blob })
        ])
        setCopiedImage(true)
        setTimeout(() => setCopiedImage(false), 2200)
      }
    } catch (err) {
      console.error('Clipboard copy failed:', err)
      navigator.clipboard.writeText(getEffectiveData())
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2000)
    }
  }

  // Print QR Code
  const handlePrint = () => {
    const dataUrl = containerRef.current?.querySelector('canvas')?.toDataURL('image/png')
    if (!dataUrl) return
    const printWindow = window.open('', '_blank')
    if (!printWindow) return

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>พิมพ์ QR Code - Techwork</title>
          <style>
            body {
              font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              min-height: 90vh;
              margin: 0;
              padding: 24px;
              color: #18181b;
            }
            .card {
              border: 1px solid #e4e4e7;
              border-radius: 16px;
              padding: 32px;
              text-align: center;
              max-width: 480px;
            }
            img {
              width: 320px;
              height: 320px;
              margin: 0 auto 16px;
              display: block;
            }
            h2 { margin: 0 0 8px; font-size: 18px; }
            p { margin: 0 0 16px; font-size: 13px; color: #71717a; word-break: break-all; }
            .meta { font-size: 11px; color: #a1a1aa; border-top: 1px solid #f4f4f5; padding-top: 12px; }
          </style>
        </head>
        <body>
          <div class="card">
            <h2>สแกนเพื่อเข้าถึง</h2>
            <img src="${dataUrl}" alt="QR Code" />
            <p>${getEffectiveData()}</p>
            <div class="meta">ระบบสร้าง QR Code คมชัดสูง • Techwork Studio</div>
          </div>
          <script>
            window.onload = () => {
              window.print();
            }
          </script>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  const effectiveData = getEffectiveData()

  return (
    <div className="space-y-6">
      {/* Top Banner inside IoT Portal (to inform students about the public link) */}
      {!isStandalone && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0">
              <QrCode className="h-4 w-4" />
            </div>
            <div className="text-xs">
              <span className="font-semibold text-zinc-900 dark:text-white">ระบบสร้าง QR Code สาธารณะ: </span>
              <span className="text-zinc-500 dark:text-zinc-400">
                เปิดให้ใช้งานฟรีแบบไม่มี Navbar/Sidebar ที่{' '}
                <a
                  href="https://qr.techwork.in.th"
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-zinc-900 dark:text-zinc-100 font-semibold underline underline-offset-2 hover:text-blue-600 dark:hover:text-blue-400"
                >
                  qr.techwork.in.th
                </a>
              </span>
            </div>
          </div>

          <a
            href="https://qr.techwork.in.th"
            target="_blank"
            rel="noreferrer"
            className="text-xs font-medium px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <span>เปิดหน้าเว็บสาธารณะ</span>
            <ExternalLink className="h-3 w-3 text-zinc-400" />
          </a>
        </div>
      )}

      {/* Header and Quick Presets */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h1 className="text-base sm:text-lg font-bold tracking-tight text-zinc-900 dark:text-white flex items-center gap-2">
            <span>ตัวสร้าง QR Code ความละเอียดสูง</span>
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            รองรับลิงก์ ภาพ และไฟล์เอกสาร พร้อมปรับขนาดโลโก้ใหญ่พิเศษ คมชัดสำหรับงานพิมพ์
          </p>
        </div>

        {/* Quick presets pills */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500 font-medium mr-1 hidden sm:inline">สไตล์:</span>
          {PRESET_STYLES.map((p) => {
            const isSelected = activePresetId === p.id
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p)}
                className={`text-[11px] px-2.5 py-1 rounded-full border transition-all cursor-pointer ${
                  isSelected
                    ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold shadow-2xs'
                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                {p.name.split(' (')[0]}
              </button>
            )
          })}
        </div>
      </div>

      {/* Main Grid: Left Controls (Form & Styles) vs Right Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Input Source & Customization (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Card 1: Data Source Selection (Tabs: Link / Image / File) */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-zinc-900 dark:text-white flex items-center gap-1.5 uppercase tracking-wider">
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-900 dark:bg-zinc-100" />
                1. ข้อมูลต้นทาง (Data Source)
              </label>
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                {sourceTab === 'link' ? 'ลิงก์ / ข้อความ' : sourceTab === 'image' ? 'รูปภาพ' : 'ไฟล์เอกสาร'}
              </span>
            </div>

            {/* Source Segmented Tabs */}
            <div className="grid grid-cols-3 p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-lg text-xs font-medium">
              <button
                type="button"
                onClick={() => setSourceTab('link')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-md transition-all cursor-pointer ${
                  sourceTab === 'link'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs font-semibold border border-zinc-200/60 dark:border-zinc-700/60'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <LinkIcon className="h-3.5 w-3.5" />
                <span>ลิงก์ / ข้อความ</span>
              </button>

              <button
                type="button"
                onClick={() => setSourceTab('image')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-md transition-all cursor-pointer ${
                  sourceTab === 'image'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs font-semibold border border-zinc-200/60 dark:border-zinc-700/60'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>รูปภาพ</span>
              </button>

              <button
                type="button"
                onClick={() => setSourceTab('file')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-md transition-all cursor-pointer ${
                  sourceTab === 'file'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs font-semibold border border-zinc-200/60 dark:border-zinc-700/60'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>ไฟล์เอกสาร</span>
              </button>
            </div>

            {/* TAB CONTENT: LINK */}
            {sourceTab === 'link' && (
              <div className="space-y-2.5 animate-in fade-in duration-150">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">
                      กรอก URL เว็บไซต์ หรือข้อความ
                    </span>
                    <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500">
                      {qrText.length} ตัวอักษร
                    </span>
                  </div>
                  <input
                    type="text"
                    value={qrText}
                    onChange={(e) => setQrText(e.target.value)}
                    placeholder="https:// หรือข้อความใดๆ"
                    className="w-full px-3 py-2 text-xs font-mono bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-hidden focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-500 transition-colors"
                  />
                </div>

                {/* Quick Shortcuts */}
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500">ทางลัด:</span>
                  <button
                    type="button"
                    onClick={() => setQrText(`https://iot.${baseDomain}`)}
                    className="text-[11px] px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
                  >
                    IoT Portal
                  </button>
                  {session?.studentId && (
                    <button
                      type="button"
                      onClick={() => setQrText(`https://${session.studentId}.${baseDomain}`)}
                      className="text-[11px] px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
                    >
                      โครงงาน ({session.studentId})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setQrText(`WIFI:T:WPA;S:LBTech-IoT;P:iot123456;;`)}
                    className="text-[11px] px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
                  >
                    Wi-Fi Connect
                  </button>
                </div>
              </div>
            )}

            {/* TAB CONTENT: IMAGE */}
            {sourceTab === 'image' && (
              <div className="space-y-3 animate-in fade-in duration-150">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  อัปโหลดรูปภาพที่ต้องการ สแกน QR แล้วระบบจะเปิดภาพดูได้ทันที
                </p>

                <div className="border-2 border-dashed border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500 rounded-xl p-4 text-center transition-colors">
                  <input
                    type="file"
                    id="image-file-input"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                    onChange={handleImageFileChange}
                    className="hidden"
                  />
                  <label
                    htmlFor="image-file-input"
                    className="flex flex-col items-center justify-center cursor-pointer gap-2"
                  >
                    <div className="h-9 w-9 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300">
                      <Upload className="h-4.5 w-4.5" />
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                        คลิกเพื่อเลือกรูปภาพ
                      </span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400"> หรือลากไฟล์มาวาง</span>
                    </div>
                    <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                      รองรับ PNG, JPG, WebP, SVG, GIF (สูงสุด 30MB)
                    </span>
                  </label>
                </div>

                {isUploadingImage && (
                  <div className="flex items-center gap-2 p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg text-xs text-zinc-600 dark:text-zinc-400">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-zinc-900 dark:text-zinc-100" />
                    <span>กำลังอัปโหลดรูปภาพ...</span>
                  </div>
                )}

                {imageUploadError && (
                  <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-600 dark:text-red-400">
                    {imageUploadError}
                  </div>
                )}

                {imageFile && (
                  <div className="flex items-center justify-between p-2.5 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-lg">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={imageFile.previewUrl}
                        alt="Preview"
                        className="h-10 w-10 object-cover rounded-md border border-zinc-200 dark:border-zinc-700 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                          {imageFile.name}
                        </div>
                        <div className="text-[11px] text-zinc-400 dark:text-zinc-500">
                          {(imageFile.size / 1024).toFixed(1)} KB • เปิดดูภาพได้ทันที
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={imageFile.url}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition-colors"
                        title="เปิดดูรูปภาพในแท็บใหม่"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setImageFile(null)}
                        className="p-1.5 rounded-md hover:bg-red-100 dark:hover:bg-red-900/40 text-red-600 dark:text-red-400 transition-colors cursor-pointer"
                        title="ยกเลิกไฟล์นี้"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: FILE */}
            {sourceTab === 'file' && (
              <div className="space-y-3 animate-in fade-in duration-150">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  อัปโหลดไฟล์เอกสาร รายงาน หรือ ZIP เมื่อสแกน QR จะดาวน์โหลดไฟล์ได้ทันที
                </p>

                <div className="border-2 border-dashed border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500 rounded-xl p-4 text-center transition-colors">
                  <input
                    type="file"
                    id="doc-file-input"
                    onChange={handleDocFileChange}
                    className="hidden"
                  />
                  <label
                    htmlFor="doc-file-input"
                    className="flex flex-col items-center justify-center cursor-pointer gap-2"
                  >
                    <div className="h-9 w-9 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300">
                      <Upload className="h-4.5 w-4.5" />
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                        คลิกเพื่อเลือกไฟล์เอกสาร
                      </span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400"> หรือลากไฟล์มาวาง</span>
                    </div>
                    <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                      รองรับ PDF, DOCX, ZIP, MP4, APK, TXT (สูงสุด 30MB)
                    </span>
                  </label>
                </div>

                {isUploadingDoc && (
                  <div className="flex items-center gap-2 p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg text-xs text-zinc-600 dark:text-zinc-400">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-zinc-900 dark:text-zinc-100" />
                    <span>กำลังอัปโหลดไฟล์...</span>
                  </div>
                )}

                {docUploadError && (
                  <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-600 dark:text-red-400">
                    {docUploadError}
                  </div>
                )}

                {docFile && (
                  <div className="flex items-center justify-between p-2.5 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-lg">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-9 w-9 rounded-lg bg-zinc-200 dark:bg-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 font-mono text-xs font-bold shrink-0 uppercase">
                        {docFile.name.split('.').pop() || 'FILE'}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                          {docFile.name}
                        </div>
                        <div className="text-[11px] text-zinc-400 dark:text-zinc-500">
                          {(docFile.size / 1024).toFixed(1)} KB • สแกนเพื่อดาวน์โหลด
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={docFile.url}
                        download
                        className="p-1.5 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition-colors"
                        title="ดาวน์โหลดไฟล์"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setDocFile(null)}
                        className="p-1.5 rounded-md hover:bg-red-100 dark:hover:bg-red-900/40 text-red-600 dark:text-red-400 transition-colors cursor-pointer"
                        title="ยกเลิกไฟล์นี้"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Card 2: Center Logo Customization ("ชอบ ใหญ่ๆ" + Quick Size Presets) */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-zinc-900 dark:text-white flex items-center gap-1.5 uppercase tracking-wider">
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-900 dark:bg-zinc-100" />
                2. โลโก้ตรงกลาง (Center Logo)
              </label>

              {/* Toggle Logo On/Off */}
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={useLogo}
                  onChange={(e) => setUseLogo(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-8 h-4.5 bg-zinc-200 peer-focus:outline-hidden rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all dark:border-zinc-600 peer-checked:bg-zinc-900 dark:peer-checked:bg-zinc-100" />
                <span className="ml-2 text-xs text-zinc-700 dark:text-zinc-300 font-medium">
                  {useLogo ? 'เปิด' : 'ปิด'}
                </span>
              </label>
            </div>

            {useLogo && (
              <div className="space-y-3.5 animate-in fade-in duration-150 pt-0.5">
                {/* Logo Preset Choices */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setLogoSource('default')
                    }}
                    className={`flex items-center gap-2.5 p-2 rounded-lg border text-left cursor-pointer transition-colors ${
                      logoSource === 'default'
                        ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-50 dark:bg-zinc-800 font-medium text-zinc-900 dark:text-white'
                        : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    <img
                      src="/logo.png"
                      alt="Logo Preset"
                      className="h-7 w-7 object-contain rounded shrink-0 bg-white p-0.5 border border-zinc-200 dark:border-zinc-700"
                    />
                    <div className="min-w-0">
                      <div className="truncate font-semibold">โลโก้สถาบัน (LBTech)</div>
                      <div className="text-[10px] text-zinc-400 dark:text-zinc-500">logo.png มาตรฐาน</div>
                    </div>
                  </button>

                  <div className="relative">
                    <input
                      type="file"
                      id="custom-logo-input"
                      accept="image/png,image/jpeg,image/svg+xml,image/webp"
                      onChange={handleCustomLogoChange}
                      className="hidden"
                    />
                    <label
                      htmlFor="custom-logo-input"
                      className={`flex items-center gap-2.5 p-2 rounded-lg border text-left cursor-pointer transition-colors h-full ${
                        logoSource === 'custom'
                          ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-50 dark:bg-zinc-800 font-medium text-zinc-900 dark:text-white'
                          : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {customLogoUrl ? (
                        <img
                          src={customLogoUrl}
                          alt="Custom Logo"
                          className="h-7 w-7 object-contain rounded shrink-0 bg-white p-0.5 border border-zinc-200 dark:border-zinc-700"
                        />
                      ) : (
                        <div className="h-7 w-7 rounded bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center shrink-0 text-zinc-500 dark:text-zinc-400">
                          <Upload className="h-3.5 w-3.5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-semibold">
                          {customLogoUrl ? 'โลโก้ที่อัปโหลด' : 'อัปโหลดโลโก้เอง'}
                        </div>
                        <div className="text-[10px] text-zinc-400 dark:text-zinc-500">PNG ใส / SVG</div>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Logo Size Controls: Slider + Quick Preset Pills */}
                <div className="space-y-2 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-700 dark:text-zinc-300 font-medium flex items-center gap-1.5">
                      <Maximize2 className="h-3.5 w-3.5 text-zinc-500" />
                      <span>ขนาดโลโก้ (Logo Scale)</span>
                    </span>
                    <span className="font-mono text-zinc-900 dark:text-zinc-100 font-bold text-xs">
                      {Math.round(logoSize * 100)}%
                    </span>
                  </div>

                  {/* Range Slider (Expanded to 55% for "ชอบ ใหญ่ๆ") */}
                  <input
                    type="range"
                    min="0.15"
                    max="0.55"
                    step="0.01"
                    value={logoSize}
                    onChange={(e) => setLogoSize(parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-zinc-900 dark:accent-zinc-100"
                  />

                  {/* Quick Scale Pills */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    <span className="text-[11px] text-zinc-400 dark:text-zinc-500">ขนาดด่วน:</span>
                    {[
                      { label: 'กะทัดรัด (25%)', val: 0.25 },
                      { label: 'มาตรฐาน (35%)', val: 0.35 },
                      { label: 'ใหญ่ (42%)', val: 0.42 },
                      { label: 'ใหญ่พิเศษ (50%)', val: 0.50 }
                    ].map((pill) => {
                      const isActive = Math.abs(logoSize - pill.val) < 0.02
                      return (
                        <button
                          key={pill.val}
                          type="button"
                          onClick={() => setLogoSize(pill.val)}
                          className={`text-[11px] px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                            isActive
                              ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold shadow-2xs'
                              : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-700 hover:text-zinc-900 dark:hover:text-zinc-100'
                          }`}
                        >
                          {pill.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Logo Margin Slider */}
                <div className="pt-1">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-zinc-600 dark:text-zinc-400 font-medium">ระยะเว้นขอบรอบโลโก้ (Padding)</span>
                    <span className="font-mono text-zinc-500 dark:text-zinc-400 text-[11px]">{logoMargin} px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="16"
                    step="2"
                    value={logoMargin}
                    onChange={(e) => setLogoMargin(parseInt(e.target.value))}
                    className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-zinc-900 dark:accent-zinc-100"
                  />
                </div>

                {/* Scanning Guarantee Badge */}
                <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900/40 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    เมื่อใช้โลโก้ใหญ่ ระบบจะตั้ง <strong>Error Correction High (30%)</strong> พร้อมซ่อนจุดฉากหลังให้อัตโนมัติ เพื่อให้กล้องโทรศัพท์สแกนติด 100%
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Card 3: QR Styling & Colors */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-zinc-900 dark:text-white flex items-center gap-1.5 uppercase tracking-wider">
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-900 dark:bg-zinc-100" />
                3. หน้าตาและสีสัน (Style & Colors)
              </label>
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">ปรับรูปร่างและโทนสี</span>
            </div>

            {/* Shape Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1 font-medium">
                  รูปแบบจุด (Dots Style)
                </label>
                <select
                  value={dotType}
                  onChange={(e) => {
                    setDotType(e.target.value as DotType)
                    setActivePresetId('')
                  }}
                  className="w-full px-2.5 py-1.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white text-xs cursor-pointer focus:outline-hidden"
                >
                  <option value="rounded">โค้งมน (Rounded)</option>
                  <option value="dots">จุดกลม (Dots)</option>
                  <option value="extra-rounded">โค้งมาก (Extra Rounded)</option>
                  <option value="classy">คลาสซี่ (Classy)</option>
                  <option value="classy-rounded">คลาสซี่มน (Classy Rounded)</option>
                  <option value="square">สี่เหลี่ยม (Square)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1 font-medium">
                  กรอบมุมตา (Corner Square)
                </label>
                <select
                  value={cornerSquareType}
                  onChange={(e) => {
                    setCornerSquareType(e.target.value as CornerSquareType)
                    setActivePresetId('')
                  }}
                  className="w-full px-2.5 py-1.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white text-xs cursor-pointer focus:outline-hidden"
                >
                  <option value="extra-rounded">ขอบมน (Extra Rounded)</option>
                  <option value="square">สี่เหลี่ยม (Square)</option>
                  <option value="dot">วงกลม (Dot)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1 font-medium">
                  จุดในมุมตา (Corner Dot)
                </label>
                <select
                  value={cornerDotType}
                  onChange={(e) => {
                    setCornerDotType(e.target.value as CornerDotType)
                    setActivePresetId('')
                  }}
                  className="w-full px-2.5 py-1.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white text-xs cursor-pointer focus:outline-hidden"
                >
                  <option value="dot">จุดกลม (Dot)</option>
                  <option value="square">จุดเหลี่ยม (Square)</option>
                </select>
              </div>
            </div>

            {/* Colors Section */}
            <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider mb-2">
                เลือกคู่สี (Color Palette)
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                {/* Foreground Dot Color */}
                <div>
                  <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1">สีจุด QR</span>
                  <div className="flex items-center gap-2 p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/80">
                    <input
                      type="color"
                      value={dotColor}
                      onChange={(e) => {
                        setDotColor(e.target.value)
                        setCornerSquareColor(e.target.value)
                        setCornerDotColor(e.target.value)
                        setActivePresetId('')
                      }}
                      className="h-6 w-6 rounded border border-zinc-300 dark:border-zinc-600 cursor-pointer bg-transparent p-0"
                    />
                    <span className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300 uppercase truncate">
                      {dotColor}
                    </span>
                  </div>
                </div>

                {/* Corner Square Color */}
                <div>
                  <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1">สีกรอบมุมตา</span>
                  <div className="flex items-center gap-2 p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/80">
                    <input
                      type="color"
                      value={cornerSquareColor}
                      onChange={(e) => {
                        setCornerSquareColor(e.target.value)
                        setActivePresetId('')
                      }}
                      className="h-6 w-6 rounded border border-zinc-300 dark:border-zinc-600 cursor-pointer bg-transparent p-0"
                    />
                    <span className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300 uppercase truncate">
                      {cornerSquareColor}
                    </span>
                  </div>
                </div>

                {/* Corner Dot Color */}
                <div>
                  <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1">สีจุดกลางมุม</span>
                  <div className="flex items-center gap-2 p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/80">
                    <input
                      type="color"
                      value={cornerDotColor}
                      onChange={(e) => {
                        setCornerDotColor(e.target.value)
                        setActivePresetId('')
                      }}
                      className="h-6 w-6 rounded border border-zinc-300 dark:border-zinc-600 cursor-pointer bg-transparent p-0"
                    />
                    <span className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300 uppercase truncate">
                      {cornerDotColor}
                    </span>
                  </div>
                </div>

                {/* Background Color */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400">สีพื้นหลัง</span>
                    <button
                      type="button"
                      onClick={() => setIsTransparentBg(!isTransparentBg)}
                      className={`text-[10px] px-1.5 py-0.2 rounded transition-colors cursor-pointer ${
                        isTransparentBg
                          ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-medium'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 underline'
                      }`}
                    >
                      {isTransparentBg ? 'โปร่งใส' : 'มีพื้น'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/80">
                    {isTransparentBg ? (
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400 px-1 font-mono">โปร่งใส (Alpha)</span>
                    ) : (
                      <>
                        <input
                          type="color"
                          value={bgColor}
                          onChange={(e) => {
                            setBgColor(e.target.value)
                            setIsTransparentBg(false)
                            setActivePresetId('')
                          }}
                          className="h-6 w-6 rounded border border-zinc-300 dark:border-zinc-600 cursor-pointer bg-transparent p-0"
                        />
                        <span className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300 uppercase truncate">
                          {bgColor}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Margin Slider */}
            <div className="pt-2">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-zinc-600 dark:text-zinc-400 font-medium">ระยะขอบรอบ QR (Quiet Zone)</span>
                <span className="font-mono text-zinc-500 dark:text-zinc-400 text-[11px]">{qrMargin} px</span>
              </div>
              <input
                type="range"
                min="0"
                max="30"
                step="2"
                value={qrMargin}
                onChange={(e) => setQrMargin(parseInt(e.target.value))}
                className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-zinc-900 dark:accent-zinc-100"
              />
            </div>
          </div>
        </div>

        {/* Right Column: Live Interactive Preview & Export Action Panel (5 cols) */}
        <div className="lg:col-span-5 space-y-4 sticky top-20">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 shadow-xs flex flex-col items-center">
            <div className="w-full flex items-center justify-between pb-3 mb-3.5 border-b border-zinc-100 dark:border-zinc-800">
              <span className="text-xs font-semibold text-zinc-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                <Eye className="h-3.5 w-3.5" />
                ตัวอย่างแบบเรียลไทม์ (Live Preview)
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200/50 dark:border-zinc-700/50">
                ECC: {useLogo || logoSize >= 0.30 ? 'H (30%)' : errorCorrection}
              </span>
            </div>

            {/* QR Canvas Container with adaptive background */}
            <div
              style={{ backgroundColor: isTransparentBg ? undefined : bgColor }}
              className={`p-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-700/80 transition-all flex items-center justify-center relative overflow-hidden shadow-xs ${
                isTransparentBg
                  ? 'bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#3f3f46_1px,transparent_1px)] [background-size:12px_12px] bg-zinc-100 dark:bg-zinc-900'
                  : ''
              }`}
            >
              <div
                ref={containerRef}
                className="flex items-center justify-center select-none"
              />
            </div>

            {/* Scannable Data Preview Card */}
            <div className="w-full mt-3.5 p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/80 dark:border-zinc-700/60 text-left">
              <div className="flex items-center justify-between text-[11px] text-zinc-400 dark:text-zinc-500 mb-1">
                <span>ข้อมูลที่ถูกเข้ารหัสใน QR:</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(effectiveData)
                    setCopiedLink(true)
                    setTimeout(() => setCopiedLink(false), 2000)
                  }}
                  className="text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" />
                      <span className="text-emerald-600 font-medium">คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>คัดลอกลิงก์</span>
                    </>
                  )}
                </button>
              </div>
              <div className="font-mono text-xs text-zinc-800 dark:text-zinc-200 break-all select-all line-clamp-2">
                {effectiveData}
              </div>
            </div>

            {/* Export & Download Buttons */}
            <div className="w-full mt-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-0.5">
                <span className="text-[11px]">ความละเอียดดาวน์โหลด:</span>
                <div className="flex items-center gap-1 font-mono text-[11px]">
                  {[
                    { size: 512, label: '512' },
                    { size: 1024, label: '1024' },
                    { size: 2048, label: '2048' },
                    { size: 4096, label: '4096' }
                  ].map(({ size, label }) => {
                    const isSelected = downloadSize === size
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setDownloadSize(size)}
                        className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-bold shadow-2xs'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700 hover:text-zinc-900 dark:hover:text-zinc-100'
                        }`}
                      >
                        {label}px
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Primary Action: Download PNG */}
              <button
                type="button"
                onClick={() => handleDownload('png')}
                disabled={isExporting}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-900 text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                <span>ดาวน์โหลดรูปภาพ PNG ({downloadSize}x{downloadSize}px)</span>
              </button>

              {/* Secondary Actions: SVG, Copy, Print */}
              <div className="grid grid-cols-3 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => handleDownload('svg')}
                  disabled={isExporting}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-medium transition-colors cursor-pointer"
                  title="ดาวน์โหลดไฟล์ Vector SVG ขยายได้ไม่แตก"
                >
                  <FileCode className="h-3.5 w-3.5" />
                  <span>ไฟล์ SVG</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyToClipboard}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-medium transition-colors cursor-pointer"
                  title="คัดลอกรูปภาพลง Clipboard เพื่อนำไปวางใน Word / PowerPoint ทันที"
                >
                  {copiedImage ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>คัดลอกภาพ</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handlePrint}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-medium transition-colors cursor-pointer"
                  title="พิมพ์เอกสาร A4 หรือสั่งพิมพ์สติกเกอร์ QR"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>สั่งพิมพ์</span>
                </button>
              </div>
            </div>
          </div>

          {/* Tips Card */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-white">
              <Sparkles className="h-3.5 w-3.5 text-zinc-500" />
              <span>คำแนะนำการใช้งาน</span>
            </div>
            <ul className="text-[11px] text-zinc-600 dark:text-zinc-400 space-y-1 pl-4 list-disc leading-relaxed">
              <li>
                <strong>นำไปใส่รายงาน / สไลด์:</strong> กด <em>"คัดลอกภาพ"</em> แล้วกด <kbd className="px-1 py-0.5 bg-zinc-200 dark:bg-zinc-800 rounded font-mono text-[10px]">Ctrl+V</kbd> วางใน Word หรือ Canva ได้ทันที
              </li>
              <li>
                <strong>สำหรับงานพิมพ์ป้าย / โปสเตอร์:</strong> เลือกความละเอียด <strong>2048px</strong> หรือ <strong>4096px</strong> หรือไฟล์ <strong>SVG</strong> จะคมชัดสูงสุดไม่แตก
              </li>
              <li>
                <strong>ความคมชัดของโลโก้:</strong> หากใช้โลโก้ขนาดใหญ่ แนะนำให้เลือกขอบรอบโลโก้ 4-8px เพื่อให้ตัวอ่านแยกแยะรหัสได้ทันที
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}

export default QrGeneratorWorkspace
