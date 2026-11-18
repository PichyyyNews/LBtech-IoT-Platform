import React, { useState, useEffect, useCallback } from 'react'
import {
  Database,
  Key,
  Eye,
  EyeOff,
  Copy,
  Check,
  RefreshCw,
  Plus,
  Trash2,
  Table2,
  Terminal,
  Search,
  Edit3,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Info,
  Shuffle,
  Code2,
  X,
  Wrench,
  Network,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Filter,
  Download,
  Upload
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CodeViewer } from '@/components/CodeViewer'
import { MySQLLogo, PostgreSQLLogo, MongoDBLogo } from '@/components/OSLogos'
import {
  type DbEngine,
  type StudentSessionLike,
  type ProvisionedDbRecord,
  type ColumnDef,
  type TableSummary,
  type SchemaGraph,
  type FilterRule,
  type FilterOp,
  type MultiQueryResponse,
  type SavedQueryItem,
  type QueryHistoryItem,
  SQL_COLUMN_TYPES,
  formatCellValue,
  downloadTextFile,
  rowToSqlInsert
} from './dbms/types'
import { StructureDesigner } from './dbms/StructureDesigner'
import { SchemaErDiagram } from './dbms/SchemaErDiagram'
import { ImportExportModal } from './dbms/ImportExportModal'
import { SqlMonacoEditor } from './dbms/SqlMonacoEditor'

export type { DbEngine, ProvisionedDbRecord }

interface Props {
  engine: DbEngine
  session: StudentSessionLike | null
  baseDomain: string
  resolvedTheme: 'light' | 'dark'
  onRequireAuth?: () => void
}

const FILTER_OPS: { value: FilterOp; label: string }[] = [
  { value: 'eq', label: '=' },
  { value: 'neq', label: '!=' },
  { value: 'contains', label: 'มีคำว่า' },
  { value: 'gt', label: '>' },
  { value: 'gte', label: '>=' },
  { value: 'lt', label: '<' },
  { value: 'lte', label: '<=' },
  { value: 'is_null', label: 'IS NULL' },
  { value: 'not_null', label: 'NOT NULL' }
]

const ENGINE_META: Record<
  DbEngine,
  {
    title: string
    subtitle: string
    internalHost: string
    port: number
    isSql: boolean
    itemLabel: string
    defaultQuery: string
    presets: { label: string; query: string }[]
  }
> = {
  mysql: {
    title: 'ฐานข้อมูล MySQL',
    subtitle: 'ระบบฐานข้อมูลเชิงสัมพันธ์ MySQL 8.4 แยกบัญชีและสิทธิ์เฉพาะของคุณ',
    internalHost: 'iot-mysql',
    port: 3306,
    isSql: true,
    itemLabel: 'ตาราง',
    defaultQuery: 'SHOW TABLES;',
    presets: [
      { label: 'ดูตาราง', query: 'SHOW TABLES;' },
      {
        label: 'สร้างตารางตัวอย่าง',
        query:
          'CREATE TABLE IF NOT EXISTS sensors (\n  id INT AUTO_INCREMENT PRIMARY KEY,\n  device VARCHAR(64) NOT NULL,\n  temp DOUBLE,\n  created_at DATETIME DEFAULT CURRENT_TIMESTAMP\n);'
      },
      { label: 'ดึงข้อมูล', query: 'SELECT * FROM sensors ORDER BY id DESC LIMIT 20;' }
    ]
  },
  postgres: {
    title: 'ฐานข้อมูล PostgreSQL',
    subtitle: 'ระบบฐานข้อมูลเชิงสัมพันธ์ PostgreSQL 16 รองรับ SQL และ JSONB',
    internalHost: 'iot-postgres',
    port: 5432,
    isSql: true,
    itemLabel: 'ตาราง',
    defaultQuery: "SELECT tablename FROM pg_tables WHERE schemaname = 'public';",
    presets: [
      { label: 'ดูตาราง', query: "SELECT tablename FROM pg_tables WHERE schemaname = 'public';" },
      {
        label: 'สร้างตารางตัวอย่าง',
        query:
          'CREATE TABLE IF NOT EXISTS sensors (\n  id SERIAL PRIMARY KEY,\n  device VARCHAR(64) NOT NULL,\n  temp DOUBLE PRECISION,\n  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP\n);'
      },
      { label: 'ดึงข้อมูล', query: 'SELECT * FROM sensors ORDER BY id DESC LIMIT 20;' }
    ]
  },
  mongodb: {
    title: 'ฐานข้อมูล MongoDB',
    subtitle: 'ระบบฐานข้อมูล NoSQL แบบ Document (MongoDB 7) แยกสิทธิ์เฉพาะ DB ของคุณ',
    internalHost: 'iot-mongodb',
    port: 27017,
    isSql: false,
    itemLabel: 'Collection',
    defaultQuery: 'db.sensors.find({})',
    presets: [
      { label: 'find', query: 'db.sensors.find({})' },
      {
        label: 'insertOne',
        query: 'db.sensors.insertOne({ "device": "esp32-01", "temp": 28.5, "humidity": 65 })'
      },
      {
        label: 'updateOne',
        query: 'db.sensors.updateOne({ "device": "esp32-01" }, { "$set": { "temp": 29.1 } })'
      },
      {
        label: 'aggregate',
        query: 'db.sensors.aggregate([{ "$group": { "_id": "$device", "avgTemp": { "$avg": "$temp" } } }])'
      }
    ]
  }
}

function renderEngineLogo(engine: DbEngine, className = 'h-9 w-auto shrink-0') {
  if (engine === 'mysql') return <MySQLLogo wordmark className={className} />
  if (engine === 'postgres') return <PostgreSQLLogo className={className} />
  return <MongoDBLogo className={className} />
}

