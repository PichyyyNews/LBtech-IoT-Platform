import React, { useState } from 'react'
import { ExternalLink, Copy, Check, Shield } from 'lucide-react'

interface CoolifyWorkspaceProps {
  session?: any
  baseDomain?: string
  resolvedTheme?: 'light' | 'dark'
  isAdminUnlocked?: boolean
}

export const CoolifyWorkspace: React.FC<CoolifyWorkspaceProps> = ({ isAdminUnlocked = false }) => {
  const [copied, setCopied] = useState(false)

  const handleCopyDomain = () => {
    navigator.clipboard.writeText('*.app.techwork.in.th')
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="max-w-2xl mx-auto py-8 px-4 space-y-8">
      {/* Header & Main Action */}
      <div className="space-y-3 text-center sm:text-left">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          ระบบคลาวด์ PaaS (Coolify)
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
          แพลตฟอร์มสำหรับ Deploy โปรเจกต์ Full-stack เว็บไซต์ และฐานข้อมูลผ่าน Git สำหรับนักศึกษา
        </p>
      </div>

      {/* Primary Action Button */}
      <div className="p-6 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-center sm:text-left">
            <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              เข้าใช้งาน Coolify
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              สมัครสมาชิกหรือเข้าสู่ระบบเพื่อสร้างโปรเจกต์ของคุณ
            </div>
          </div>

          <a
            href="https://coolify.techwork.in.th"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white transition-colors cursor-pointer shrink-0"
          >
            <span>เปิด Coolify Dashboard</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>

        {/* Quick App Subdomain Reference */}
        <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <span>โดเมนสำหรับใส่ตอน Deploy โปรเจกต์:</span>
          <div className="inline-flex items-center gap-1.5 font-mono text-zinc-900 dark:text-zinc-200 bg-zinc-50 dark:bg-zinc-800/60 px-2 py-1 rounded border border-zinc-200/80 dark:border-zinc-700">
            <span>https://&lt;ชื่อโครงงาน&gt;.app.techwork.in.th</span>
            <button
              type="button"
              onClick={handleCopyDomain}
              className="p-1 hover:text-zinc-900 dark:hover:text-white cursor-pointer transition-colors"
              title="คัดลอกรูปแบบโดเมน"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Admin Quick Link - Shown ONLY for unlocked Admin */}
      {isAdminUnlocked && (
        <div className="p-4 rounded-xl border border-zinc-200/70 dark:border-zinc-800/70 bg-zinc-50/50 dark:bg-zinc-900/40 flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-zinc-500" />
            <span>โหมดผู้ดูแลระบบ: แผงควบคุมเซิร์ฟเวอร์หลัก (Cloudflare Zero Trust)</span>
          </div>
          <a
            href="https://admin-coolify.techwork.in.th"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-zinc-900 dark:text-zinc-200 hover:underline cursor-pointer"
          >
            <span>Admin Console</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}
    </div>
  )
}
