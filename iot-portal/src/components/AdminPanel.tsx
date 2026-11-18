import React, { useState, useEffect } from 'react'
import {
  ShieldCheck,
  Lock,
  Unlock,
  Key,
  Users,
  Server,
  Eye,
  EyeOff,
  Copy,
  Check,
  Search,
  RefreshCw,
  Cpu,
  HardDrive,
  Activity,
  Play,
  Square,
  RotateCw,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Terminal,
  Database,
  Radio,
  FileDown,
  ExternalLink,
  MessageSquare,
  HelpCircle,
  Send,
  Sparkles,
  Layers,
  Zap,
  BarChart3,
  Gauge,
  X,
  ShieldAlert,
  Flame,
  Globe,
  SlidersHorizontal,
  Ban,
  RotateCcw
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { renderOSLogo, MySQLLogo, PostgreSQLLogo, MongoDBLogo } from '@/components/OSLogos'

export interface ProcessItem {
  user: string
  pid: number
  cpu: number
  mem: number
  vsz: string
  rss: string
  stat: string
  time: string
  command: string
  vmid?: number
  serverName?: string
  studentId?: string
}

export interface PoolServerItem {
  vmid: number
  studentId: string
  serverName: string
  containerId: string
  containerName: string
  os: string
  osKey?: string
  ip: string
  status: 'running' | 'stopped'
  vcpu: number
  ram: number
  disk: number
  customDomain?: string
  webPort?: number
  stats: {
    running: boolean
    cpuPercent: number
    memPercent: number
    memUsageMB: number
    memLimitMB: number
    diskUsageMB: number
    diskLimitGB: number
    diskPercent: number
    diskQuotaExceeded: boolean
    pids: number
  }
  processCount: number
  topProcess: ProcessItem | null
}

export interface PoolData {
  success: boolean
  timestamp: string
  nodeInfo: {
    nodeName: string
    model: string
    ncpu: number
    hostMemTotalMB: number
    dockerVersion: string
    os: string
    containersRunning: number
    containersTotal: number
  }
  poolSummary: {
    totalServers: number
    runningServers: number
    stoppedServers: number
    totalCpuPercent: number
    avgCpuPercent: number
    totalUsedRamMB: number
    totalAllocatedRamMB: number
    hostMemTotalMB: number
    ramPercentOfHost: number
    totalUsedDiskMB: number
    totalAllocatedDiskGB: number
    totalAllocatedVcpu: number
  }
  servers: PoolServerItem[]
  topProcesses: ProcessItem[]
}

export interface EnrichedStudent {
  studentId: string
  fullName: string
  projectTitle: string
  department: string
  password: string
  token: string
  influxBucket?: string
  influxToken?: string
  mqttUsername?: string
  mqttTopicPrefix?: string
  createdAt?: string
  servers?: Array<{
    vmid: number
    name: string
    ip: string
    os: string
    status: string
  }>
  requests?: Array<{
    id: string
    serverName: string
    status: string
  }>
}

export interface AdminPanelProps {
  adminPin: string
  onLock: () => void
  onApproveRequest: (req: any) => Promise<void>
  onRejectRequest: (id: string, reason?: string) => Promise<void>
  onTogglePower: (vmid: number) => Promise<void>
  onReboot: (vmid: number) => Promise<void>
  onDestroyServer: (vmid: number) => Promise<void>
  onOpenTerminal: (server: any) => void
  ctRequests: any[]
  ctServers: any[]
  onRefreshData?: () => Promise<void>
}

export interface SupportTicket {
  id: string
  studentId: string
  studentName?: string
  category: string
  subject: string
  description: string
  status: 'pending' | 'in_progress' | 'resolved'
  adminReply?: string
  createdAt: string
  updatedAt: string
}

export interface AiQuotaLimits {
  monthlyBudget: number
  fiveHourLimit: number
  rpmLimit: number
  maxTokensPerReq: number
  durationDays: number
}

export interface AdminAiStudentItem {
  studentId: string
  fullName: string
  projectTitle: string
  claimed: boolean
  keyAlias: string | null
  aiBlocked: boolean
  expiresAt: string | null
  hasCustomLimits: boolean
  customLimits: AiQuotaLimits | null
  effectiveLimits: AiQuotaLimits
  usedTokens: number
  remainingTokens: number
  remainingPercent: number
  tokensLast5h: number
  requestsLastMinute: number
  totalRequests: number
  lastUsedAt: string | null
}

export interface AdminAiOverview {
  globalConfig: AiQuotaLimits
  summary: {
    totalStudents: number
    activeKeys: number
    blockedKeys: number
    totalTokensUsed: number
    totalRequests: number
  }
  students: AdminAiStudentItem[]
}

export function AdminPanel({
  adminPin,
  onLock,
  onApproveRequest,
  onRejectRequest,
  onTogglePower,
  onReboot,
  onDestroyServer,
  onOpenTerminal,
  ctRequests,
  ctServers,
  onRefreshData
}: AdminPanelProps) {
  const [activeSubTab, setActiveSubTab] = useState<'pool' | 'servers' | 'passwords' | 'queue' | 'tickets' | 'ai' | 'databases'>('pool')
  const [dbOverview, setDbOverview] = useState<{
    engines: { mysql: boolean; postgres: boolean; mongodb: boolean }
    summary: { totalProvisioned: number; mysqlCount: number; postgresCount: number; mongodbCount: number }
    records: any[]
  } | null>(null)
  const [isDbOverviewLoading, setIsDbOverviewLoading] = useState(false)
  const [dbSearchQuery, setDbSearchQuery] = useState('')
  const [students, setStudents] = useState<EnrichedStudent[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [revealedPasswords, setRevealedPasswords] = useState<{ [id: string]: boolean }>({})
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [isApprovingId, setIsApprovingId] = useState<string | null>(null)

  // AI Quota Management State
  const [aiOverview, setAiOverview] = useState<AdminAiOverview | null>(null)
  const [isAiOverviewLoading, setIsAiOverviewLoading] = useState(false)
  const [aiConfigDraft, setAiConfigDraft] = useState<AiQuotaLimits>({
    monthlyBudget: 100000,
    fiveHourLimit: 25000,
    rpmLimit: 15,
    maxTokensPerReq: 1000,
    durationDays: 30
  })
  const [applyToExistingKeys, setApplyToExistingKeys] = useState(true)
  const [isSavingAiConfig, setIsSavingAiConfig] = useState(false)
  const [aiStudentSearch, setAiStudentSearch] = useState('')
  const [aiStudentFilter, setAiStudentFilter] = useState<'all' | 'claimed' | 'custom' | 'blocked'>('all')
  const [editingAiStudent, setEditingAiStudent] = useState<AdminAiStudentItem | null>(null)
  const [studentQuotaDraft, setStudentQuotaDraft] = useState<AiQuotaLimits & { aiBlocked: boolean }>({
    monthlyBudget: 100000,
    fiveHourLimit: 25000,
    rpmLimit: 15,
    maxTokensPerReq: 1000,
    durationDays: 30,
    aiBlocked: false
  })
  const [isSavingStudentQuota, setIsSavingStudentQuota] = useState(false)
  const [aiAdminError, setAiAdminError] = useState('')

  // Real-time Cluster / Pool Streaming State
  const [poolData, setPoolData] = useState<PoolData | null>(null)
  const [isPoolStreamConnected, setIsPoolStreamConnected] = useState(false)
  const [poolFilterQuery, setPoolFilterQuery] = useState('')

  // Single Server Process Inspector Modal State
  const [selectedProcessServer, setSelectedProcessServer] = useState<any | null>(null)
  const [serverProcessStreamData, setServerProcessStreamData] = useState<{
    stats?: any
    processes?: ProcessItem[]
  } | null>(null)
  const [isProcessStreamConnected, setIsProcessStreamConnected] = useState(false)
  const [processSearchQuery, setProcessSearchQuery] = useState('')
  const [isKillingPid, setIsKillingPid] = useState<number | null>(null)
  const [actionSuccessMsg, setActionSuccessMsg] = useState('')
  const [isSyncingInflux, setIsSyncingInflux] = useState(false)

  const handleSyncAllInflux = async () => {
    setIsSyncingInflux(true)
    try {
      const res = await fetch('/api/admin/influx/sync-all', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': adminPin
        }
      })
      const data = await res.json()
      if (res.ok) {
        setActionSuccessMsg(`ซิงค์บัญชี InfluxDB สำเร็จ ${data.successfulLogins}/${data.total} คน เข้าใช้งานได้ 100%`)
        setTimeout(() => setActionSuccessMsg(''), 5000)
        fetchStudents()
      } else {
        alert(data.error || 'ไม่สามารถซิงค์ InfluxDB ได้')
      }
    } catch (e: any) {
      alert('Error: ' + e.message)
    } finally {
      setIsSyncingInflux(false)
    }
  }

  // Connect to Pool SSE Stream
  useEffect(() => {
    let es: EventSource | null = null
    let reconnectTimer: any = null
    let isCancelled = false

    const connectPoolStream = () => {
      if (isCancelled) return
      try {
        es = new EventSource(`/api/admin/pool/stream?pin=${encodeURIComponent(adminPin)}`)
        es.onopen = () => {
          if (!isCancelled) setIsPoolStreamConnected(true)
        }
        es.onmessage = (event) => {
          if (isCancelled) return
          try {
            const data = JSON.parse(event.data)
            if (data && data.poolSummary) {
              setPoolData(data)
              setIsPoolStreamConnected(true)
            }
          } catch (e) {
            console.error('Pool SSE parse error:', e)
          }
        }
        es.onerror = () => {
          if (isCancelled) return
          setIsPoolStreamConnected(false)
          es?.close()
          reconnectTimer = setTimeout(connectPoolStream, 3000)
        }
      } catch (err) {
        setIsPoolStreamConnected(false)
      }
    }

    connectPoolStream()

    return () => {
      isCancelled = true
      if (es) es.close()
      if (reconnectTimer) clearTimeout(reconnectTimer)
    }
  }, [adminPin])

  // Connect to Single Server Stream when modal opens
  useEffect(() => {
    if (!selectedProcessServer) {
      setServerProcessStreamData(null)
      setIsProcessStreamConnected(false)
      return
    }

    let es: EventSource | null = null
    let isCancelled = false

    const connectServerStream = () => {
      if (isCancelled) return
      try {
        const vmid = selectedProcessServer.vmid
        es = new EventSource(`/api/admin/servers/${vmid}/stream?pin=${encodeURIComponent(adminPin)}`)
        es.onopen = () => {
          if (!isCancelled) setIsProcessStreamConnected(true)
        }
        es.onmessage = (event) => {
          if (isCancelled) return
          try {
            const data = JSON.parse(event.data)
            if (data && data.success) {
              setServerProcessStreamData({
                stats: data.stats,
                processes: data.processes || []
              })
              setIsProcessStreamConnected(true)
            }
          } catch (e) {
            console.error('Server SSE parse error:', e)
          }
        }
        es.onerror = () => {
          if (!isCancelled) setIsProcessStreamConnected(false)
        }
      } catch {
        setIsProcessStreamConnected(false)
      }
    }

    connectServerStream()

    return () => {
      isCancelled = true
      if (es) es.close()
    }
  }, [selectedProcessServer, adminPin])

  const handleKillProcess = async (vmid: number, pid: number, cmd: string) => {
    if (!confirm(`ยืนยันการบังคับปิดโปรเซส PID ${pid} (${cmd.slice(0, 40)})?`)) {
      return
    }
    setIsKillingPid(pid)
    try {
      const res = await fetch(`/api/admin/servers/${vmid}/processes/${pid}/kill`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': adminPin
        }
      })
      const data = await res.json()
      if (res.ok) {
        setActionSuccessMsg(`ยุติโปรเซส PID ${pid} สำเร็จแล้ว`)
        setTimeout(() => setActionSuccessMsg(''), 3000)
        if (serverProcessStreamData) {
          setServerProcessStreamData(prev => prev ? {
            ...prev,
            processes: (prev.processes || []).filter(p => p.pid !== pid)
          } : null)
        }
      } else {
        alert(data.error || 'ไม่สามารถยุติโปรเซสได้')
      }
    } catch (e: any) {
      alert('Error: ' + e.message)
    } finally {
      setIsKillingPid(null)
    }
  }

  // Support Tickets State
  const [tickets, setTickets] = useState<SupportTicket[]>([])
  const [ticketFilter, setTicketFilter] = useState<'all' | 'pending' | 'in_progress' | 'resolved'>('all')
  const [replyDrafts, setReplyDrafts] = useState<{ [id: string]: string }>({})
  const [updatingTicketId, setUpdatingTicketId] = useState<string | null>(null)

  // Fetch students & refresh central data from backend
  const fetchStudents = async () => {
    setIsLoading(true)
    try {
      const [res] = await Promise.all([
        fetch('/api/admin/students', {
          headers: { 'x-admin-pin': adminPin }
        }),
        onRefreshData?.()
      ])
      if (res.ok) {
        const data = await res.json()
        if (data.students) {
          setStudents(data.students)
        }
      }
    } catch (err) {
      console.warn('[AdminPanel] Could not fetch from /api/admin/students:', err)
    } finally {
      setIsLoading(false)
    }
  }

  const fetchTickets = async () => {
    try {
      const res = await fetch('/api/tickets')
      if (res.ok) {
        const data = await res.json()
        if (data.tickets) {
          setTickets(data.tickets)
        }
      }
    } catch (err) {
      console.warn('[AdminPanel] Could not fetch tickets:', err)
    }
  }

  const fetchAiOverview = async () => {
    setIsAiOverviewLoading(true)
    setAiAdminError('')
    try {
      const res = await fetch('/api/admin/ai/overview', {
        headers: { 'x-admin-pin': adminPin }
      })
      const data = await res.json()
      if (res.ok && data.success) {
        setAiOverview(data)
        if (data.globalConfig) {
          setAiConfigDraft(data.globalConfig)
        }
      } else {
        setAiAdminError(data.error || 'ไม่สามารถโหลดข้อมูลโควตา AI ได้')
      }
    } catch (err: any) {
      setAiAdminError(err.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ')
    } finally {
      setIsAiOverviewLoading(false)
    }
  }

  const fetchAdminDatabases = async () => {
    setIsDbOverviewLoading(true)
    try {
      const res = await fetch('/api/admin/databases/overview', {
        headers: { 'x-admin-pin': adminPin }
      })
      const data = await res.json()
      if (res.ok && data.success) {
        setDbOverview({
          engines: data.engines,
          summary: data.summary,
          records: data.records || []
        })
      }
    } catch (err) {
      console.error('Fetch admin databases error:', err)
    } finally {
      setIsDbOverviewLoading(false)
    }
  }

  useEffect(() => {
    fetchStudents()
    fetchTickets()
    fetchAiOverview()
    fetchAdminDatabases()
  }, [adminPin])

  useEffect(() => {
    if (activeSubTab === 'ai') {
      fetchAiOverview()
    } else if (activeSubTab === 'databases') {
      fetchAdminDatabases()
    }
  }, [activeSubTab])

  const showSuccessToast = (msg: string) => {
    setActionSuccessMsg(msg)
    setTimeout(() => setActionSuccessMsg(''), 4500)
  }

  const handleSaveGlobalAiConfig = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSavingAiConfig(true)
    setAiAdminError('')
    try {
      const res = await fetch('/api/admin/ai/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': adminPin
        },
        body: JSON.stringify({
          ...aiConfigDraft,
          applyToExistingKeys
        })
      })
      const data = await res.json()
      if (res.ok && data.success) {
        showSuccessToast(data.message || 'บันทึกค่าเริ่มต้นโควตา AI เรียบร้อย')
        await fetchAiOverview()
      } else {
        setAiAdminError(data.error || 'ไม่สามารถบันทึกค่าเริ่มต้นได้')
      }
    } catch (err: any) {
      setAiAdminError(err.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ')
    } finally {
      setIsSavingAiConfig(false)
    }
  }

  const openEditAiStudent = (st: AdminAiStudentItem) => {
    setAiAdminError('')
    setEditingAiStudent(st)
    setStudentQuotaDraft({
      monthlyBudget: st.effectiveLimits.monthlyBudget,
      fiveHourLimit: st.effectiveLimits.fiveHourLimit,
      rpmLimit: st.effectiveLimits.rpmLimit,
      maxTokensPerReq: st.effectiveLimits.maxTokensPerReq,
      durationDays: st.effectiveLimits.durationDays,
      aiBlocked: st.aiBlocked
    })
  }

  const handleSaveStudentAiQuota = async (useDefault = false) => {
    if (!editingAiStudent) return
    setIsSavingStudentQuota(true)
    setAiAdminError('')
    try {
      const res = await fetch(`/api/admin/ai/students/${encodeURIComponent(editingAiStudent.studentId)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': adminPin
        },
        body: JSON.stringify({
          useDefault,
          ...studentQuotaDraft
        })
      })
      const data = await res.json()
      if (res.ok && data.success) {
        showSuccessToast(data.message || 'บันทึกโควตา AI เรียบร้อย')
        setEditingAiStudent(null)
        await fetchAiOverview()
      } else {
        setAiAdminError(data.error || 'ไม่สามารถบันทึกโควตานักศึกษาได้')
      }
    } catch (err: any) {
      setAiAdminError(err.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ')
    } finally {
      setIsSavingStudentQuota(false)
    }
  }

  const handleResetStudentAiUsage = async (studentId: string) => {
    setIsSavingStudentQuota(true)
    setAiAdminError('')
    try {
      const res = await fetch(`/api/admin/ai/students/${encodeURIComponent(studentId)}/reset-usage`, {
        method: 'POST',
        headers: { 'x-admin-pin': adminPin }
      })
      const data = await res.json()
      if (res.ok && data.success) {
        showSuccessToast(data.message || 'รีเซ็ตยอดใช้โทเค็นเรียบร้อย')
        setEditingAiStudent(null)
        await fetchAiOverview()
      } else {
        setAiAdminError(data.error || 'ไม่สามารถรีเซ็ตยอดใช้ได้')
      }
    } catch (err: any) {
      setAiAdminError(err.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ')
    } finally {
      setIsSavingStudentQuota(false)
    }
  }

  const handleRegenerateStudentAiKey = async (studentId: string) => {
    setIsSavingStudentQuota(true)
    setAiAdminError('')
    try {
      const res = await fetch(`/api/admin/ai/students/${encodeURIComponent(studentId)}/regenerate-key`, {
        method: 'POST',
        headers: { 'x-admin-pin': adminPin }
      })
      const data = await res.json()
      if (res.ok && data.success) {
        showSuccessToast(data.message || 'ออกคีย์ใหม่เรียบร้อย')
        setEditingAiStudent(null)
        await fetchAiOverview()
      } else {
        setAiAdminError(data.error || 'ไม่สามารถออกคีย์ใหม่ได้')
      }
    } catch (err: any) {
      setAiAdminError(err.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ')
    } finally {
      setIsSavingStudentQuota(false)
    }
  }

  const handleUpdateTicket = async (id: string, newStatus: string) => {
    setUpdatingTicketId(id)
    try {
      const reply = replyDrafts[id] !== undefined ? replyDrafts[id] : (tickets.find(t => t.id === id)?.adminReply || '')
      const res = await fetch(`/api/tickets/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus, adminReply: reply })
      })
      if (res.ok) {
        const data = await res.json()
        if (data.ticket) {
          setTickets(prev => prev.map(t => t.id === id ? data.ticket : t))
        }
      }
    } catch (err) {
      console.error('Error updating ticket:', err)
    } finally {
      setUpdatingTicketId(null)
    }
  }

  // Copy to clipboard helper
  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 2000)
  }

  // Toggle reveal password for single student
  const toggleReveal = (id: string) => {
    setRevealedPasswords((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  // Toggle reveal all passwords
  const toggleRevealAll = () => {
    const allRevealed = students.every((s) => revealedPasswords[s.studentId])
    const nextState: { [id: string]: boolean } = {}
    students.forEach((s) => {
      nextState[s.studentId] = !allRevealed
    })
    setRevealedPasswords(nextState)
  }

  // Export CSV of student accounts
  const handleExportCsv = () => {
    const headers = ['รหัสนักศึกษา', 'ชื่อ-นามสกุล', 'ชื่อโครงงาน', 'สาขาวิชา', 'รหัสผ่าน (Password)', 'InfluxDB Bucket', 'Influx Token', 'MQTT Topic']
    const rows = students.map((s) => [
      s.studentId,
      `"${s.fullName}"`,
      `"${s.projectTitle}"`,
      `"${s.department}"`,
      `"${s.password}"`,
      s.influxBucket || '',
      s.influxToken || '',
      s.mqttTopicPrefix || ''
    ])
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `lbtech_students_accounts_${new Date().toISOString().substring(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Filter students
  const filteredStudents = students.filter((s) => {
    const q = searchQuery.toLowerCase().trim()
    return (
      s.studentId.toLowerCase().includes(q) ||
      s.fullName.toLowerCase().includes(q) ||
      s.projectTitle.toLowerCase().includes(q) ||
      s.department.toLowerCase().includes(q)
    )
  })

  const pendingRequests = ctRequests.filter((r) => r.status === 'pending')

  return (
    <div className="space-y-6">
      {/* ==================================================================== */}
      {/* 1. PAGE HEADER - Clean, Unboxed Header                               */}
      {/* ==================================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              แผงควบคุมอาจารย์
            </h1>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700">
              Admin
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            ภาพรวมทรัพยากรคลัสเตอร์และการจัดการระบบ
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchStudents}
            disabled={isLoading}
            className="h-8 text-xs border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
            รีเฟรช
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleSyncAllInflux}
            disabled={isSyncingInflux}
            className="h-8 text-xs border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            title="ซิงค์และตั้งค่ารหัสผ่านผู้ใช้ InfluxDB ทุกคนอัตโนมัติ"
          >
            <Database className={`h-3.5 w-3.5 mr-1.5 ${isSyncingInflux ? 'animate-spin' : ''}`} />
            {isSyncingInflux ? 'กำลังซิงค์...' : 'ซิงค์ InfluxDB'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onLock}
            className="h-8 text-xs border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-900/60 cursor-pointer"
          >
            <Lock className="h-3.5 w-3.5 mr-1.5" />
            ล็อกโหมด
          </Button>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* 2. OVERVIEW METRICS & CONSOLE LINKS                                  */}
      {/* ==================================================================== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>นักศึกษาในระบบ</span>
            <Users className="h-4 w-4 text-zinc-400" />
          </div>
          <div className="text-2xl font-semibold font-mono text-zinc-900 dark:text-zinc-100 mt-1.5">
            {students.length} <span className="text-xs font-normal text-zinc-500 font-sans">คน</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>คำขอรออนุมัติ</span>
            <Clock className="h-4 w-4 text-zinc-400" />
          </div>
          <div className={`text-2xl font-semibold font-mono mt-1.5 ${pendingRequests.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-900 dark:text-zinc-100'}`}>
            {pendingRequests.length} <span className="text-xs font-normal text-zinc-500 font-sans">คำขอ</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>เครื่องเซิร์ฟเวอร์</span>
            <Server className="h-4 w-4 text-zinc-400" />
          </div>
          <div className="text-2xl font-semibold font-mono text-zinc-900 dark:text-zinc-100 mt-1.5">
            {ctServers.length} <span className="text-xs font-normal text-zinc-500 font-sans">เครื่อง</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>โฮสต์ Proxmox</span>
            <Activity className="h-4 w-4 text-zinc-400" />
          </div>
          <div className="text-base font-semibold font-mono text-zinc-900 dark:text-zinc-100 mt-2 truncate">
            techniccom <span className="text-xs font-normal text-zinc-500">(DL20 Gen9)</span>
          </div>
        </div>
      </div>

      {/* QUICK ADMIN CONSOLES */}
      {(() => {
        const isFallback = typeof window !== 'undefined' && window.location.hostname.includes('pichyy.qzz.io')
        const baseDomain = isFallback ? 'pichyy.qzz.io' : 'techwork.in.th'
        const proxmoxUrl = isFallback ? 'https://100.125.250.85:8006' : 'https://techniccom-pve.techwork.in.th'

        return (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">คอนโซล:</span>
            <a
              href={`https://emqx.${baseDomain}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <span>EMQX Broker</span>
              <ExternalLink className="h-2.5 w-2.5 opacity-60" />
            </a>
            <span>•</span>
            <a
              href={`https://influx.${baseDomain}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <span>InfluxDB Admin</span>
              <ExternalLink className="h-2.5 w-2.5 opacity-60" />
            </a>
            <span>•</span>
            <a
              href={`https://ai-api.${baseDomain}/ui/`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <span>LiteLLM Admin</span>
              <ExternalLink className="h-2.5 w-2.5 opacity-60" />
            </a>
            <span>•</span>
            <a
              href={proxmoxUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <span>Proxmox VE</span>
              <ExternalLink className="h-2.5 w-2.5 opacity-60" />
            </a>
          </div>
        )
      })()}

      {/* ==================================================================== */}
      {/* 3. SUB-TABS NAVIGATION                                               */}
      {/* ==================================================================== */}
      <div className="flex items-center gap-1.5 border-b border-zinc-200 dark:border-zinc-800 pb-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveSubTab('pool')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors shrink-0 ${
            activeSubTab === 'pool'
              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-2xs font-semibold'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
          }`}
        >
          <Activity className="h-3.5 w-3.5" />
          <span>ภาพรวมคลัสเตอร์ & โปรเซส</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('passwords')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors shrink-0 ${
            activeSubTab === 'passwords'
              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-2xs font-semibold'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
          }`}
        >
          <Key className="h-3.5 w-3.5" />
          <span>บัญชีนักศึกษา</span>
          <span className="px-1.5 py-0.2 rounded text-[10px] bg-zinc-200/80 dark:bg-zinc-800 font-mono">
            {students.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('queue')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors shrink-0 ${
            activeSubTab === 'queue'
              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-2xs font-semibold'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          <span>คำขอเครื่อง</span>
          {pendingRequests.length > 0 && (
            <span className="px-1.5 py-0.2 rounded text-[10px] bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 font-mono">
              {pendingRequests.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('servers')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors shrink-0 ${
            activeSubTab === 'servers'
              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-2xs font-semibold'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
          }`}
        >
          <Server className="h-3.5 w-3.5" />
          <span>เครื่องเซิร์ฟเวอร์</span>
          <span className="px-1.5 py-0.2 rounded text-[10px] bg-zinc-200/80 dark:bg-zinc-800 font-mono">
            {ctServers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('ai')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors shrink-0 ${
            activeSubTab === 'ai'
              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-2xs font-semibold'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
          }`}
        >
          <Gauge className="h-3.5 w-3.5" />
          <span>โควตา AI</span>
          {aiOverview?.summary?.blockedKeys ? (
            <span className="px-1.5 py-0.2 rounded text-[10px] bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800 font-mono">
              {aiOverview.summary.blockedKeys}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('databases')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors shrink-0 ${
            activeSubTab === 'databases'
              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-2xs font-semibold'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
          }`}
        >
          <Database className="h-3.5 w-3.5" />
          <span>ฐานข้อมูล SQL/NoSQL</span>
          <span className="px-1.5 py-0.2 rounded text-[10px] bg-zinc-200/80 dark:bg-zinc-800 font-mono">
            {dbOverview?.summary?.totalProvisioned ?? 0}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('tickets')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors shrink-0 ${
            activeSubTab === 'tickets'
              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-2xs font-semibold'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" />
          <span>คำร้องช่วยเหลือ</span>
          {tickets.filter(t => t.status === 'pending').length > 0 && (
            <span className="px-1.5 py-0.2 rounded text-[10px] bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 font-mono">
              {tickets.filter(t => t.status === 'pending').length}
            </span>
          )}
        </button>
      </div>

      {/* ACTION SUCCESS NOTIFICATION */}
      {actionSuccessMsg && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-emerald-700 dark:text-emerald-400 text-xs flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            <span>{actionSuccessMsg}</span>
          </div>
          <button onClick={() => setActionSuccessMsg('')} className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 0: CLUSTER RESOURCE POOL & PROCESS STREAM                    */}
      {/* ==================================================================== */}
      {activeSubTab === 'pool' && (
        <div className="space-y-6">
          {/* POOL HEADER & LIVE SSE STREAM STATUS */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                การใช้ทรัพยากรคลัสเตอร์
              </h2>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700">
                <span className={`h-1.5 w-1.5 rounded-full ${isPoolStreamConnected ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
                {isPoolStreamConnected ? 'สตรีมสด (2s)' : 'กำลังเชื่อมต่อ'}
              </span>
            </div>

            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
              โฮสต์: {poolData?.nodeInfo?.model || 'HP DL20 Gen9'} • {poolData?.nodeInfo?.ncpu || 2} Cores • {poolData?.nodeInfo?.hostMemTotalMB || 8192} MB RAM
            </div>
          </div>

          {/* 4 POOL SUMMARY METRIC CARDS (Clean Neutral, Uniform styling) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            {/* CPU POOL */}
            <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400 text-xs">
                <span>CPU โหลดเฉลี่ย</span>
                <Cpu className="h-4 w-4 text-zinc-400" />
              </div>
              <div className="mt-2.5">
                <div className="text-2xl font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                  {poolData?.poolSummary?.avgCpuPercent ?? 0}%
                </div>
                <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-1.5 rounded-full mt-2.5 overflow-hidden">
                  <div
                    className="h-full bg-zinc-800 dark:bg-zinc-200 transition-all duration-500 rounded-full"
                    style={{ width: `${Math.min(100, poolData?.poolSummary?.avgCpuPercent || 0)}%` }}
                  />
                </div>
                <span className="text-[10px] text-zinc-400 font-mono mt-2 block">
                  จัดสรร: {poolData?.poolSummary?.totalAllocatedVcpu || 0} vCPUs จาก {poolData?.nodeInfo?.ncpu || 2} คอร์
                </span>
              </div>
            </div>

            {/* RAM POOL */}
            <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400 text-xs">
                <span>RAM ใช้งานจริง</span>
                <Activity className="h-4 w-4 text-zinc-400" />
              </div>
              <div className="mt-2.5">
                <div className="text-2xl font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                  {poolData?.poolSummary?.totalUsedRamMB ?? 0}{' '}
                  <span className="text-xs text-zinc-500 font-normal">MB</span>
                </div>
                <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-1.5 rounded-full mt-2.5 overflow-hidden">
                  <div
                    className="h-full bg-zinc-800 dark:bg-zinc-200 transition-all duration-500 rounded-full"
                    style={{ width: `${Math.min(100, poolData?.poolSummary?.ramPercentOfHost || 0)}%` }}
                  />
                </div>
                <span className="text-[10px] text-zinc-400 font-mono mt-2 block">
                  {poolData?.poolSummary?.ramPercentOfHost ?? 0}% ของโฮสต์ ({poolData?.poolSummary?.hostMemTotalMB || 8192} MB)
                </span>
              </div>
            </div>

            {/* DISK POOL */}
            <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400 text-xs">
                <span>พื้นที่ Workspace รวม</span>
                <HardDrive className="h-4 w-4 text-zinc-400" />
              </div>
              <div className="mt-2.5">
                <div className="text-2xl font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                  {(poolData?.poolSummary?.totalUsedDiskMB || 0) > 1024
                    ? `${((poolData?.poolSummary?.totalUsedDiskMB || 0) / 1024).toFixed(2)} GB`
                    : `${poolData?.poolSummary?.totalUsedDiskMB || 0} MB`}
                </div>
                <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-1.5 rounded-full mt-2.5 overflow-hidden">
                  <div
                    className="h-full bg-zinc-800 dark:bg-zinc-200 transition-all duration-500 rounded-full"
                    style={{
                      width: `${Math.min(
                        100,
                        (((poolData?.poolSummary?.totalUsedDiskMB || 0) /
                          ((poolData?.poolSummary?.totalAllocatedDiskGB || 10) * 1024)) *
                          100)
                      )}%`
                    }}
                  />
                </div>
                <span className="text-[10px] text-zinc-400 font-mono mt-2 block">
                  โควตารวม: {poolData?.poolSummary?.totalAllocatedDiskGB || 0} GB NVMe
                </span>
              </div>
            </div>

            {/* CONTAINERS ONLINE */}
            <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400 text-xs">
                <span>คอนเทนเนอร์</span>
                <Server className="h-4 w-4 text-zinc-400" />
              </div>
              <div className="mt-2.5">
                <div className="text-2xl font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                  {poolData?.poolSummary?.runningServers ?? ctServers.filter(s => s.status === 'running').length}
                  <span className="text-xs text-zinc-500 font-normal">
                    {' '}/ {poolData?.poolSummary?.totalServers ?? ctServers.length} เครื่อง
                  </span>
                </div>
                <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-1.5 rounded-full mt-2.5 overflow-hidden">
                  <div
                    className="h-full bg-zinc-800 dark:bg-zinc-200 transition-all duration-500 rounded-full"
                    style={{
                      width: `${
                        (poolData?.poolSummary?.totalServers || 1) > 0
                          ? Math.round(
                              ((poolData?.poolSummary?.runningServers || 0) /
                                (poolData?.poolSummary?.totalServers || 1)) *
                                100
                            )
                          : 0
                      }%`
                    }}
                  />
                </div>
                <span className="text-[10px] text-zinc-400 font-mono mt-2 block">
                  {poolData?.poolSummary?.stoppedServers || 0} เครื่องปิดพักอยู่
                </span>
              </div>
            </div>
          </div>

          {/* SECTION 1: LIVE CONTAINER STATS & PROCESS OVERVIEW */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  สถานะคอนเทนเนอร์นักศึกษา ({poolData?.servers?.length || ctServers.length} เครื่อง)
                </h3>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                <Input
                  type="text"
                  placeholder="ค้นหาเครื่อง หรือรหัสนักศึกษา..."
                  value={poolFilterQuery}
                  onChange={(e) => setPoolFilterQuery(e.target.value)}
                  className="pl-8 h-8 text-xs bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200"
                />
              </div>
            </div>

            {/* CONTAINER LIST */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {(poolData?.servers || ctServers)
                .filter((srv) => {
                  const q = poolFilterQuery.toLowerCase().trim()
                  if (!q) return true
                  return (
                    String(srv.vmid).includes(q) ||
                    (srv.serverName || srv.name || '').toLowerCase().includes(q) ||
                    (srv.studentId || '').toLowerCase().includes(q)
                  )
                })
                .map((server: any) => {
                  const stats = server.stats || {
                    running: server.status === 'running',
                    cpuPercent: 0,
                    memUsageMB: 0,
                    memLimitMB: server.ram || 1024,
                    memPercent: 0,
                    diskUsageMB: 0,
                    diskLimitGB: server.disk || 10,
                    diskPercent: 0,
                    pids: 0
                  }
                  const isRunning = server.status === 'running' || stats.running

                  return (
                    <div
                      key={server.vmid}
                      className="p-3.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors space-y-3 text-xs shadow-2xs"
                    >
                      {/* Top Header of Card */}
                      <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-zinc-800">
                        <div className="flex items-center gap-2">
                          {renderOSLogo(server.osKey || 'debian-12', 'h-4 w-4')}
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 text-xs">
                                CT {server.vmid}
                              </span>
                              <span className="text-zinc-500 font-medium truncate max-w-[150px]">
                                {server.serverName || server.name}
                              </span>
                            </div>
                            <span className="text-[10px] text-zinc-400 font-mono block">
                              ID: {server.studentId}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono ${
                              isRunning
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                                : 'bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isRunning ? 'bg-emerald-500' : 'bg-zinc-400'
                              }`}
                            />
                            {isRunning ? 'Running' : 'Stopped'}
                          </span>
                        </div>
                      </div>

                      {/* Resource Meters Row */}
                      <div className="grid grid-cols-3 gap-2">
                        {/* CPU */}
                        <div className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800/80">
                          <div className="flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
                            <span>CPU</span>
                            <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                              {stats.cpuPercent}%
                            </span>
                          </div>
                          <div className="w-full bg-zinc-200/80 dark:bg-zinc-800 h-1 rounded-full mt-1.5 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                stats.cpuPercent > 80
                                  ? 'bg-red-500'
                                  : stats.cpuPercent > 50
                                  ? 'bg-amber-500'
                                  : 'bg-zinc-700 dark:bg-zinc-300'
                              }`}
                              style={{ width: `${Math.min(100, stats.cpuPercent)}%` }}
                            />
                          </div>
                        </div>

                        {/* RAM */}
                        <div className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800/80">
                          <div className="flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
                            <span>RAM</span>
                            <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                              {stats.memUsageMB} MB
                            </span>
                          </div>
                          <div className="w-full bg-zinc-200/80 dark:bg-zinc-800 h-1 rounded-full mt-1.5 overflow-hidden">
                            <div
                              className="h-full bg-zinc-700 dark:bg-zinc-300 rounded-full transition-all duration-300"
                              style={{ width: `${Math.min(100, stats.memPercent)}%` }}
                            />
                          </div>
                        </div>

                        {/* DISK */}
                        <div className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800/80">
                          <div className="flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
                            <span>ดิสก์</span>
                            <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                              {stats.diskUsageMB} MB
                            </span>
                          </div>
                          <div className="w-full bg-zinc-200/80 dark:bg-zinc-800 h-1 rounded-full mt-1.5 overflow-hidden">
                            <div
                              className="h-full bg-zinc-700 dark:bg-zinc-300 rounded-full transition-all duration-300"
                              style={{ width: `${Math.min(100, stats.diskPercent)}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Top Process Preview & PIDs */}
                      <div className="flex items-center justify-between text-[11px] bg-zinc-50 dark:bg-zinc-950/40 p-2 rounded-lg border border-zinc-200/80 dark:border-zinc-800/60">
                        <div className="flex items-center gap-1.5 truncate max-w-[70%]">
                          <span className="text-zinc-400 text-[10px]">โปรเซสหลัก:</span>
                          <span className="font-mono text-[10px] text-zinc-700 dark:text-zinc-300 truncate">
                            {server.topProcess
                              ? `${server.topProcess.command.slice(0, 32)} (PID ${server.topProcess.pid})`
                              : isRunning
                              ? 'bash / sshd'
                              : 'เครื่องปิดอยู่'}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-zinc-400">
                          {stats.pids || 0} PIDs
                        </span>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center justify-between pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSelectedProcessServer(server)}
                          className="h-7 text-xs border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                        >
                          <Activity className="h-3 w-3 mr-1.5 text-zinc-500" />
                          ตรวจสอบโปรเซส (Live)
                        </Button>

                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onOpenTerminal(server)}
                            className="h-7 w-7 p-0 text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                            title="เปิด Terminal"
                          >
                            <Terminal className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onTogglePower(server.vmid)}
                            className="h-7 w-7 p-0 text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                            title={isRunning ? 'ปิดเครื่อง' : 'เปิดเครื่อง'}
                          >
                            {isRunning ? (
                              <Square className="h-3.5 w-3.5 text-amber-500" />
                            ) : (
                              <Play className="h-3.5 w-3.5 text-emerald-500" />
                            )}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onReboot(server.vmid)}
                            className="h-7 w-7 p-0 text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                            title="รีบูต"
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  )
                })}
            </div>
          </div>

          {/* SECTION 2: TOP RESOURCE-CONSUMING PROCESSES ACROSS POOL */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                โปรเซสที่มีการใช้งานทรัพยากรสูงสุดในคลัสเตอร์
              </h3>
              <span className="text-[11px] text-zinc-400 font-mono">
                {poolData?.topProcesses?.length || 0} โปรเซส
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xs">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500 uppercase tracking-wider bg-zinc-50 dark:bg-zinc-950/60 font-mono">
                    <th className="py-3 px-4">เครื่อง / นศ.</th>
                    <th className="py-3 px-4">PID</th>
                    <th className="py-3 px-4">USER</th>
                    <th className="py-3 px-4">%CPU</th>
                    <th className="py-3 px-4">%MEM</th>
                    <th className="py-3 px-4">เวลา</th>
                    <th className="py-3 px-4">คำสั่งที่รัน</th>
                    <th className="py-3 px-4 text-right">การจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 font-mono text-[11px]">
                  {!poolData?.topProcesses || poolData.topProcesses.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-zinc-400 font-sans">
                        ไม่มีโปรเซสที่กำลังทำงานในเครื่องนักเรียนขณะนี้
                      </td>
                    </tr>
                  ) : (
                    poolData.topProcesses.map((p, idx) => (
                      <tr key={idx} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors">
                        <td className="py-3 px-4">
                          <span className="font-semibold text-zinc-900 dark:text-white">CT {p.vmid}</span>
                          <span className="text-zinc-400 block text-[10px]">
                            {p.studentId}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-zinc-800 dark:text-zinc-200 font-semibold">{p.pid}</td>
                        <td className="py-3 px-4 text-zinc-500">{p.user}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                              p.cpu > 50
                                ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800'
                                : p.cpu > 20
                                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800'
                                : 'text-zinc-700 dark:text-zinc-300'
                            }`}
                          >
                            {p.cpu}%
                          </span>
                        </td>
                        <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400">{p.mem}%</td>
                        <td className="py-3 px-4 text-zinc-400 text-[10px]">{p.time}</td>
                        <td className="py-3 px-4 text-zinc-800 dark:text-zinc-200 max-w-md xl:max-w-2xl font-mono truncate" title={p.command}>
                          {p.command}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleKillProcess(p.vmid || 0, p.pid, p.command)}
                            disabled={isKillingPid === p.pid}
                            className="h-7 text-xs px-2.5 text-zinc-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            {isKillingPid === p.pid ? (
                              <RefreshCw className="h-3 w-3 animate-spin" />
                            ) : (
                              'ยุติ (Kill)'
                            )}
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 1: STUDENT PASSWORDS VIEWER TABLE                             */}
      {/* ==================================================================== */}
      {activeSubTab === 'passwords' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900/60 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <Input
                type="text"
                placeholder="ค้นหาตามรหัสนักศึกษา, ชื่อ-นามสกุล, หรือโครงงาน..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9 text-xs bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 rounded-lg text-zinc-800 dark:text-zinc-200"
              />
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={toggleRevealAll}
                className="h-9 text-xs border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                {students.every((s) => revealedPasswords[s.studentId]) ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5 mr-1.5" />
                    ซ่อนรหัสผ่านทั้งหมด
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5 mr-1.5" />
                    แสดงรหัสผ่านทั้งหมด
                  </>
                )}
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                className="h-9 text-xs border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5 mr-1.5" />
                ส่งออก CSV
              </Button>
            </div>
          </div>

          {/* TABLE */}
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden bg-white dark:bg-zinc-900 shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-50 dark:bg-zinc-800/80 text-zinc-500 dark:text-zinc-400 font-semibold border-b border-zinc-200 dark:border-zinc-800 text-[11px]">
                  <tr>
                    <th className="py-3.5 px-4">รหัสนักศึกษา</th>
                    <th className="py-3.5 px-4">ชื่อ - นามสกุล</th>
                    <th className="py-3.5 px-4">ชื่อโครงงาน</th>
                    <th className="py-3.5 px-4">รหัสผ่าน</th>
                    <th className="py-3.5 px-4">InfluxDB Bucket & Token</th>
                    <th className="py-3.5 px-4">เครื่อง CT</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-zinc-400 italic">
                        {isLoading ? 'กำลังโหลดข้อมูลจากฐานข้อมูล...' : 'ไม่พบข้อมูลนักศึกษาที่ค้นหา'}
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map((st) => {
                      const isRevealed = revealedPasswords[st.studentId]
                      return (
                        <tr key={st.studentId} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 transition-colors">
                          {/* Student ID */}
                          <td className="py-3.5 px-4 font-mono font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                            {st.studentId}
                          </td>

                          {/* Full Name */}
                          <td className="py-3.5 px-4 font-medium text-zinc-800 dark:text-zinc-200">
                            {st.fullName}
                            <span className="block text-[10px] text-zinc-400 font-normal">
                              {st.department || 'เทคโนโลยีคอมพิวเตอร์'}
                            </span>
                          </td>

                          {/* Project Title */}
                          <td className="py-3.5 px-4 text-zinc-700 dark:text-zinc-300 max-w-[320px] xl:max-w-[420px] truncate" title={st.projectTitle}>
                            {st.projectTitle}
                          </td>

                          {/* Password */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`font-mono text-xs px-2.5 py-1 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-semibold ${
                                  isRevealed ? 'text-zinc-900 dark:text-zinc-100' : 'text-zinc-400 tracking-widest'
                                }`}
                              >
                                {isRevealed ? st.password : '••••••••'}
                              </span>

                              <button
                                type="button"
                                onClick={() => toggleReveal(st.studentId)}
                                className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                                title={isRevealed ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                              >
                                {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleCopy(st.password, `pass_${st.studentId}`)}
                                className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                                title="คัดลอกรหัสผ่าน"
                              >
                                {copiedKey === `pass_${st.studentId}` ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </td>

                          {/* InfluxDB & MQTT */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1 text-[11px] text-zinc-700 dark:text-zinc-300 font-mono">
                                <Database className="h-3 w-3 text-zinc-400 shrink-0" />
                                <span className="truncate max-w-[140px]">{st.influxBucket || `telemetry-${st.studentId}`}</span>
                              </div>
                              <div className="flex items-center gap-1 text-[10px] text-zinc-400 font-mono">
                                <Radio className="h-2.5 w-2.5 text-zinc-400 shrink-0" />
                                <span>lbtech/{st.studentId}/#</span>
                              </div>
                            </div>
                          </td>

                          {/* CT Servers */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {st.servers && st.servers.length > 0 ? (
                              <div className="space-y-1">
                                {st.servers.map((srv) => (
                                  <span
                                    key={srv.vmid}
                                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
                                  >
                                    CT {srv.vmid} ({srv.ip})
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-zinc-400 text-[11px] italic">ยังไม่มีเครื่อง</span>
                            )}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 2: CT REQUESTS QUEUE                                         */}
      {/* ==================================================================== */}
      {activeSubTab === 'queue' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            <span>คำขอที่รอการตรวจสอบ ({pendingRequests.length} รายการ)</span>
          </div>

          {pendingRequests.length === 0 ? (
            <div className="p-8 text-center bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
              <div className="font-semibold text-zinc-800 dark:text-zinc-200 text-sm">ไม่มีคำขอค้างอยู่</div>
              <p className="text-xs text-zinc-400 mt-1">คำขอเครื่องเซิร์ฟเวอร์ทั้งหมดได้รับการพิจารณาครบถ้วนแล้ว</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {pendingRequests.map((req) => {
                const cleanServerName = req.serverName?.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '').replace(/[-_.]{2,}/g, '-') || `node-${String(req.studentId || 'app').replace(/[^a-zA-Z0-9]/g, '').slice(-4)}`
                const isApproving = isApprovingId === req.id

                return (
                  <div
                    key={req.id}
                    className="p-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xs space-y-3 text-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-2.5 border-b border-zinc-100 dark:border-zinc-800">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm">
                            {req.projectTitle || 'โครงงานพัฒนาเว็บไซต์/IoT'}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                            {cleanServerName}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                            {req.os}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                          ผู้ขอ: <span className="font-medium text-zinc-700 dark:text-zinc-300">{req.fullName}</span> ({req.studentId})
                        </div>
                      </div>
                      <span className="text-[11px] text-zinc-400 shrink-0">ยื่นเมื่อ {req.createdAt}</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-zinc-400 block">สเปกที่ขอ:</span>
                        <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200">
                          {req.vcpu} vCPU • {req.ram} MB RAM • {req.disk} GB NVMe
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-400 block">รหัสอ้างอิง:</span>
                        <span className="font-mono text-zinc-500 dark:text-zinc-400">
                          {req.id}
                        </span>
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300 leading-relaxed text-[11px] border border-zinc-100 dark:border-zinc-800">
                      <span className="font-medium text-zinc-500 dark:text-zinc-400 block mb-0.5">วัตถุประสงค์การใช้งาน:</span>
                      {req.purpose}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onRejectRequest(req.id)}
                        disabled={isApprovingId !== null}
                        className="h-8 text-xs text-zinc-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        ปฏิเสธ
                      </Button>
                      <Button
                        size="sm"
                        onClick={async () => {
                          setIsApprovingId(req.id)
                          try {
                            await onApproveRequest(req)
                          } finally {
                            setIsApprovingId(null)
                            fetchStudents()
                          }
                        }}
                        disabled={isApprovingId !== null}
                        className="h-8 text-xs bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-900 font-medium cursor-pointer disabled:opacity-50"
                      >
                        {isApproving ? (
                          <>
                            <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                            กำลังสร้างเครื่อง...
                          </>
                        ) : isApprovingId !== null ? (
                          <span>รอคิว...</span>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                            อนุมัติคำขอ
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 3: ACTIVE CT SERVERS ON PROXMOX                              */}
      {/* ==================================================================== */}
      {activeSubTab === 'servers' && (
        <div className="space-y-4">
          <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            เครื่องเซิร์ฟเวอร์ที่ทำงานอยู่ ({ctServers.length} เครื่อง)
          </div>

          {ctServers.length === 0 ? (
            <div className="p-8 text-center bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl">
              <Server className="h-8 w-8 text-zinc-400 mx-auto mb-2" />
              <div className="font-semibold text-zinc-800 dark:text-zinc-200 text-sm">ยังไม่มีเครื่องเซิร์ฟเวอร์ที่ถูกจัดสรร</div>
              <p className="text-xs text-zinc-400 mt-1">เมื่ออนุมัติคำขอในคิว เครื่องจะปรากฏในหน้านี้</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {ctServers.map((server) => (
                <div
                  key={server.vmid}
                  className="p-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl space-y-3 text-xs shadow-2xs"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-zinc-800">
                    <div className="flex items-center gap-2">
                      {renderOSLogo(server.osKey || 'debian-12', 'h-4 w-4')}
                      <div>
                        <span className="font-semibold text-zinc-900 dark:text-white font-mono">CT {server.vmid}</span>
                        <span className="ml-1.5 text-zinc-500 font-medium">({server.name})</span>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono ${
                        server.status === 'running'
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${server.status === 'running' ? 'bg-emerald-500' : 'bg-zinc-400'}`} />
                      {server.status === 'running' ? 'Running' : 'Stopped'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-zinc-400 block">IP Address (vmbr1):</span>
                      <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200">{server.ip}</span>
                    </div>
                    <div>
                      <span className="text-zinc-400 block">ผู้ถือครอง (Student ID):</span>
                      <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200">{server.studentId}</span>
                    </div>
                    <div>
                      <span className="text-zinc-400 block">ทรัพยากร:</span>
                      <span className="font-mono text-zinc-700 dark:text-zinc-300">
                        {server.vcpu} Core • {server.ram} MB • {server.disk} GB
                      </span>
                    </div>
                    <div>
                      <span className="text-zinc-400 block">Root Password:</span>
                      <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">{server.rootPassword || '07072569'}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedProcessServer(server)}
                        className="h-7 text-xs border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                      >
                        <Activity className="h-3 w-3 mr-1 text-zinc-500" />
                        โปรเซส & กราฟ
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onOpenTerminal(server)}
                        className="h-7 text-xs border-zinc-200 dark:border-zinc-700 cursor-pointer"
                      >
                        <Terminal className="h-3 w-3 mr-1" />
                        Terminal
                      </Button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onTogglePower(server.vmid)}
                        className="h-7 text-xs border-zinc-200 dark:border-zinc-700 cursor-pointer"
                      >
                        {server.status === 'running' ? (
                          <>
                            <Square className="h-3 w-3 mr-1 text-amber-500" />
                            Stop
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 mr-1 text-emerald-500" />
                            Start
                          </>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onReboot(server.vmid)}
                        className="h-7 w-7 p-0 border-zinc-200 dark:border-zinc-700 cursor-pointer"
                        title="รีบูต"
                      >
                        <RotateCw className="h-3 w-3" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onDestroyServer(server.vmid)}
                        className="h-7 w-7 p-0 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        title="ลบเครื่อง"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 4: SUPPORT TICKETS & STUDENT ASSISTANCE                       */}
      {/* ==================================================================== */}
      {activeSubTab === 'tickets' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900/60 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs text-zinc-500 font-medium mr-1">สถานะ:</span>
              {(['all', 'pending', 'in_progress', 'resolved'] as const).map(f => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTicketFilter(f)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    ticketFilter === f
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold'
                      : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700/60'
                  }`}
                >
                  {f === 'all' && `ทั้งหมด (${tickets.length})`}
                  {f === 'pending' && `รอตรวจสอบ (${tickets.filter(t => t.status === 'pending').length})`}
                  {f === 'in_progress' && `กำลังทำ (${tickets.filter(t => t.status === 'in_progress').length})`}
                  {f === 'resolved' && `เสร็จสิ้น (${tickets.filter(t => t.status === 'resolved').length})`}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={fetchTickets}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer self-start sm:self-auto"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>รีเฟรชคำร้อง</span>
            </button>
          </div>

          {tickets.filter(t => ticketFilter === 'all' || t.status === ticketFilter).length === 0 ? (
            <div className="text-center py-12 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl">
              <HelpCircle className="h-8 w-8 text-zinc-300 dark:text-zinc-700 mx-auto mb-2" />
              <p className="text-xs text-zinc-500">ไม่มีคำร้องหรือการแจ้งปัญหาในหมวดหมู่นี้</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {tickets
                .filter(t => ticketFilter === 'all' || t.status === ticketFilter)
                .map(t => (
                  <div
                    key={t.id}
                    className="border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-900 p-4 space-y-3 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                            t.status === 'pending'
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800'
                              : t.status === 'in_progress'
                              ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800'
                              : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                          }`}>
                            {t.status === 'pending' ? 'รอตรวจสอบ' : t.status === 'in_progress' ? 'กำลังดำเนินการ' : 'เสร็จสิ้น'}
                          </span>
                          <span className="text-[11px] font-mono text-zinc-400">{t.id}</span>
                          <span className="text-[11px] text-zinc-400">• {new Date(t.createdAt).toLocaleString('th-TH')}</span>
                        </div>
                        <h4 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 mt-1">
                          {t.subject}
                        </h4>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          นักศึกษา: <span className="font-mono font-medium text-zinc-700 dark:text-zinc-300">{t.studentId}</span>
                          {t.studentName && <span className="ml-1.5">({t.studentName})</span>}
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[10px] font-mono">{t.category}</span>
                        </div>
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 text-xs text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap leading-relaxed border border-zinc-100 dark:border-zinc-800">
                      {t.description}
                    </div>

                    {/* Admin Reply & Action */}
                    <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 space-y-2">
                      <div className="flex items-center gap-2">
                        <Input
                          placeholder="พิมพ์ข้อความตอบกลับหรือคำแนะนำให้นักศึกษา..."
                          value={replyDrafts[t.id] !== undefined ? replyDrafts[t.id] : (t.adminReply || '')}
                          onChange={(e) => setReplyDrafts(prev => ({ ...prev, [t.id]: e.target.value }))}
                          className="text-xs h-8 bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700"
                        />
                        <Button
                          size="sm"
                          disabled={updatingTicketId === t.id}
                          onClick={() => handleUpdateTicket(t.id, t.status)}
                          className="h-8 text-xs shrink-0 cursor-pointer"
                        >
                          บันทึกคำตอบ
                        </Button>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="text-[11px] text-zinc-400">เปลี่ยนสถานะ:</span>
                        <div className="flex items-center gap-1.5">
                          {t.status !== 'in_progress' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateTicket(t.id, 'in_progress')}
                              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 border border-zinc-200 dark:border-zinc-700 cursor-pointer"
                            >
                              ตั้งเป็นกำลังทำ
                            </button>
                          )}
                          {t.status !== 'resolved' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateTicket(t.id, 'resolved')}
                              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-900 cursor-pointer"
                            >
                              เสร็จสิ้น
                            </button>
                          )}
                          {t.status === 'resolved' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateTicket(t.id, 'pending')}
                              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 cursor-pointer"
                            >
                              เปิดใหม่
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 5: AI QUOTA & VIRTUAL KEY MANAGEMENT                         */}
      {/* ==================================================================== */}
      {activeSubTab === 'ai' && (
        <div className="space-y-6">
          {aiAdminError && (
            <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl text-red-700 dark:text-red-400 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{aiAdminError}</span>
              </div>
              <button type="button" onClick={() => setAiAdminError('')} className="cursor-pointer p-1">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Zone 1: AI Summary Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span>คีย์ที่ใช้งานอยู่</span>
                <Key className="h-4 w-4 text-zinc-400" />
              </div>
              <div className="text-2xl font-semibold font-mono text-zinc-900 dark:text-zinc-100 mt-1.5 tabular-nums">
                {aiOverview?.summary.activeKeys ?? 0}
                <span className="text-xs font-normal text-zinc-500 font-sans">
                  {' '}/ {aiOverview?.summary.totalStudents ?? students.length} คน
                </span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span>โทเค็นใช้รวม</span>
                <BarChart3 className="h-4 w-4 text-zinc-400" />
              </div>
              <div className="text-2xl font-semibold font-mono text-zinc-900 dark:text-zinc-100 mt-1.5 tabular-nums">
                {(aiOverview?.summary.totalTokensUsed ?? 0).toLocaleString()}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span>คำขอทั้งหมด</span>
                <Activity className="h-4 w-4 text-zinc-400" />
              </div>
              <div className="text-2xl font-semibold font-mono text-zinc-900 dark:text-zinc-100 mt-1.5 tabular-nums">
                {(aiOverview?.summary.totalRequests ?? 0).toLocaleString()}
                <span className="text-xs font-normal text-zinc-500 font-sans"> ครั้ง</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span>ค่าเริ่มต้นต่อคน</span>
                <Gauge className="h-4 w-4 text-zinc-400" />
              </div>
              <div className="text-base font-semibold font-mono text-zinc-900 dark:text-zinc-100 mt-2 truncate tabular-nums">
                {(aiOverview?.globalConfig.monthlyBudget ?? 100000).toLocaleString()} tok
                <span className="text-xs font-normal text-zinc-500"> · {aiOverview?.globalConfig.rpmLimit ?? 15} RPM</span>
              </div>
            </div>
          </div>

          {/* Zone 2: Global Default AI Quotas Form */}
          <form
            onSubmit={handleSaveGlobalAiConfig}
            className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  ตั้งค่าโควตาเริ่มต้นของระบบ
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  ใช้เป็นค่ามาตรฐานสำหรับนักศึกษาทุกคนที่ไม่ได้กำหนดโควตาเฉพาะรายบุคคล
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300 block">
                  รายเดือน (โทเค็น)
                </label>
                <Input
                  type="number"
                  min={1000}
                  step={5000}
                  value={aiConfigDraft.monthlyBudget}
                  onChange={(e) => setAiConfigDraft(prev => ({ ...prev, monthlyBudget: Number(e.target.value) }))}
                  className="h-9 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 rounded-lg"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300 block">
                  รอบ 5 ชม. (โทเค็น)
                </label>
                <Input
                  type="number"
                  min={500}
                  step={1000}
                  value={aiConfigDraft.fiveHourLimit}
                  onChange={(e) => setAiConfigDraft(prev => ({ ...prev, fiveHourLimit: Number(e.target.value) }))}
                  className="h-9 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 rounded-lg"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300 block">
                  ความเร็ว (ครั้ง/นาที)
                </label>
                <Input
                  type="number"
                  min={1}
                  max={120}
                  value={aiConfigDraft.rpmLimit}
                  onChange={(e) => setAiConfigDraft(prev => ({ ...prev, rpmLimit: Number(e.target.value) }))}
                  className="h-9 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 rounded-lg"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300 block">
                  คำตอบสูงสุด (โทเค็น)
                </label>
                <Input
                  type="number"
                  min={100}
                  max={8192}
                  step={100}
                  value={aiConfigDraft.maxTokensPerReq}
                  onChange={(e) => setAiConfigDraft(prev => ({ ...prev, maxTokensPerReq: Number(e.target.value) }))}
                  className="h-9 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 rounded-lg"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300 block">
                  อายุคีย์ (วัน)
                </label>
                <Input
                  type="number"
                  min={1}
                  max={365}
                  value={aiConfigDraft.durationDays}
                  onChange={(e) => setAiConfigDraft(prev => ({ ...prev, durationDays: Number(e.target.value) }))}
                  className="h-9 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={applyToExistingKeys}
                  onChange={(e) => setApplyToExistingKeys(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-zinc-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                />
                <span>ซิงค์ค่าใหม่ไปยัง Virtual Key ที่สร้างแล้วอัตโนมัติ</span>
              </label>

              <Button
                type="submit"
                size="sm"
                disabled={isSavingAiConfig}
                className="h-8 px-4 text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 cursor-pointer self-end sm:self-auto"
              >
                {isSavingAiConfig ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    <span>กำลังบันทึก...</span>
                  </>
                ) : (
                  <span>บันทึกค่าเริ่มต้น</span>
                )}
              </Button>
            </div>
          </form>

          {/* Zone 3: Student AI Quota Data Table */}
          <div className="space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                <Input
                  type="text"
                  placeholder="ค้นหารหัสนักศึกษา, ชื่อ หรือโครงงาน..."
                  value={aiStudentSearch}
                  onChange={(e) => setAiStudentSearch(e.target.value)}
                  className="pl-9 h-9 text-xs bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 rounded-lg"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-800/80">
                  {([
                    { id: 'all', label: 'ทั้งหมด' },
                    { id: 'claimed', label: 'มีคีย์แล้ว' },
                    { id: 'custom', label: 'กำหนดเอง' },
                    { id: 'blocked', label: 'ถูกระงับ' }
                  ] as const).map(f => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setAiStudentFilter(f.id)}
                      className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                        aiStudentFilter === f.id
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-medium shadow-2xs'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={fetchAiOverview}
                  disabled={isAiOverviewLoading}
                  className="h-8 text-xs border-zinc-200 dark:border-zinc-800 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isAiOverviewLoading ? 'animate-spin' : ''}`} />
                  <span>รีเฟรช</span>
                </Button>
              </div>
            </div>

            <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden bg-white dark:bg-zinc-900">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 dark:bg-zinc-800/70 text-zinc-500 dark:text-zinc-400 font-medium border-b border-zinc-200 dark:border-zinc-800 text-[11px]">
                    <tr>
                      <th className="py-3 px-4">นักศึกษา</th>
                      <th className="py-3 px-4">สถานะคีย์</th>
                      <th className="py-3 px-4">โควตารายเดือน</th>
                      <th className="py-3 px-4">รอบ 5 ชม.</th>
                      <th className="py-3 px-4">RPM / Max Out</th>
                      <th className="py-3 px-4 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {(() => {
                      const q = aiStudentSearch.toLowerCase().trim()
                      const rows = (aiOverview?.students || []).filter(st => {
                        if (aiStudentFilter === 'claimed' && !st.claimed) return false
                        if (aiStudentFilter === 'custom' && !st.hasCustomLimits) return false
                        if (aiStudentFilter === 'blocked' && !st.aiBlocked) return false
                        if (!q) return true
                        return (
                          st.studentId.toLowerCase().includes(q) ||
                          (st.fullName || '').toLowerCase().includes(q) ||
                          (st.projectTitle || '').toLowerCase().includes(q)
                        )
                      })

                      if (rows.length === 0) {
                        return (
                          <tr>
                            <td colSpan={6} className="py-10 text-center text-zinc-400">
                              {isAiOverviewLoading ? 'กำลังโหลดข้อมูล...' : 'ไม่พบนักศึกษาที่ตรงตามเงื่อนไข'}
                            </td>
                          </tr>
                        )
                      }

                      return rows.map((st) => {
                        const usedPct = st.effectiveLimits.monthlyBudget > 0
                          ? Math.min(100, Math.round((st.usedTokens / st.effectiveLimits.monthlyBudget) * 100))
                          : 0
                        return (
                          <tr key={st.studentId} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 transition-colors">
                            <td className="py-3 px-4">
                              <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                                {st.studentId}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-[220px]">
                                {st.fullName}
                              </div>
                            </td>

                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                {st.aiBlocked ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900">
                                    <Ban className="h-2.5 w-2.5" />
                                    ระงับสิทธิ์
                                  </span>
                                ) : st.claimed ? (
                                  <span className="text-[11px] text-zinc-700 dark:text-zinc-300 font-mono">
                                    {st.keyAlias}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-zinc-400">
                                    ยังไม่รับคีย์
                                  </span>
                                )}
                                {st.hasCustomLimits && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                                    กำหนดเอง
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-4 min-w-[180px]">
                              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                                <span className="text-zinc-900 dark:text-zinc-100 font-medium">
                                  {st.usedTokens.toLocaleString()}
                                </span>
                                <span className="text-zinc-400">
                                  / {st.effectiveLimits.monthlyBudget.toLocaleString()}
                                </span>
                              </div>
                              <div className="w-full h-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-full mt-1.5 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    usedPct >= 90
                                      ? 'bg-red-600'
                                      : usedPct >= 70
                                      ? 'bg-amber-600'
                                      : 'bg-emerald-600'
                                  }`}
                                  style={{ width: `${usedPct}%` }}
                                />
                              </div>
                            </td>

                            <td className="py-3 px-4 font-mono text-[11px] whitespace-nowrap tabular-nums">
                              <span className="text-zinc-800 dark:text-zinc-200">
                                {st.tokensLast5h.toLocaleString()}
                              </span>
                              <span className="text-zinc-400">
                                {' '}/ {st.effectiveLimits.fiveHourLimit.toLocaleString()}
                              </span>
                            </td>

                            <td className="py-3 px-4 font-mono text-[11px] text-zinc-600 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                              {st.effectiveLimits.rpmLimit} RPM · {st.effectiveLimits.maxTokensPerReq} tok
                            </td>

                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => openEditAiStudent(st)}
                                className="h-7 text-xs px-2.5 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                              >
                                <SlidersHorizontal className="h-3 w-3 mr-1" />
                                <span>ปรับโควตา</span>
                              </Button>
                            </td>
                          </tr>
                        )
                      })
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* EDIT INDIVIDUAL STUDENT AI QUOTA MODAL                               */}
      {/* ==================================================================== */}
      {editingAiStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl w-full max-w-xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95">
            {/* Header */}
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  ปรับโควตา AI · {editingAiStudent.studentId}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {editingAiStudent.fullName} · ใช้แล้ว {editingAiStudent.usedTokens.toLocaleString()} โทเค็น ({editingAiStudent.totalRequests} ครั้ง)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAiStudent(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-5 text-xs">
              {/* Quick Presets */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
                  เทมเพลตด่วน
                </span>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: 'มาตรฐาน 100K', m: 100000, h5: 25000, rpm: 15, maxOut: 1000 },
                    { label: 'โครงงานกลาง 300K', m: 300000, h5: 75000, rpm: 25, maxOut: 1500 },
                    { label: 'โครงงานหนัก 1M', m: 1000000, h5: 250000, rpm: 40, maxOut: 2500 }
                  ].map(p => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() =>
                        setStudentQuotaDraft(prev => ({
                          ...prev,
                          monthlyBudget: p.m,
                          fiveHourLimit: p.h5,
                          rpmLimit: p.rpm,
                          maxTokensPerReq: p.maxOut
                        }))
                      }
                      className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Paired Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="font-medium text-zinc-700 dark:text-zinc-300 block">
                    โควตารายเดือน (โทเค็น)
                  </label>
                  <Input
                    type="number"
                    min={1000}
                    step={5000}
                    value={studentQuotaDraft.monthlyBudget}
                    onChange={(e) => setStudentQuotaDraft(prev => ({ ...prev, monthlyBudget: Number(e.target.value) }))}
                    className="h-9 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 rounded-lg"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-medium text-zinc-700 dark:text-zinc-300 block">
                    โควตารอบ 5 ชั่วโมง (โทเค็น)
                  </label>
                  <Input
                    type="number"
                    min={500}
                    step={1000}
                    value={studentQuotaDraft.fiveHourLimit}
                    onChange={(e) => setStudentQuotaDraft(prev => ({ ...prev, fiveHourLimit: Number(e.target.value) }))}
                    className="h-9 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 rounded-lg"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-medium text-zinc-700 dark:text-zinc-300 block">
                    อัตราเรียกใช้ (ครั้ง/นาที)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={120}
                    value={studentQuotaDraft.rpmLimit}
                    onChange={(e) => setStudentQuotaDraft(prev => ({ ...prev, rpmLimit: Number(e.target.value) }))}
                    className="h-9 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 rounded-lg"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-medium text-zinc-700 dark:text-zinc-300 block">
                    คำตอบสูงสุด (โทเค็น/ครั้ง)
                  </label>
                  <Input
                    type="number"
                    min={100}
                    max={8192}
                    step={100}
                    value={studentQuotaDraft.maxTokensPerReq}
                    onChange={(e) => setStudentQuotaDraft(prev => ({ ...prev, maxTokensPerReq: Number(e.target.value) }))}
                    className="h-9 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 rounded-lg"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-medium text-zinc-700 dark:text-zinc-300 block">
                    อายุการใช้งานคีย์ (วัน)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    value={studentQuotaDraft.durationDays}
                    onChange={(e) => setStudentQuotaDraft(prev => ({ ...prev, durationDays: Number(e.target.value) }))}
                    className="h-9 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 rounded-lg"
                  />
                </div>

                <div className="flex items-end pb-1">
                  <label className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between cursor-pointer select-none">
                    <span className={studentQuotaDraft.aiBlocked ? 'text-red-600 dark:text-red-400 font-medium' : 'text-zinc-700 dark:text-zinc-300'}>
                      ระงับการใช้ AI ชั่วคราว
                    </span>
                    <input
                      type="checkbox"
                      checked={studentQuotaDraft.aiBlocked}
                      onChange={(e) => setStudentQuotaDraft(prev => ({ ...prev, aiBlocked: e.target.checked }))}
                      className="h-4 w-4 accent-red-600 cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* Key & Usage Maintenance */}
              <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isSavingStudentQuota}
                  onClick={() => handleResetStudentAiUsage(editingAiStudent.studentId)}
                  className="h-8 text-xs border-zinc-200 dark:border-zinc-700 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                  <span>รีเซ็ตยอดใช้เป็น 0</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isSavingStudentQuota}
                  onClick={() => handleRegenerateStudentAiKey(editingAiStudent.studentId)}
                  className="h-8 text-xs border-zinc-200 dark:border-zinc-700 cursor-pointer"
                >
                  <Key className="h-3.5 w-3.5 mr-1.5" />
                  <span>{editingAiStudent.claimed ? 'ออกคีย์ใหม่' : 'สร้างคีย์ให้เลย'}</span>
                </Button>

                {editingAiStudent.hasCustomLimits && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={isSavingStudentQuota}
                    onClick={() => handleSaveStudentAiQuota(true)}
                    className="h-8 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    คืนค่าเริ่มต้นระบบ
                  </Button>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 flex items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isSavingStudentQuota}
                onClick={() => setEditingAiStudent(null)}
                className="h-8 text-xs border-zinc-200 dark:border-zinc-700 cursor-pointer"
              >
                ยกเลิก
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isSavingStudentQuota}
                onClick={() => handleSaveStudentAiQuota(false)}
                className="h-8 px-4 text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 cursor-pointer"
              >
                {isSavingStudentQuota ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 6: STUDENT DATABASES (MYSQL / POSTGRESQL / MONGODB)          */}
      {/* ==================================================================== */}
      {activeSubTab === 'databases' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                ฐานข้อมูลนักศึกษา
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                ภาพรวมบริการ MySQL, PostgreSQL และ MongoDB รายกลุ่ม
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={fetchAdminDatabases}
              disabled={isDbOverviewLoading}
              className="h-8 text-xs border-zinc-200 dark:border-zinc-800 self-start sm:self-auto cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isDbOverviewLoading ? 'animate-spin' : ''}`} />
              <span>รีเฟรช</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { key: 'mysql', name: 'MySQL 8.4', port: 3306, ok: dbOverview?.engines?.mysql, count: dbOverview?.summary?.mysqlCount ?? 0, logo: <MySQLLogo className="h-5 w-5" /> },
              { key: 'postgres', name: 'PostgreSQL 16', port: 5432, ok: dbOverview?.engines?.postgres, count: dbOverview?.summary?.postgresCount ?? 0, logo: <PostgreSQLLogo className="h-5 w-5" /> },
              { key: 'mongodb', name: 'MongoDB 7', port: 27017, ok: dbOverview?.engines?.mongodb, count: dbOverview?.summary?.mongodbCount ?? 0, logo: <MongoDBLogo className="h-5 w-5" /> }
            ].map(item => (
              <div
                key={item.key}
                className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl p-4 flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  {item.logo}
                  <div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{item.name}</div>
                    <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">:{item.port}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-base font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                    {item.count} DB
                  </div>
                  {item.ok === false && (
                    <span className="text-[10px] text-red-600 dark:text-red-400">ออฟไลน์</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <div className="relative flex-1 max-w-xs">
                <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={dbSearchQuery}
                  onChange={e => setDbSearchQuery(e.target.value)}
                  placeholder="ค้นหารหัส ชื่อ หรือ DB..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 text-zinc-500 dark:text-zinc-400">
                    <th className="py-2.5 px-3 font-medium">นักศึกษา</th>
                    <th className="py-2.5 px-3 font-medium">ชนิด</th>
                    <th className="py-2.5 px-3 font-medium">Database</th>
                    <th className="py-2.5 px-3 font-medium">Username</th>
                    <th className="py-2.5 px-3 font-medium text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {(dbOverview?.records || [])
                    .filter(r => {
                      const q = dbSearchQuery.trim().toLowerCase()
                      if (!q) return true
                      return (
                        String(r.studentId).toLowerCase().includes(q) ||
                        String(r.studentName || '').toLowerCase().includes(q) ||
                        String(r.dbName).toLowerCase().includes(q) ||
                        String(r.engine).toLowerCase().includes(q)
                      )
                    })
                    .map(rec => (
                      <tr key={`${rec.studentId}:${rec.engine}`} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-medium text-zinc-900 dark:text-zinc-100">{rec.studentId}</div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{rec.studentName}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono uppercase">{rec.engine}</td>
                        <td className="py-2.5 px-3 font-mono">{rec.dbName}</td>
                        <td className="py-2.5 px-3 font-mono">{rec.username}</td>
                        <td className="py-2.5 px-3 text-right space-x-1 whitespace-nowrap">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleCopy(rec.externalUri, `dburi_${rec.studentId}_${rec.engine}`)}
                            className="h-7 px-2 text-[11px] border-zinc-200 dark:border-zinc-700 cursor-pointer"
                          >
                            {copiedKey === `dburi_${rec.studentId}_${rec.engine}` ? 'คัดลอกแล้ว' : 'คัดลอก URI'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              const res = await fetch(`/api/admin/databases/${encodeURIComponent(rec.studentId)}/${rec.engine}/reset-password`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json', 'x-admin-pin': adminPin },
                                body: JSON.stringify({})
                              })
                              if (res.ok) {
                                showSuccessToast(`รีเซ็ตรหัสผ่าน ${rec.dbName} แล้ว`)
                                fetchAdminDatabases()
                              }
                            }}
                            className="h-7 px-2 text-[11px] border-zinc-200 dark:border-zinc-700 cursor-pointer"
                          >
                            รีเซ็ตพาส
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              if (!confirm(`ยืนยันล้างข้อมูลใน ${rec.dbName} ของ ${rec.studentId}?`)) return
                              const res = await fetch(`/api/admin/databases/${encodeURIComponent(rec.studentId)}/${rec.engine}/wipe`, {
                                method: 'DELETE',
                                headers: { 'x-admin-pin': adminPin }
                              })
                              if (res.ok) {
                                showSuccessToast(`ล้างข้อมูล ${rec.dbName} แล้ว`)
                              }
                            }}
                            className="h-7 px-2 text-[11px] border-zinc-200 dark:border-zinc-700 text-red-600 dark:text-red-400 cursor-pointer"
                          >
                            ล้าง DB
                          </Button>
                        </td>
                      </tr>
                    ))}
                  {(!dbOverview?.records || dbOverview.records.length === 0) && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-zinc-400">
                        ยังไม่มีนักศึกษาสร้างฐานข้อมูล
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SINGLE CONTAINER PROCESS & RESOURCE INSPECTOR MODAL                  */}
      {/* ==================================================================== */}
      {selectedProcessServer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl w-full max-w-5xl xl:max-w-6xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/60 dark:bg-zinc-950/60">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-300">
                  <Activity className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-zinc-900 dark:text-white text-sm sm:text-base">
                      มอนิเตอร์โปรเซส: CT {selectedProcessServer.vmid} ({selectedProcessServer.serverName || selectedProcessServer.name})
                    </h3>
                    {isProcessStreamConnected ? (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        LIVE (2s)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
                        <RefreshCw className="h-3 w-3 animate-spin" />
                        เชื่อมต่อสตรีม...
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono">
                    นักศึกษา: {selectedProcessServer.studentId} • IP: {selectedProcessServer.ip}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onOpenTerminal(selectedProcessServer)}
                  className="h-8 text-xs border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 cursor-pointer"
                >
                  <Terminal className="h-3.5 w-3.5 mr-1" />
                  Terminal
                </Button>
                <button
                  type="button"
                  onClick={() => setSelectedProcessServer(null)}
                  className="h-8 w-8 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 hover:text-zinc-900 dark:hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Live Metrics Row */}
            {serverProcessStreamData?.stats && (
              <div className="grid grid-cols-4 gap-2.5 p-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-950/40 text-xs">
                <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <span className="text-zinc-400 text-[10px] block">CPU การใช้งาน</span>
                  <span className="text-lg font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                    {serverProcessStreamData.stats.cpuPercent}%
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <span className="text-zinc-400 text-[10px] block">RAM การใช้งาน</span>
                  <span className="text-lg font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                    {serverProcessStreamData.stats.memUsageMB} MB
                    <span className="text-xs text-zinc-400 font-normal ml-1">
                      ({serverProcessStreamData.stats.memPercent}%)
                    </span>
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <span className="text-zinc-400 text-[10px] block">พื้นที่ Workspace</span>
                  <span className="text-lg font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                    {serverProcessStreamData.stats.diskUsageMB} MB
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <span className="text-zinc-400 text-[10px] block">จำนวน PIDs</span>
                  <span className="text-lg font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                    {serverProcessStreamData.stats.pids || 0}
                  </span>
                </div>
              </div>
            )}

            {/* Search Filter & Table Header */}
            <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900">
              <div className="relative flex-1 max-w-sm">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                <Input
                  type="text"
                  placeholder="กรองโปรเซสตาม PID หรือชื่อคำสั่ง..."
                  value={processSearchQuery}
                  onChange={(e) => setProcessSearchQuery(e.target.value)}
                  className="pl-8 h-8 text-xs bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200"
                />
              </div>
              <span className="text-xs text-zinc-400 font-mono">
                {serverProcessStreamData?.processes?.length || 0} โปรเซส
              </span>
            </div>

            {/* Process Table Body */}
            <div className="flex-1 overflow-y-auto p-4">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[10px] text-zinc-400 uppercase tracking-wider font-mono">
                    <th className="py-2 px-2.5">PID</th>
                    <th className="py-2 px-2.5">USER</th>
                    <th className="py-2 px-2.5">%CPU</th>
                    <th className="py-2 px-2.5">%MEM</th>
                    <th className="py-2 px-2.5">STAT</th>
                    <th className="py-2 px-2.5">TIME</th>
                    <th className="py-2 px-2.5">COMMAND</th>
                    <th className="py-2 px-2.5 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/60 font-mono text-[11px]">
                  {!serverProcessStreamData?.processes || serverProcessStreamData.processes.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-zinc-400 font-sans">
                        {isProcessStreamConnected ? 'ไม่พบโปรเซสที่กำลังทำงาน' : 'กำลังดึงรายการโปรเซสจากคอนเทนเนอร์...'}
                      </td>
                    </tr>
                  ) : (
                    serverProcessStreamData.processes
                      .filter((p) => {
                        const q = processSearchQuery.toLowerCase().trim()
                        if (!q) return true
                        return (
                          String(p.pid).includes(q) ||
                          p.command.toLowerCase().includes(q) ||
                          p.user.toLowerCase().includes(q)
                        )
                      })
                      .map((p) => (
                        <tr key={p.pid} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors">
                          <td className="py-2.5 px-2.5 font-semibold text-zinc-900 dark:text-white">{p.pid}</td>
                          <td className="py-2.5 px-2.5 text-zinc-400">{p.user}</td>
                          <td className="py-2.5 px-2.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                p.cpu > 50
                                  ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800'
                                  : p.cpu > 20
                                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800'
                                  : 'text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              {p.cpu}%
                            </span>
                          </td>
                          <td className="py-2.5 px-2.5 text-zinc-600 dark:text-zinc-400">{p.mem}%</td>
                          <td className="py-2.5 px-2.5 text-zinc-400 text-[10px]">{p.stat}</td>
                          <td className="py-2.5 px-2.5 text-zinc-400 text-[10px]">{p.time}</td>
                          <td className="py-2.5 px-2.5 text-zinc-800 dark:text-zinc-200 max-w-md truncate" title={p.command}>
                            {p.command}
                          </td>
                          <td className="py-2.5 px-2.5 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleKillProcess(selectedProcessServer.vmid, p.pid, p.command)}
                              disabled={isKillingPid === p.pid}
                              className="h-6 text-[10px] px-2 text-zinc-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                            >
                              {isKillingPid === p.pid ? (
                                <RefreshCw className="h-3 w-3 animate-spin" />
                              ) : (
                                'ยุติ (Kill)'
                              )}
                            </Button>
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Modal Footer */}
            <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex items-center justify-between text-xs text-zinc-400">
              <span className="text-[11px]">
                คำสั่ง `kill -9` จะส่งสัญญาณ SIGKILL บังคับปิดโปรเซสทันทีเพื่อคืนทรัพยากร
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedProcessServer(null)}
                className="h-7 text-xs border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 cursor-pointer"
              >
                ปิดหน้าต่าง
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