export function StudentDatabaseWorkspace({
  engine,
  session,
  baseDomain,
  resolvedTheme,
  onRequireAuth
}: Props) {
  const meta = ENGINE_META[engine]
  const [subTab, setSubTab] = useState<'dbms' | 'snippets'>('dbms')
  const [dbRecord, setDbRecord] = useState<ProvisionedDbRecord | null>(null)
  const [engineOnline, setEngineOnline] = useState<boolean>(true)
  const [loading, setLoading] = useState<boolean>(false)
  const [errorMsg, setErrorMsg] = useState<string>('')
  const [successMsg, setSuccessMsg] = useState<string>('')

  // Connection details & strip collapse
  const [connExpanded, setConnExpanded] = useState<boolean>(true)
  const [customPassword, setCustomPassword] = useState<string>('')
  const [showPassword, setShowPassword] = useState<boolean>(false)
  const [uriScope, setUriScope] = useState<'internal' | 'external'>('internal')
  const [copiedKey, setCopiedKey] = useState<string>('')
  const [resetModalOpen, setResetModalOpen] = useState<boolean>(false)
  const [resetPassValue, setResetPassValue] = useState<string>('')
  const [wipeModalOpen, setWipeModalOpen] = useState<boolean>(false)

  // Workbench state
  const [tables, setTables] = useState<TableSummary[]>([])
  const [tableFilter, setTableFilter] = useState<string>('')
  const [tablesLoading, setTablesLoading] = useState<boolean>(false)
  const [selectedTable, setSelectedTable] = useState<string>('')
  const [workbenchMode, setWorkbenchMode] = useState<'grid' | 'structure' | 'query' | 'er'>('grid')

  // Pro Data Grid state
  const [gridColumns, setGridColumns] = useState<ColumnDef[]>([])
  const [gridPrimaryKey, setGridPrimaryKey] = useState<string | null>(null)
  const [gridRows, setGridRows] = useState<Record<string, unknown>[]>([])
  const [gridTotal, setGridTotal] = useState<number>(0)
  const [gridPage, setGridPage] = useState<number>(1)
  const [gridLimit, setGridLimit] = useState<number>(25)
  const [gridSearch, setGridSearch] = useState<string>('')
  const [gridSortBy, setGridSortBy] = useState<string>('')
  const [gridSortDir, setGridSortDir] = useState<'ASC' | 'DESC'>('DESC')
  const [filterBarOpen, setFilterBarOpen] = useState<boolean>(false)
  const [filters, setFilters] = useState<FilterRule[]>([])
  const [selectedRowKeys, setSelectedRowKeys] = useState<Set<number>>(new Set())
  const [gridLoading, setGridLoading] = useState<boolean>(false)

  // Inline double-click editing state
  const [inlineCell, setInlineCell] = useState<{ rowIdx: number; colName: string } | null>(null)
  const [inlineValue, setInlineValue] = useState<string>('')
  const [inlineSaving, setInlineSaving] = useState<boolean>(false)

  // Schema ER Diagram & Saved/History state
  const [schemaGraph, setSchemaGraph] = useState<SchemaGraph | null>(null)
  const [schemaLoading, setSchemaLoading] = useState<boolean>(false)
  const [savedQueries, setSavedQueries] = useState<SavedQueryItem[]>([])
  const [queryHistory, setQueryHistory] = useState<QueryHistoryItem[]>([])

  // Query IDE state
  const [queryText, setQueryText] = useState<string>(meta.defaultQuery)
  const [queryRunning, setQueryRunning] = useState<boolean>(false)
  const [queryResult, setQueryResult] = useState<MultiQueryResponse | null>(null)

  // Modals
  const [createTableOpen, setCreateTableOpen] = useState<boolean>(false)
  const [newTableName, setNewTableName] = useState<string>('')
  const [newColumns, setNewColumns] = useState<
    { name: string; type: string; primaryKey: boolean; autoIncrement: boolean; nullable: boolean }[]
  >([
    { name: 'id', type: 'INT', primaryKey: true, autoIncrement: true, nullable: false },
    { name: 'name', type: 'VARCHAR', primaryKey: false, autoIncrement: false, nullable: false }
  ])
  const [rowModalMode, setRowModalMode] = useState<'insert' | 'edit' | null>(null)
  const [editingRowOriginal, setEditingRowOriginal] = useState<Record<string, unknown> | null>(null)
  const [rowFormValues, setRowFormValues] = useState<Record<string, string>>({})
  const [mongoDocText, setMongoDocText] = useState<string>('{\n  \n}')
  const [dropTableConfirm, setDropTableConfirm] = useState<boolean>(false)
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState<boolean>(false)
  const [importExportOpen, setImportExportOpen] = useState<boolean>(false)

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' }
    if (!session) return h
    if (session.studentId === 'ADMIN') {
      h['x-admin-pin'] = localStorage.getItem('lbtech_admin_pin') || session.token || ''
    } else {
      h['x-student-token'] = session.token || ''
    }
    return h
  }, [session])

  const apiFetch = useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      if (!session) throw new Error('ยังไม่ได้เข้าสู่ระบบ')
      const res = await fetch(`/api/databases/${encodeURIComponent(session.studentId)}/${engine}${path}`, {
        ...init,
        headers: {
          ...authHeaders(),
          ...(init.headers || {})
        }
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาดในการเชื่อมต่อ')
      return data as T
    },
    [authHeaders, engine, session]
  )

  const copyValue = (text: string, key: string) => {
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(''), 1800)
  }

  const randomPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
    let out = ''
    for (let i = 0; i < 16; i++) out += chars[Math.floor(Math.random() * chars.length)]
    return out
  }

  const fetchStatus = useCallback(async () => {
    if (!session || session.studentId === 'ADMIN') return
    setLoading(true)
    setErrorMsg('')
    try {
      const res = await fetch(`/api/databases/${encodeURIComponent(session.studentId)}`, {
        headers: authHeaders()
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'ไม่สามารถโหลดข้อมูลฐานข้อมูลได้')
      setEngineOnline(Boolean(data.engines?.[engine] ?? true))
      setDbRecord(data.databases?.[engine] || null)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการโหลดข้อมูล')
    } finally {
      setLoading(false)
    }
  }, [authHeaders, engine, session])

  const loadWorkspaceMeta = useCallback(async () => {
    if (!session || !dbRecord) return
    try {
      const data = await apiFetch<{ savedQueries: SavedQueryItem[]; queryHistory: QueryHistoryItem[] }>(
        '/workspace-meta'
      )
      setSavedQueries(data.savedQueries || [])
      setQueryHistory(data.queryHistory || [])
    } catch {
      // non-fatal
    }
  }, [apiFetch, dbRecord, session])

  const loadTables = useCallback(async () => {
    if (!session || !dbRecord) return
    setTablesLoading(true)
    try {
      const data = await apiFetch<{ tables: TableSummary[] }>('/tables')
      const list = data.tables || []
      setTables(list)
      if (list.length > 0 && (!selectedTable || !list.some(t => t.name === selectedTable))) {
        setSelectedTable(list[0].name)
      } else if (list.length === 0) {
        setSelectedTable('')
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'ดึงรายชื่อตารางไม่สำเร็จ')
    } finally {
      setTablesLoading(false)
    }
  }, [apiFetch, dbRecord, selectedTable, session])

  const loadSchemaGraph = useCallback(async () => {
    if (!session || !dbRecord) return
    setSchemaLoading(true)
    try {
      const data = await apiFetch<SchemaGraph>('/schema')
      setSchemaGraph({ tables: data.tables || [], relations: data.relations || [] })
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'โหลดแผนผัง ER ไม่สำเร็จ')
    } finally {
      setSchemaLoading(false)
    }
  }, [apiFetch, dbRecord, session])

  const loadRows = useCallback(
    async (tbl: string, page = 1) => {
      if (!session || !dbRecord || !tbl) return
      setGridLoading(true)
      setSelectedRowKeys(new Set())
      setBulkDeleteConfirm(false)
      setInlineCell(null)
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(gridLimit)
        })
        if (gridSearch.trim()) params.set('search', gridSearch.trim())
        if (gridSortBy) {
          params.set('sortBy', gridSortBy)
          params.set('sortDir', gridSortDir)
        }
        const activeFilters = filters.filter(
          f => f.op === 'is_null' || f.op === 'not_null' || f.value.trim() !== ''
        )
        if (activeFilters.length > 0) {
          params.set('filters', JSON.stringify(activeFilters))
        }
        const data = await apiFetch<{
          columns: ColumnDef[]
          primaryKey: string | null
          rows: Record<string, unknown>[]
          total: number
        }>(`/tables/${encodeURIComponent(tbl)}/rows?${params.toString()}`)
        setGridColumns(data.columns || [])
        setGridPrimaryKey(data.primaryKey || null)
        setGridRows(data.rows || [])
        setGridTotal(Number(data.total || 0))
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'โหลดแถวข้อมูลไม่สำเร็จ')
      } finally {
        setGridLoading(false)
      }
    },
    [apiFetch, dbRecord, filters, gridLimit, gridSearch, gridSortBy, gridSortDir, session]
  )

  useEffect(() => {
    setQueryText(ENGINE_META[engine].defaultQuery)
    setQueryResult(null)
    setSelectedTable('')
    setTables([])
    setFilters([])
    setGridSortBy('')
    fetchStatus()
  }, [engine, fetchStatus])

  useEffect(() => {
    if (dbRecord) {
      loadTables()
      loadWorkspaceMeta()
    }
  }, [dbRecord, loadTables, loadWorkspaceMeta])

  useEffect(() => {
    if (dbRecord && selectedTable && workbenchMode === 'grid') {
      loadRows(selectedTable, gridPage)
    }
  }, [dbRecord, selectedTable, workbenchMode, gridPage, loadRows])

  useEffect(() => {
    if (dbRecord && workbenchMode === 'er') {
      loadSchemaGraph()
    }
  }, [dbRecord, workbenchMode, loadSchemaGraph])

  // Provisioning & credentials handlers
  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!session) return
    setLoading(true)
    setErrorMsg('')
    setSuccessMsg('')
    try {
      const data = await apiFetch<{ database: ProvisionedDbRecord }>('/provision', {
        method: 'POST',
        body: JSON.stringify({ password: customPassword.trim() || undefined })
      })
      setDbRecord(data.database)
      setCustomPassword('')
      setSuccessMsg(`สร้าง${meta.title} และบัญชีผู้ใช้ส่วนตัวเรียบร้อยแล้ว`)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถสร้างฐานข้อมูลได้')
    } finally {
      setLoading(false)
    }
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setErrorMsg('')
    try {
      const data = await apiFetch<{ database: ProvisionedDbRecord }>('/reset-password', {
        method: 'POST',
        body: JSON.stringify({ password: resetPassValue.trim() })
      })
      setDbRecord(data.database)
      setResetModalOpen(false)
      setResetPassValue('')
      setSuccessMsg('อัปเดตรหัสผ่านใหม่แล้ว')
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'เปลี่ยนรหัสผ่านไม่สำเร็จ')
    } finally {
      setLoading(false)
    }
  }

  const handleWipeDb = async () => {
    setLoading(true)
    setErrorMsg('')
    try {
      await apiFetch('/wipe', { method: 'DELETE' })
      setWipeModalOpen(false)
      setSelectedTable('')
      setGridRows([])
      setQueryResult(null)
      setSuccessMsg('ล้างข้อมูลในฐานข้อมูลเรียบร้อยแล้ว')
      await loadTables()
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'ล้างฐานข้อมูลไม่สำเร็จ')
    } finally {
      setLoading(false)
    }
  }

  // Table creation & deletion
  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg('')
    try {
      await apiFetch('/tables', {
        method: 'POST',
        body: JSON.stringify({
          name: newTableName.trim(),
          columns: meta.isSql ? newColumns : []
        })
      })
      const createdName = newTableName.trim()
      setCreateTableOpen(false)
      setNewTableName('')
      setSelectedTable(createdName)
      setWorkbenchMode('grid')
      setSuccessMsg(`สร้าง${meta.itemLabel} "${createdName}" สำเร็จ`)
      await loadTables()
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'สร้างตารางไม่สำเร็จ')
    }
  }

  const handleDropTable = async () => {
    if (!selectedTable) return
    setErrorMsg('')
    try {
      await apiFetch(`/tables/${encodeURIComponent(selectedTable)}`, { method: 'DELETE' })
      setDropTableConfirm(false)
      setSelectedTable('')
      setGridRows([])
      setSuccessMsg(`ลบ ${selectedTable} แล้ว`)
      await loadTables()
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'ลบตารางไม่สำเร็จ')
    }
  }

  // Grid row CRUD
  const visibleColumns = gridColumns.filter(c => c.name !== '__ctid')

  const openInsertModal = () => {
    setRowModalMode('insert')
    setEditingRowOriginal(null)
    if (engine === 'mongodb') {
      setMongoDocText('{\n  "device": "esp32-01",\n  "value": 25.4\n}')
    } else {
      const init: Record<string, string> = {}
      for (const col of visibleColumns) {
        if (!col.autoIncrement) init[col.name] = ''
      }
      setRowFormValues(init)
    }
  }

  const openEditModal = (row: Record<string, unknown>) => {
    setRowModalMode('edit')
    setEditingRowOriginal(row)
    if (engine === 'mongodb') {
      const copy = { ...row }
      delete copy._id
      setMongoDocText(JSON.stringify(copy, null, 2))
    } else {
      const init: Record<string, string> = {}
      for (const col of visibleColumns) {
        const val = row[col.name]
        init[col.name] = val === null || val === undefined ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val)
      }
      setRowFormValues(init)
    }
  }

  const handleSaveRow = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedTable) return
    setErrorMsg('')
    try {
      if (rowModalMode === 'insert') {
        const rowPayload = engine === 'mongodb' ? JSON.parse(mongoDocText) : rowFormValues
        await apiFetch(`/tables/${encodeURIComponent(selectedTable)}/rows`, {
          method: 'POST',
          body: JSON.stringify({ row: rowPayload })
        })
        setRowModalMode(null)
        setSuccessMsg('เพิ่มข้อมูลเรียบร้อยแล้ว')
        await loadRows(selectedTable, 1)
        await loadTables()
      } else if (rowModalMode === 'edit' && editingRowOriginal) {
        const updates = engine === 'mongodb' ? JSON.parse(mongoDocText) : { ...rowFormValues }
        if (engine !== 'mongodb' && gridPrimaryKey) delete updates[gridPrimaryKey]
        await apiFetch(`/tables/${encodeURIComponent(selectedTable)}/rows`, {
          method: 'PUT',
          body: JSON.stringify({
            keyColumn: gridPrimaryKey,
            keyValue: gridPrimaryKey ? editingRowOriginal[gridPrimaryKey] : undefined,
            ctid: editingRowOriginal.__ctid,
            updates
          })
        })
        setRowModalMode(null)
        setSuccessMsg('บันทึกการแก้ไขแล้ว')
        await loadRows(selectedTable, gridPage)
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ')
    }
  }

  const handleDeleteRow = async (row: Record<string, unknown>) => {
    if (!selectedTable) return
    setErrorMsg('')
    try {
      await apiFetch(`/tables/${encodeURIComponent(selectedTable)}/rows`, {
        method: 'DELETE',
        body: JSON.stringify({
          keyColumn: gridPrimaryKey,
          keyValue: gridPrimaryKey ? row[gridPrimaryKey] : undefined,
          ctid: row.__ctid
        })
      })
      await loadRows(selectedTable, gridPage)
      await loadTables()
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'ลบข้อมูลไม่สำเร็จ')
    }
  }

  const handleBulkDelete = async () => {
    if (!selectedTable || selectedRowKeys.size === 0) return
    setErrorMsg('')
    try {
      const items = Array.from(selectedRowKeys).map(idx => {
        const row = gridRows[idx]
        return {
          keyColumn: gridPrimaryKey,
          keyValue: gridPrimaryKey && row ? row[gridPrimaryKey] : undefined,
          ctid: row?.__ctid
        }
      })
      const res = await apiFetch<{ deletedCount: number }>(
        `/tables/${encodeURIComponent(selectedTable)}/bulk-delete`,
        {
          method: 'POST',
          body: JSON.stringify({ items })
        }
      )
      setBulkDeleteConfirm(false)
      setSuccessMsg(`ลบรายการที่เลือกสำเร็จ ${res.deletedCount} แถว`)
      await loadRows(selectedTable, gridPage)
      await loadTables()
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'ลบหลายแถวไม่สำเร็จ')
    }
  }

  // Inline double-click edit save
  const startInlineEdit = (rowIdx: number, col: ColumnDef, rawVal: unknown) => {
    if (col.primaryKey || col.autoIncrement) return
    if (rawVal !== null && typeof rawVal === 'object') {
      openEditModal(gridRows[rowIdx])
      return
    }
    setInlineCell({ rowIdx, colName: col.name })
    setInlineValue(rawVal === null || rawVal === undefined ? '' : String(rawVal))
  }

  const commitInlineEdit = async () => {
    if (!inlineCell || !selectedTable || inlineSaving) return
    const row = gridRows[inlineCell.rowIdx]
    if (!row) {
      setInlineCell(null)
      return
    }
    const prevRaw = row[inlineCell.colName]
    const prevStr = prevRaw === null || prevRaw === undefined ? '' : String(prevRaw)
    if (inlineValue === prevStr) {
      setInlineCell(null)
      return
    }

    setInlineSaving(true)
    try {
      await apiFetch(`/tables/${encodeURIComponent(selectedTable)}/rows`, {
        method: 'PUT',
        body: JSON.stringify({
          keyColumn: gridPrimaryKey,
          keyValue: gridPrimaryKey ? row[gridPrimaryKey] : undefined,
          ctid: row.__ctid,
          updates: { [inlineCell.colName]: inlineValue }
        })
      })
      setInlineCell(null)
      await loadRows(selectedTable, gridPage)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'แก้ไขอัตโนมัติไม่สำเร็จ')
    } finally {
      setInlineSaving(false)
    }
  }

  const toggleSort = (colName: string) => {
    if (gridSortBy === colName) {
      if (gridSortDir === 'ASC') setGridSortDir('DESC')
      else {
        setGridSortBy('')
        setGridSortDir('DESC')
      }
    } else {
      setGridSortBy(colName)
      setGridSortDir('ASC')
    }
    setGridPage(1)
  }

  const handleQuickExportCsv = async () => {
    if (!selectedTable) return
    try {
      const data = await apiFetch<{ filename: string; content: string; mimeType: string }>(
        `/export?scope=table&tableName=${encodeURIComponent(selectedTable)}&format=csv`
      )
      downloadTextFile(data.filename, data.content, data.mimeType)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Export CSV ไม่สำเร็จ')
    }
  }

  // Multi-statement Query IDE handler
  const handleRunQuery = async (sqlToRun: string, explain = false) => {
    if (!session || !dbRecord || !sqlToRun.trim()) return
    setQueryRunning(true)
    setErrorMsg('')
    try {
      const res = await fetch(
        `/api/databases/${encodeURIComponent(session.studentId)}/${engine}/query`,
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ query: sqlToRun, explain })
        }
      )
      const data: MultiQueryResponse = await res.json()
      if (data.queryHistory) setQueryHistory(data.queryHistory)
      setQueryResult(data)
      if (!res.ok && !data.results) {
        throw new Error(data.error || 'รันคำสั่งไม่สำเร็จ')
      }
      await loadTables()
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'คำสั่งผิดพลาด')
    } finally {
      setQueryRunning(false)
    }
  }

  const handleSaveQueryItem = async (name: string, query: string) => {
    const data = await apiFetch<{ savedQueries: SavedQueryItem[] }>('/saved-queries', {
      method: 'POST',
      body: JSON.stringify({ name, query })
    })
    setSavedQueries(data.savedQueries || [])
    setSuccessMsg(`บันทึกคำสั่ง "${name}" แล้ว`)
  }

  const handleDeleteSavedQuery = async (queryId: string) => {
    const data = await apiFetch<{ savedQueries: SavedQueryItem[] }>(
      `/saved-queries/${encodeURIComponent(queryId)}`,
      { method: 'DELETE' }
    )
    setSavedQueries(data.savedQueries || [])
  }

  const handleClearHistory = async () => {
    const data = await apiFetch<{ queryHistory: QueryHistoryItem[] }>('/history', { method: 'DELETE' })
    setQueryHistory(data.queryHistory || [])
  }

  const slugPreview = (session?.studentId || 'student')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20) || 'student'

  const totalPages = Math.max(1, Math.ceil(gridTotal / gridLimit))
  const filteredTables = tables.filter(t =>
    !tableFilter.trim() || t.name.toLowerCase().includes(tableFilter.trim().toLowerCase())
  )

  // Connection Snippets
  const snippetHost = uriScope === 'internal' ? meta.internalHost : `db.${baseDomain}`
  const snippetDb = dbRecord?.dbName || `db_${slugPreview}`
  const snippetUser = dbRecord?.username || `u_${slugPreview}`
  const snippetPass = dbRecord?.password || 'YOUR_PASSWORD'
  const snippetUri = (uriScope === 'internal' ? dbRecord?.internalUri : dbRecord?.externalUri) || ''

  const snippets = engine === 'mysql'
    ? [
        {
          title: 'Python (mysql-connector-python)',
          lang: 'python',
          code: `import mysql.connector

conn = mysql.connector.connect(
    host="${snippetHost}",
    port=3306,
    user="${snippetUser}",
    password="${snippetPass}",
    database="${snippetDb}"
)
cur = conn.cursor(dictionary=True)
cur.execute("SHOW TABLES")
print(cur.fetchall())`
        },
        {
          title: 'Node.js (mysql2)',
          lang: 'javascript',
          code: `import mysql from 'mysql2/promise'

const pool = mysql.createPool({
  host: '${snippetHost}',
  port: 3306,
  user: '${snippetUser}',
  password: '${snippetPass}',
  database: '${snippetDb}'
})

const [rows] = await pool.query('SHOW TABLES')
console.log(rows)`
        }
      ]
    : engine === 'postgres'
    ? [
        {
          title: 'Python (psycopg2)',
          lang: 'python',
          code: `import psycopg2

conn = psycopg2.connect(
    host="${snippetHost}",
    port=5432,
    user="${snippetUser}",
    password="${snippetPass}",
    dbname="${snippetDb}"
)
cur = conn.cursor()
cur.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
print(cur.fetchall())`
        },
        {
          title: 'Node.js (pg)',
          lang: 'javascript',
          code: `import pg from 'pg'

const pool = new pg.Pool({
  connectionString: '${snippetUri}'
})

const res = await pool.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
console.log(res.rows)`
        }
      ]
    : [
        {
          title: 'Python (pymongo)',
          lang: 'python',
          code: `from pymongo import MongoClient

uri = "${snippetUri}"
client = MongoClient(uri)
db = client["${snippetDb}"]

print(db.list_collection_names())`
        },
        {
          title: 'Node.js (mongodb)',
          lang: 'javascript',
          code: `import { MongoClient } from 'mongodb'

const client = new MongoClient('${snippetUri}')
await client.connect()
const db = client.db('${snippetDb}')
const cols = await db.listCollections().toArray()
console.log(cols)`
        }
      ]

  if (!session || session.studentId === 'ADMIN') {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3.5">
          {renderEngineLogo(engine, 'h-9 w-auto max-w-[130px] shrink-0')}
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              {meta.title}
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{meta.subtitle}</p>
          </div>
        </div>
        <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl p-6 max-w-lg space-y-3">
          <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            {session?.studentId === 'ADMIN'
              ? 'บัญชีผู้ดูแลระบบใช้แท็บ "แผงควบคุมอาจารย์" สำหรับจัดการฐานข้อมูลนักศึกษา'
              : 'กรุณาเข้าสู่ระบบด้วยรหัสนักศึกษาเพื่อสร้างและจัดการฐานข้อมูลส่วนตัว'}
          </div>
          {!session && onRequireAuth && (
            <Button onClick={onRequireAuth} size="sm" className="cursor-pointer">
              เข้าสู่ระบบนักศึกษา
            </Button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4 w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          {renderEngineLogo(engine, 'h-9 w-auto max-w-[130px] shrink-0')}
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                {meta.title}
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                  engineOnline
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${engineOnline ? 'bg-emerald-500' : 'bg-red-500'}`} />
                {engineOnline ? 'พร้อมใช้งาน' : 'ออฟไลน์'}
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{meta.subtitle}</p>
          </div>
        </div>

        {dbRecord && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConnExpanded(v => !v)}
              className="h-8 text-xs border-zinc-200 dark:border-zinc-800 cursor-pointer"
            >
              {connExpanded ? <ChevronUp className="h-3.5 w-3.5 mr-1.5" /> : <ChevronDown className="h-3.5 w-3.5 mr-1.5" />}
              ข้อมูลเชื่อมต่อ
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setImportExportOpen(true)}
              className="h-8 text-xs border-zinc-200 dark:border-zinc-800 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 mr-1.5" />
              Import / Export
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setResetPassValue(randomPassword())
                setResetModalOpen(true)
              }}
              className="h-8 text-xs border-zinc-200 dark:border-zinc-800 cursor-pointer"
            >
              <Key className="h-3.5 w-3.5 mr-1.5" />
              เปลี่ยนรหัสผ่าน
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setWipeModalOpen(true)}
              className="h-8 text-xs border-zinc-200 dark:border-zinc-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5 mr-1.5" />
              ล้างข้อมูล
            </Button>
          </div>
        )}
      </div>

      {/* Feedback Alerts */}
      {errorMsg && (
        <div className="px-3.5 py-2.5 text-xs bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-900/60 rounded-lg flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />
            <span className="break-words">{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg('')} className="p-1 hover:opacity-70 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="px-3.5 py-2.5 text-xs bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 rounded-lg flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0 text-emerald-500" />
            <span>{successMsg}</span>
          </div>
          <button type="button" onClick={() => setSuccessMsg('')} className="p-1 hover:opacity-70 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Unprovisioned Setup Form */}
      {!dbRecord ? (
        <form
          onSubmit={handleProvision}
          className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl p-5 max-w-2xl space-y-4"
        >
          <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            สร้างบัญชีและฐานข้อมูลส่วนตัว
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <Label className="text-xs text-zinc-500 dark:text-zinc-400">ชื่อฐานข้อมูล</Label>
              <Input value={`db_${slugPreview}`} readOnly className="h-9 font-mono text-xs bg-zinc-50 dark:bg-zinc-950" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-zinc-500 dark:text-zinc-400">ชื่อผู้ใช้</Label>
              <Input value={`u_${slugPreview}`} readOnly className="h-9 font-mono text-xs bg-zinc-50 dark:bg-zinc-950" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <Label className="text-xs text-zinc-500 dark:text-zinc-400">Host (ใน CT) / พอร์ต</Label>
              <Input
                value={`${meta.internalHost}:${meta.port}`}
                readOnly
                className="h-9 font-mono text-xs bg-zinc-50 dark:bg-zinc-950"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-zinc-500 dark:text-zinc-400">Host (ภายนอก) / พอร์ต</Label>
              <Input
                value={`db.${baseDomain}:${meta.port}`}
                readOnly
                className="h-9 font-mono text-xs bg-zinc-50 dark:bg-zinc-950"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`db-pass-${engine}`} className="text-xs text-zinc-600 dark:text-zinc-300">
              รหัสผ่านฐานข้อมูล (เว้นว่างเพื่อให้ระบบสุ่มอัตโนมัติ)
            </Label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Input
                  id={`db-pass-${engine}`}
                  type={showPassword ? 'text' : 'password'}
                  value={customPassword}
                  onChange={e => setCustomPassword(e.target.value)}
                  placeholder="อย่างน้อย 6 ตัวอักษร หรือเว้นว่าง"
                  className="h-9 pr-9 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(p => !p)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                  aria-label="แสดงรหัสผ่าน"
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setCustomPassword(randomPassword())
                  setShowPassword(true)
                }}
                className="h-9 px-3 text-xs cursor-pointer"
                title="สุ่มรหัสผ่าน"
              >
                <Shuffle className="h-3.5 w-3.5 mr-1.5" />
                สุ่ม
              </Button>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <Button type="submit" size="sm" disabled={loading} className="h-9 px-4 text-xs cursor-pointer">
              {loading ? <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Database className="h-3.5 w-3.5 mr-1.5" />}
              สร้างฐานข้อมูล
            </Button>
          </div>
        </form>
      ) : (
        <>
          {/* Collapsible Connection Summary Strip */}
          {connExpanded && (
            <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl divide-y divide-zinc-200 dark:divide-zinc-800 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-3.5">
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Host (ใน CT)</div>
                  <button
                    type="button"
                    onClick={() => copyValue(`${dbRecord.internalHost}:${dbRecord.port}`, 'inHost')}
                    className="mt-0.5 font-mono text-zinc-900 dark:text-zinc-100 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>{dbRecord.internalHost}:{dbRecord.port}</span>
                    {copiedKey === 'inHost' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3 text-zinc-400" />}
                  </button>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1">
                    <span>Host (ภายนอก)</span>
                    <span title={`ใช้เชื่อมต่อจากเครื่องส่วนตัวผ่านพอร์ต ${dbRecord.port} (หรือ ${dbRecord.directHost}:${dbRecord.port})`}>
                      <Info className="h-3 w-3 text-zinc-400" />
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyValue(`${dbRecord.externalHost}:${dbRecord.port}`, 'exHost')}
                    className="mt-0.5 font-mono text-zinc-900 dark:text-zinc-100 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>{dbRecord.externalHost}:{dbRecord.port}</span>
                    {copiedKey === 'exHost' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3 text-zinc-400" />}
                  </button>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Database</div>
                  <button
                    type="button"
                    onClick={() => copyValue(dbRecord.dbName, 'dbName')}
                    className="mt-0.5 font-mono text-zinc-900 dark:text-zinc-100 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>{dbRecord.dbName}</span>
                    {copiedKey === 'dbName' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3 text-zinc-400" />}
                  </button>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Username</div>
                  <button
                    type="button"
                    onClick={() => copyValue(dbRecord.username, 'dbUser')}
                    className="mt-0.5 font-mono text-zinc-900 dark:text-zinc-100 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>{dbRecord.username}</span>
                    {copiedKey === 'dbUser' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3 text-zinc-400" />}
                  </button>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Password</div>
                  <div className="mt-0.5 flex items-center gap-1.5 font-mono text-zinc-900 dark:text-zinc-100">
                    <span className="truncate max-w-[140px]">
                      {showPassword ? dbRecord.password : '••••••••••••'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPassword(p => !p)}
                      className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                      aria-label="สลับการแสดงรหัสผ่าน"
                    >
                      {showPassword ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyValue(dbRecord.password, 'dbPass')}
                      className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                      aria-label="คัดลอกรหัสผ่าน"
                    >
                      {copiedKey === 'dbPass' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="px-3.5 py-2 bg-zinc-50/70 dark:bg-zinc-950/40 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="inline-flex rounded-md border border-zinc-200 dark:border-zinc-800 overflow-hidden shrink-0">
                    <button
                      type="button"
                      onClick={() => setUriScope('internal')}
                      className={`px-2 py-1 text-[11px] cursor-pointer ${
                        uriScope === 'internal'
                          ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-medium'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      ใน CT
                    </button>
                    <button
                      type="button"
                      onClick={() => setUriScope('external')}
                      className={`px-2 py-1 text-[11px] cursor-pointer ${
                        uriScope === 'external'
                          ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-medium'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      ภายนอก
                    </button>
                  </div>
                  <code className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300 truncate">
                    {uriScope === 'internal' ? dbRecord.internalUri : dbRecord.externalUri}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => copyValue(uriScope === 'internal' ? dbRecord.internalUri : dbRecord.externalUri, 'uri')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                >
                  {copiedKey === 'uri' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedKey === 'uri' ? 'คัดลอกแล้ว' : 'คัดลอก URI'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Top Sub-tabs */}
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-800/80">
              <button
                type="button"
                onClick={() => setSubTab('dbms')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                  subTab === 'dbms'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-medium shadow-2xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                <span>Web DBMS Workbench</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('snippets')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                  subTab === 'snippets'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-medium shadow-2xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>เชื่อมต่อ & โค้ดตัวอย่าง</span>
              </button>
            </div>
          </div>

          {subTab === 'dbms' ? (
            /* FULL-FEATURED WEB DBMS WORKBENCH */
            <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl overflow-hidden flex flex-col md:flex-row min-h-[600px]">
              {/* Left Schema Sidebar */}
              <div className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-zinc-200 dark:border-zinc-800 flex flex-col">
                <div className="px-3 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                    {meta.itemLabel} ({tables.length})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setCreateTableOpen(true)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      <span>สร้าง</span>
                    </button>
                    <button
                      type="button"
                      onClick={loadTables}
                      disabled={tablesLoading}
                      className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      aria-label="รีเฟรช"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${tablesLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                {tables.length > 4 && (
                  <div className="px-2 py-1.5 border-b border-zinc-200 dark:border-zinc-800">
                    <div className="relative">
                      <Search className="h-3 w-3 text-zinc-400 absolute left-2 top-1/2 -translate-y-1/2" />
                      <Input
                        value={tableFilter}
                        onChange={e => setTableFilter(e.target.value)}
                        placeholder={`กรองชื่อ${meta.itemLabel}...`}
                        className="h-7 pl-7 pr-2 text-[11px]"
                      />
                    </div>
                  </div>
                )}

                <div className="p-1.5 space-y-0.5 overflow-y-auto max-h-60 md:max-h-[540px]">
                  {filteredTables.length === 0 ? (
                    <div className="px-2.5 py-6 text-center text-xs text-zinc-400 dark:text-zinc-500 space-y-2">
                      <div>{tables.length === 0 ? `ยังไม่มี${meta.itemLabel}` : 'ไม่พบชื่อที่ค้นหา'}</div>
                      {tables.length === 0 && (
                        <button
                          type="button"
                          onClick={() => setCreateTableOpen(true)}
                          className="text-xs text-zinc-700 dark:text-zinc-300 underline cursor-pointer"
                        >
                          + สร้าง{meta.itemLabel}แรก
                        </button>
                      )}
                    </div>
                  ) : (
                    filteredTables.map(tbl => {
                      const active = tbl.name === selectedTable
                      return (
                        <button
                          key={tbl.name}
                          type="button"
                          onClick={() => {
                            setSelectedTable(tbl.name)
                            setGridPage(1)
                            setFilters([])
                            setGridSortBy('')
                            setDropTableConfirm(false)
                            if (workbenchMode === 'er' || workbenchMode === 'query') setWorkbenchMode('grid')
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-medium'
                              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                          }`}
                        >
                          <span className="truncate font-mono">{tbl.name}</span>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                            {tbl.rows}
                          </span>
                        </button>
                      )
                    })
                  )}
                </div>
              </div>

              {/* Right Workbench */}
              <div className="flex-1 min-w-0 flex flex-col">
                {/* Workbench Toolbar (fixed min-h prevents tab-switch height bounce) */}
                <div className="px-3.5 py-2 min-h-[52px] border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 overflow-x-auto">
                  <div className="inline-flex items-center gap-1 p-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 shrink-0">
                    <button
                      type="button"
                      onClick={() => setWorkbenchMode('grid')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs cursor-pointer ${
                        workbenchMode === 'grid'
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-medium shadow-2xs'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <Table2 className="h-3.5 w-3.5" />
                      <span>ดูข้อมูล</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkbenchMode('structure')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs cursor-pointer ${
                        workbenchMode === 'structure'
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-medium shadow-2xs'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <Wrench className="h-3.5 w-3.5" />
                      <span>โครงสร้าง</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkbenchMode('query')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs cursor-pointer ${
                        workbenchMode === 'query'
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-medium shadow-2xs'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <Terminal className="h-3.5 w-3.5" />
                      <span>รันคำสั่ง IDE</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkbenchMode('er')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs cursor-pointer ${
                        workbenchMode === 'er'
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-medium shadow-2xs'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <Network className="h-3.5 w-3.5" />
                      <span>ER Diagram</span>
                    </button>
                  </div>

                  {workbenchMode === 'grid' && selectedTable && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="relative">
                        <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <Input
                          value={gridSearch}
                          onChange={e => {
                            setGridSearch(e.target.value)
                            setGridPage(1)
                          }}
                          placeholder="ค้นหา..."
                          className="h-8 pl-8 pr-2.5 text-xs w-32 sm:w-40"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          if (!filterBarOpen && filters.length === 0 && visibleColumns[0]) {
                            setFilters([
                              { id: `f_${Date.now()}`, column: visibleColumns[0].name, op: 'eq', value: '' }
                            ])
                          }
                          setFilterBarOpen(v => !v)
                        }}
                        className={`h-8 px-2.5 text-xs border-zinc-200 dark:border-zinc-800 cursor-pointer shrink-0 ${
                          filters.length > 0 ? 'bg-zinc-100 dark:bg-zinc-800 font-medium' : ''
                        }`}
                      >
                        <Filter className="h-3.5 w-3.5 mr-1" />
                        ตัวกรอง{filters.length > 0 ? ` (${filters.length})` : ''}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleQuickExportCsv}
                        className="h-8 px-2.5 text-xs border-zinc-200 dark:border-zinc-800 cursor-pointer shrink-0"
                        title="Export ตารางเป็น CSV"
                      >
                        <Download className="h-3.5 w-3.5 mr-1" />
                        CSV
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={openInsertModal}
                        className="h-8 px-2.5 text-xs cursor-pointer shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" />
                        เพิ่มแถว
                      </Button>
                      {selectedRowKeys.size > 0 && (
                        !bulkDeleteConfirm ? (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setBulkDeleteConfirm(true)}
                            className="h-8 px-2.5 text-xs bg-red-600 hover:bg-red-700 text-white cursor-pointer shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5 mr-1" />
                            ลบ ({selectedRowKeys.size})
                          </Button>
                        ) : (
                          <div className="inline-flex items-center gap-1 shrink-0">
                            <Button
                              type="button"
                              size="sm"
                              onClick={handleBulkDelete}
                              className="h-8 px-2.5 text-xs bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                            >
                              ยืนยันลบ {selectedRowKeys.size} แถว
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setBulkDeleteConfirm(false)}
                              className="h-8 px-2 text-xs cursor-pointer"
                            >
                              ยกเลิก
                            </Button>
                          </div>
                        )
                      )}
                      {!dropTableConfirm ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setDropTableConfirm(true)}
                          className="h-8 px-2 text-xs border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-red-600 cursor-pointer"
                          title={`ลบ ${selectedTable}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            onClick={handleDropTable}
                            className="h-8 px-2.5 text-xs bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                          >
                            ยืนยันลบตาราง?
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setDropTableConfirm(false)}
                            className="h-8 px-2 text-xs cursor-pointer"
                          >
                            ยกเลิก
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* MODE 1: PRO DATA GRID */}
                {workbenchMode === 'grid' && (
                  <div className="flex-1 flex flex-col justify-between min-w-0">
                    {/* Multi-condition Filter Builder */}
                    {filterBarOpen && selectedTable && visibleColumns.length > 0 && (
                      <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-2 text-xs">
                        {filters.map((rule, idx) => (
                          <div key={rule.id} className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] text-zinc-400 w-10">
                              {idx === 0 ? 'WHERE' : 'AND'}
                            </span>
                            <select
                              value={rule.column}
                              onChange={e =>
                                setFilters(prev =>
                                  prev.map(f => (f.id === rule.id ? { ...f, column: e.target.value } : f))
                                )
                              }
                              className="h-7 px-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-mono text-xs"
                            >
                              {visibleColumns.map(c => (
                                <option key={c.name} value={c.name}>{c.name}</option>
                              ))}
                            </select>
                            <select
                              value={rule.op}
                              onChange={e =>
                                setFilters(prev =>
                                  prev.map(f => (f.id === rule.id ? { ...f, op: e.target.value as FilterOp } : f))
                                )
                              }
                              className="h-7 px-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-mono text-xs"
                            >
                              {FILTER_OPS.map(op => (
                                <option key={op.value} value={op.value}>{op.label}</option>
                              ))}
                            </select>
                            {rule.op !== 'is_null' && rule.op !== 'not_null' && (
                              <Input
                                value={rule.value}
                                onChange={e =>
                                  setFilters(prev =>
                                    prev.map(f => (f.id === rule.id ? { ...f, value: e.target.value } : f))
                                  )
                                }
                                placeholder="ค่าที่กรอง..."
                                className="h-7 w-44 font-mono text-xs"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => setFilters(prev => prev.filter(f => f.id !== rule.id))}
                              className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setFilters(prev => [
                                ...prev,
                                {
                                  id: `f_${Date.now()}_${prev.length}`,
                                  column: visibleColumns[0]?.name || '',
                                  op: 'eq',
                                  value: ''
                                }
                              ])
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                            เพิ่มเงื่อนไข
                          </button>
                          {filters.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setFilters([])
                                setGridPage(1)
                              }}
                              className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
                            >
                              ล้างตัวกรองทั้งหมด
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {!selectedTable ? (
                      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-zinc-400 dark:text-zinc-500 space-y-2">
                        <Table2 className="h-7 w-7 opacity-40" />
                        <div>เลือกหรือสร้าง{meta.itemLabel}ทางด้านซ้ายเพื่อดูและแก้ไขข้อมูล</div>
                      </div>
                    ) : (
                      <>
                        <div className="overflow-x-auto flex-1">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60">
                                <th className="px-2.5 py-2 w-8">
                                  <input
                                    type="checkbox"
                                    checked={gridRows.length > 0 && selectedRowKeys.size === gridRows.length}
                                    onChange={e => {
                                      if (e.target.checked) {
                                        setSelectedRowKeys(new Set(gridRows.map((_, i) => i)))
                                      } else {
                                        setSelectedRowKeys(new Set())
                                      }
                                    }}
                                  />
                                </th>
                                {visibleColumns.map(col => (
                                  <th
                                    key={col.name}
                                    onClick={() => toggleSort(col.name)}
                                    className="px-3 py-2 font-medium text-zinc-600 dark:text-zinc-300 whitespace-nowrap cursor-pointer select-none hover:bg-zinc-100/70 dark:hover:bg-zinc-800/40"
                                    title="คลิกเพื่อเรียงลำดับ"
                                  >
                                    <div className="inline-flex items-center gap-1">
                                      <span className="font-mono">{col.name}</span>
                                      {col.primaryKey && (
                                        <span className="text-[10px] text-amber-600 dark:text-amber-400">PK</span>
                                      )}
                                      {gridSortBy === col.name ? (
                                        gridSortDir === 'ASC' ? (
                                          <ArrowUp className="h-3 w-3 text-zinc-900 dark:text-zinc-100" />
                                        ) : (
                                          <ArrowDown className="h-3 w-3 text-zinc-900 dark:text-zinc-100" />
                                        )
                                      ) : (
                                        <ArrowUpDown className="h-3 w-3 opacity-25" />
                                      )}
                                    </div>
                                  </th>
                                ))}
                                <th className="px-3 py-2 font-medium text-zinc-500 dark:text-zinc-400 text-right w-28">
                                  จัดการ
                                </th>
                              </tr>
                            </thead>
                            <tbody className={`divide-y divide-zinc-200 dark:divide-zinc-800 transition-opacity ${gridLoading ? 'opacity-50 pointer-events-none' : ''}`}>
                              {gridRows.length === 0 ? (
                                <tr>
                                  <td
                                    colSpan={Math.max(1, visibleColumns.length + 2)}
                                    className="px-3 py-10 text-center text-zinc-400 dark:text-zinc-500"
                                  >
                                    ยังไม่มีข้อมูลใน {selectedTable}
                                  </td>
                                </tr>
                              ) : (
                                gridRows.map((row, idx) => (
                                  <tr
                                    key={idx}
                                    className={`transition-colors ${
                                      selectedRowKeys.has(idx)
                                        ? 'bg-zinc-100/80 dark:bg-zinc-800/50'
                                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                                    }`}
                                  >
                                    <td className="px-2.5 py-2 w-8">
                                      <input
                                        type="checkbox"
                                        checked={selectedRowKeys.has(idx)}
                                        onChange={e => {
                                          setSelectedRowKeys(prev => {
                                            const next = new Set(prev)
                                            if (e.target.checked) next.add(idx)
                                            else next.delete(idx)
                                            return next
                                          })
                                        }}
                                        className="cursor-pointer"
                                      />
                                    </td>
                                    {visibleColumns.map(col => {
                                      const editingThis =
                                        inlineCell?.rowIdx === idx && inlineCell?.colName === col.name
                                      return (
                                        <td
                                          key={col.name}
                                          onDoubleClick={() => startInlineEdit(idx, col, row[col.name])}
                                          className="px-3 py-1.5 font-mono text-[11px] text-zinc-800 dark:text-zinc-200 max-w-[280px] truncate"
                                          title={
                                            col.primaryKey || col.autoIncrement
                                              ? formatCellValue(row[col.name])
                                              : `${formatCellValue(row[col.name])} (ดับเบิลคลิกเพื่อแก้ไข)`
                                          }
                                        >
                                          {editingThis ? (
                                            <input
                                              autoFocus
                                              value={inlineValue}
                                              disabled={inlineSaving}
                                              onChange={e => setInlineValue(e.target.value)}
                                              onKeyDown={e => {
                                                if (e.key === 'Enter') commitInlineEdit()
                                                if (e.key === 'Escape') setInlineCell(null)
                                              }}
                                              onBlur={commitInlineEdit}
                                              className="w-full min-w-[90px] h-6 px-1.5 rounded border border-zinc-400 dark:border-zinc-500 bg-white dark:bg-zinc-950 font-mono text-[11px] focus:outline-none"
                                            />
                                          ) : row[col.name] === null || row[col.name] === undefined ? (
                                            <span className="text-zinc-400">NULL</span>
                                          ) : (
                                            formatCellValue(row[col.name])
                                          )}
                                        </td>
                                      )
                                    })}
                                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const text = meta.isSql
                                            ? rowToSqlInsert(engine, selectedTable, visibleColumns, row)
                                            : JSON.stringify(row, null, 2)
                                          copyValue(text, `row_${idx}`)
                                        }}
                                        className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                                        title={meta.isSql ? 'คัดลอกเป็น SQL INSERT' : 'คัดลอก JSON Document'}
                                      >
                                        {copiedKey === `row_${idx}` ? (
                                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                                        ) : (
                                          <Copy className="h-3.5 w-3.5" />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openEditModal(row)}
                                        className="p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer ml-0.5"
                                        aria-label="แก้ไข"
                                        title="แก้ไขแบบฟอร์ม / JSON เต็ม"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteRow(row)}
                                        className="p-1 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer ml-0.5"
                                        aria-label="ลบ"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>

                        {/* Pagination & Page Size */}
                        <div className="px-3.5 py-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                          <div className="flex items-center gap-3">
                            <span className="tabular-nums inline-flex items-center gap-1.5">
                              {gridLoading && <RefreshCw className="h-3 w-3 animate-spin text-zinc-400" />}
                              ทั้งหมด {gridTotal.toLocaleString()} รายการ
                            </span>
                            {selectedRowKeys.size > 0 ? (
                              <div className="inline-flex items-center gap-1.5">
                                <span className="font-medium text-zinc-900 dark:text-zinc-100 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded text-[11px]">
                                  เลือก {selectedRowKeys.size} แถว
                                </span>
                                {!bulkDeleteConfirm ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => setBulkDeleteConfirm(true)}
                                    className="h-6 px-2 text-[11px] bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                                  >
                                    <Trash2 className="h-3 w-3 mr-1" />
                                    ลบที่เลือก
                                  </Button>
                                ) : (
                                  <div className="inline-flex items-center gap-1">
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={handleBulkDelete}
                                      className="h-6 px-2 text-[11px] bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                                    >
                                      ยืนยันลบ {selectedRowKeys.size} แถว
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => setBulkDeleteConfirm(false)}
                                      className="h-6 px-1.5 text-[11px] cursor-pointer"
                                    >
                                      ยกเลิก
                                    </Button>
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedRowKeys(new Set())}
                                  className="text-[11px] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer underline ml-1"
                                >
                                  ยกเลิกการเลือก
                                </button>
                              </div>
                            ) : (
                              <span className="hidden sm:inline text-zinc-400">· ดับเบิลคลิกช่องข้อมูลเพื่อแก้ทันที</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              value={gridLimit}
                              onChange={e => {
                                setGridLimit(Number(e.target.value))
                                setGridPage(1)
                              }}
                              className="h-7 px-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 font-mono text-[11px]"
                            >
                              {[25, 50, 100, 200].map(n => (
                                <option key={n} value={n}>{n} แถว/หน้า</option>
                              ))}
                            </select>
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={gridPage <= 1}
                                onClick={() => setGridPage(p => Math.max(1, p - 1))}
                                className="h-7 px-2 text-xs cursor-pointer"
                              >
                                <ChevronLeft className="h-3.5 w-3.5" />
                              </Button>
                              <span className="tabular-nums px-1.5">
                                {gridPage} / {totalPages}
                              </span>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={gridPage >= totalPages}
                                onClick={() => setGridPage(p => Math.min(totalPages, p + 1))}
                                className="h-7 px-2 text-xs cursor-pointer"
                              >
                                <ChevronRight className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* MODE 2: STRUCTURE DESIGNER */}
                {workbenchMode === 'structure' && (
                  selectedTable ? (
                    <StructureDesigner
                      engine={engine}
                      tableName={selectedTable}
                      allTables={tables}
                      apiFetch={apiFetch}
                      onStructureChanged={async renamedTo => {
                        if (renamedTo) setSelectedTable(renamedTo)
                        await loadTables()
                      }}
                      onError={setErrorMsg}
                      onSuccess={setSuccessMsg}
                    />
                  ) : (
                    <div className="flex-1 flex items-center justify-center p-8 text-xs text-zinc-400">
                      กรุณาเลือกหรือสร้าง{meta.itemLabel}ทางด้านซ้ายก่อนจัดการโครงสร้าง
                    </div>
                  )
                )}

                {/* MODE 3: PRO SQL / MONGO MONACO IDE */}
                {workbenchMode === 'query' && (
                  <SqlMonacoEditor
                    engine={engine}
                    resolvedTheme={resolvedTheme}
                    tables={tables}
                    queryText={queryText}
                    onChangeQuery={setQueryText}
                    presets={meta.presets}
                    queryLoading={queryRunning}
                    queryResult={queryResult}
                    savedQueries={savedQueries}
                    queryHistory={queryHistory}
                    onExecute={handleRunQuery}
                    onSaveQuery={handleSaveQueryItem}
                    onDeleteSavedQuery={handleDeleteSavedQuery}
                    onClearHistory={handleClearHistory}
                  />
                )}

                {/* MODE 4: INTERACTIVE ER DIAGRAM */}
                {workbenchMode === 'er' && (
                  <SchemaErDiagram
                    graph={schemaGraph}
                    loading={schemaLoading}
                    isSql={meta.isSql}
                    onRefresh={loadSchemaGraph}
                    onSelectTable={tblName => {
                      setSelectedTable(tblName)
                      setGridPage(1)
                      setWorkbenchMode('grid')
                    }}
                  />
                )}
              </div>
            </div>
          ) : (
            /* CONNECTION & CODE SNIPPETS */
            <div className="space-y-4">
              {snippets.map(s => (
                <div key={s.title} className="space-y-1.5">
                  <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">{s.title}</div>
                  <CodeViewer
                    code={s.code}
                    language={s.lang}
                    title={`${s.title} — ${uriScope === 'internal' ? 'Internal CT' : 'External Domain'}`}
                    theme={resolvedTheme}
                  />
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* IMPORT / EXPORT MODAL */}
      {dbRecord && (
        <ImportExportModal
          open={importExportOpen}
          onClose={() => setImportExportOpen(false)}
          engine={engine}
          dbName={dbRecord.dbName}
          tables={tables}
          selectedTable={selectedTable || null}
          apiFetch={apiFetch}
          onImported={async () => {
            await loadTables()
            if (selectedTable) await loadRows(selectedTable, 1)
          }}
        />
      )}

      {/* CREATE TABLE / COLLECTION MODAL */}
      {createTableOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTable}
            className="w-full max-w-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4 max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                สร้าง{meta.itemLabel}ใหม่
              </h3>
              <button type="button" onClick={() => setCreateTableOpen(false)} className="text-zinc-400 hover:text-zinc-700 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">ชื่อ{meta.itemLabel}</Label>
              <Input
                required
                value={newTableName}
                onChange={e => setNewTableName(e.target.value)}
                placeholder="เช่น sensors หรือ users"
                className="h-9 font-mono text-xs"
              />
            </div>

            {meta.isSql && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">โครงสร้างคอลัมน์</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setNewColumns(prev => [
                        ...prev,
                        { name: `col_${prev.length + 1}`, type: 'VARCHAR', primaryKey: false, autoIncrement: false, nullable: true }
                      ])
                    }
                    className="h-7 px-2.5 text-xs cursor-pointer"
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    เพิ่มคอลัมน์
                  </Button>
                </div>

                <div className="space-y-2">
                  {newColumns.map((col, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs">
                      <Input
                        value={col.name}
                        onChange={e =>
                          setNewColumns(prev => prev.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c)))
                        }
                        placeholder="ชื่อคอลัมน์"
                        className="col-span-4 h-8 font-mono text-xs"
                      />
                      <select
                        value={col.type}
                        onChange={e =>
                          setNewColumns(prev => prev.map((c, i) => (i === idx ? { ...c, type: e.target.value } : c)))
                        }
                        className="col-span-3 h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-2 text-xs font-mono"
                      >
                        {SQL_COLUMN_TYPES.map(t => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                      <label className="col-span-2 inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={col.primaryKey}
                          onChange={e =>
                            setNewColumns(prev =>
                              prev.map((c, i) => (i === idx ? { ...c, primaryKey: e.target.checked } : c))
                            )
                          }
                        />
                        <span>PK</span>
                      </label>
                      <label className="col-span-2 inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={col.autoIncrement}
                          onChange={e =>
                            setNewColumns(prev =>
                              prev.map((c, i) => (i === idx ? { ...c, autoIncrement: e.target.checked } : c))
                            )
                          }
                        />
                        <span>Auto</span>
                      </label>
                      <button
                        type="button"
                        disabled={newColumns.length <= 1}
                        onClick={() => setNewColumns(prev => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 p-1 text-zinc-400 hover:text-red-500 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setCreateTableOpen(false)} className="cursor-pointer">
                ยกเลิก
              </Button>
              <Button type="submit" size="sm" className="cursor-pointer">
                สร้าง{meta.itemLabel}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* INSERT / EDIT ROW MODAL */}
      {rowModalMode && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRow}
            className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4 max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {rowModalMode === 'insert' ? `เพิ่มข้อมูลลง ${selectedTable}` : `แก้ไขข้อมูลใน ${selectedTable}`}
              </h3>
              <button type="button" onClick={() => setRowModalMode(null)} className="text-zinc-400 hover:text-zinc-700 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            {engine === 'mongodb' ? (
              <div className="space-y-1">
                <Label className="text-xs">JSON Document (รองรับ Nested Object & Array เต็มรูปแบบ)</Label>
                <textarea
                  value={mongoDocText}
                  onChange={e => setMongoDocText(e.target.value)}
                  rows={10}
                  spellCheck={false}
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3 font-mono text-xs"
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {visibleColumns
                  .filter(c => !(rowModalMode === 'insert' && c.autoIncrement))
                  .map(col => (
                    <div key={col.name} className="space-y-1">
                      <Label className="text-xs font-mono">
                        {col.name} <span className="text-zinc-400">({col.type})</span>
                      </Label>
                      <Input
                        value={rowFormValues[col.name] ?? ''}
                        disabled={rowModalMode === 'edit' && col.primaryKey}
                        onChange={e => setRowFormValues(prev => ({ ...prev, [col.name]: e.target.value }))}
                        className="h-8 font-mono text-xs"
                      />
                    </div>
                  ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setRowModalMode(null)} className="cursor-pointer">
                ยกเลิก
              </Button>
              <Button type="submit" size="sm" className="cursor-pointer">
                บันทึก
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* RESET PASSWORD MODAL */}
      {resetModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">เปลี่ยนรหัสผ่าน {meta.title}</h3>
              <button type="button" onClick={() => setResetModalOpen(false)} className="text-zinc-400 hover:text-zinc-700 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">รหัสผ่านใหม่</Label>
              <div className="flex gap-2">
                <Input
                  required
                  value={resetPassValue}
                  onChange={e => setResetPassValue(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
                <Button type="button" variant="outline" size="sm" onClick={() => setResetPassValue(randomPassword())} className="h-9 cursor-pointer">
                  <Shuffle className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setResetModalOpen(false)} className="cursor-pointer">
                ยกเลิก
              </Button>
              <Button type="submit" size="sm" disabled={loading} className="cursor-pointer">
                บันทึกรหัสผ่าน
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* WIPE DATABASE MODAL */}
      {wipeModalOpen && dbRecord && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              ยืนยันล้างข้อมูลใน {dbRecord.dbName}
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              ตารางและข้อมูลทั้งหมดในฐานข้อมูลนี้จะถูกลบถาวร โดยยังคงบัญชีและรหัสผ่านเดิมไว้ใช้งานต่อได้
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setWipeModalOpen(false)} className="cursor-pointer">
                ยกเลิก
              </Button>
              <Button type="button" size="sm" disabled={loading} onClick={handleWipeDb} className="bg-red-600 hover:bg-red-700 text-white cursor-pointer">
                ยืนยันล้างข้อมูล
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
