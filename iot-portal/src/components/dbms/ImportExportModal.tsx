import React, { useState } from 'react'
import { Download, Upload, X, FileText, RefreshCw, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  type DbEngine,
  type TableSummary,
  downloadTextFile,
  parseCsvText
} from './types'

interface Props {
  open: boolean
  onClose: () => void
  engine: DbEngine
  dbName: string
  tables: TableSummary[]
  selectedTable: string | null
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>
  onImported: () => void
}

const MAX_FILE_BYTES = 5 * 1024 * 1024

export function ImportExportModal({
  open,
  onClose,
  engine,
  dbName,
  tables,
  selectedTable,
  apiFetch,
  onImported
}: Props) {
  const isSql = engine !== 'mongodb'
  const [mode, setMode] = useState<'export' | 'import'>('export')

  // Export state
  const [exportScope, setExportScope] = useState<'table' | 'db'>('table')
  const [exportTable, setExportTable] = useState(selectedTable || tables[0]?.name || '')
  const [exportFormat, setExportFormat] = useState<'csv' | 'json' | 'sql'>('csv')
  const [busy, setBusy] = useState(false)
  const [errMsg, setErrMsg] = useState('')
  const [okMsg, setOkMsg] = useState('')

  // Import state
  const [importKind, setImportKind] = useState<'table' | 'script'>('table')
  const [importTargetTable, setImportTargetTable] = useState(selectedTable || tables[0]?.name || '')
  const [parsedRows, setParsedRows] = useState<Record<string, unknown>[]>([])
  const [parsedCols, setParsedCols] = useState<string[]>([])
  const [scriptText, setScriptText] = useState('')
  const [fileName, setFileName] = useState('')

  if (!open) return null

  const activeExportTable = exportTable || selectedTable || tables[0]?.name || ''
  const activeImportTable = importTargetTable || selectedTable || tables[0]?.name || ''

  const handleExport = async () => {
    setBusy(true)
    setErrMsg('')
    setOkMsg('')
    try {
      const qs = exportScope === 'db'
        ? `scope=db`
        : `scope=table&tableName=${encodeURIComponent(activeExportTable)}&format=${exportFormat}`
      const res = await apiFetch<{ filename: string; content: string; mimeType: string; rowCount?: number }>(
        `/export?${qs}`
      )
      downloadTextFile(res.filename, res.content, res.mimeType)
      setOkMsg(`ดาวน์โหลด ${res.filename} สำเร็จ`)
    } catch (err) {
      setErrMsg((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setErrMsg('')
    setOkMsg('')
    if (file.size > MAX_FILE_BYTES) {
      setErrMsg('ไฟล์มีขนาดใหญ่เกิน 5 MB')
      return
    }
    const text = await file.text()
    setFileName(file.name)

    if (importKind === 'script') {
      setScriptText(text)
      setParsedRows([])
      setParsedCols([])
      return
    }

    const lower = file.name.toLowerCase()
    try {
      if (lower.endsWith('.json')) {
        const raw = JSON.parse(text)
        const arr = Array.isArray(raw) ? raw : Array.isArray(raw.rows) ? raw.rows : []
        if (!Array.isArray(arr) || arr.length === 0) {
          throw new Error('ไฟล์ JSON ต้องเป็น Array ของ Object อย่างน้อย 1 รายการ')
        }
        const keySet = new Set<string>()
        for (const r of arr.slice(0, 20)) {
          if (r && typeof r === 'object') Object.keys(r).forEach(k => keySet.add(k))
        }
        setParsedCols(Array.from(keySet))
        setParsedRows(arr.slice(0, 2000))
      } else {
        const csv = parseCsvText(text)
        if (csv.headers.length === 0 || csv.rows.length === 0) {
          throw new Error('ไม่พบข้อมูลในไฟล์ CSV')
        }
        setParsedCols(csv.headers)
        setParsedRows(csv.rows.slice(0, 2000))
      }
    } catch (err) {
      setParsedRows([])
      setParsedCols([])
      setErrMsg((err as Error).message)
    }
  }

  const handleImportSubmit = async () => {
    setBusy(true)
    setErrMsg('')
    setOkMsg('')
    try {
      if (importKind === 'script') {
        const res = await apiFetch<{ message?: string; executedCount?: number }>('/import', {
          method: 'POST',
          body: JSON.stringify({
            mode: 'script',
            format: isSql ? 'sql' : 'json',
            content: scriptText
          })
        })
        setOkMsg(res.message || `Import สำเร็จ (${res.executedCount || 0})`)
      } else {
        const res = await apiFetch<{ insertedCount: number }>('/import', {
          method: 'POST',
          body: JSON.stringify({
            mode: 'table',
            tableName: activeImportTable,
            rows: parsedRows
          })
        })
        setOkMsg(`Import เข้าตาราง ${activeImportTable} สำเร็จ ${res.insertedCount} แถว`)
      }
      onImported()
    } catch (err) {
      setErrMsg((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4 max-h-[88vh] overflow-y-auto text-xs">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Import / Export & Backup ({dbName})
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-800">
          <button
            type="button"
            onClick={() => { setMode('export'); setErrMsg(''); setOkMsg('') }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md cursor-pointer ${
              mode === 'export'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-medium shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export / สำรองข้อมูล</span>
          </button>
          <button
            type="button"
            onClick={() => { setMode('import'); setErrMsg(''); setOkMsg('') }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md cursor-pointer ${
              mode === 'import'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-medium shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import นำเข้าข้อมูล</span>
          </button>
        </div>

        {errMsg && (
          <div className="p-2.5 rounded-lg bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-900/60">
            {errMsg}
          </div>
        )}
        {okMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0" />
            <span>{okMsg}</span>
          </div>
        )}

        {mode === 'export' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setExportScope('table')}
                className={`p-3 rounded-lg border text-left cursor-pointer ${
                  exportScope === 'table'
                    ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-50 dark:bg-zinc-800/60'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="font-medium text-zinc-900 dark:text-zinc-100">Export เฉพาะตาราง / Collection</div>
                <div className="text-[11px] text-zinc-500 mt-0.5">รองรับ CSV, JSON{isSql ? ', SQL INSERT' : ''} (สูงสุด 5,000 แถว)</div>
              </button>
              <button
                type="button"
                onClick={() => setExportScope('db')}
                className={`p-3 rounded-lg border text-left cursor-pointer ${
                  exportScope === 'db'
                    ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-50 dark:bg-zinc-800/60'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="font-medium text-zinc-900 dark:text-zinc-100">Export ทั้งฐานข้อมูล (Full Backup)</div>
                <div className="text-[11px] text-zinc-500 mt-0.5">
                  {isSql ? 'สร้างไฟล์ .sql พร้อม CREATE TABLE + FK + INSERT' : 'สร้างไฟล์ JSON Archive ทุก Collection + Index'}
                </div>
              </button>
            </div>

            {exportScope === 'table' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <span className="text-[11px] text-zinc-500">เลือกตาราง / Collection</span>
                  <select
                    value={activeExportTable}
                    onChange={e => setExportTable(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 font-mono"
                  >
                    {tables.map(t => (
                      <option key={t.name} value={t.name}>{t.name} ({t.rows})</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] text-zinc-500">รูปแบบไฟล์</span>
                  <select
                    value={exportFormat}
                    onChange={e => setExportFormat(e.target.value as 'csv' | 'json' | 'sql')}
                    className="w-full h-9 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 font-mono"
                  >
                    <option value="csv">CSV (.csv) เปิดใน Excel ได้</option>
                    <option value="json">JSON (.json)</option>
                    {isSql && <option value="sql">SQL INSERT (.sql)</option>}
                  </select>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <Button type="button" variant="outline" size="sm" onClick={onClose} className="cursor-pointer">
                ปิด
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy || (exportScope === 'table' && !activeExportTable)}
                onClick={handleExport}
                className="cursor-pointer"
              >
                {busy ? <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Download className="h-3.5 w-3.5 mr-1.5" />}
                ดาวน์โหลดไฟล์
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setImportKind('table')
                  setScriptText('')
                  setFileName('')
                }}
                className={`p-3 rounded-lg border text-left cursor-pointer ${
                  importKind === 'table'
                    ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-50 dark:bg-zinc-800/60'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="font-medium text-zinc-900 dark:text-zinc-100">Import CSV / JSON เข้าตาราง</div>
                <div className="text-[11px] text-zinc-500 mt-0.5">ดู Preview ก่อนนำเข้า (สูงสุด 2,000 แถว/ครั้ง)</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportKind('script')
                  setParsedRows([])
                  setParsedCols([])
                  setFileName('')
                }}
                className={`p-3 rounded-lg border text-left cursor-pointer ${
                  importKind === 'script'
                    ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-50 dark:bg-zinc-800/60'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="font-medium text-zinc-900 dark:text-zinc-100">
                  {isSql ? 'รันไฟล์สคริปต์ .sql (Restore / Schema)' : 'Restore MongoDB Backup (.json)'}
                </div>
                <div className="text-[11px] text-zinc-500 mt-0.5">ขนาดไฟล์ไม่เกิน 5 MB</div>
              </button>
            </div>

            {importKind === 'table' && (
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500">ตาราง / Collection ปลายทาง</span>
                <select
                  value={activeImportTable}
                  onChange={e => setImportTargetTable(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 font-mono"
                >
                  {tables.map(t => (
                    <option key={t.name} value={t.name}>{t.name}</option>
                  ))}
                </select>
              </div>
            )}

            <label className="block border border-dashed border-zinc-300 dark:border-zinc-700 rounded-lg p-4 text-center cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
              <FileText className="h-5 w-5 mx-auto text-zinc-400 mb-1.5" />
              <div className="text-zinc-700 dark:text-zinc-300 font-medium">
                {fileName || (importKind === 'table' ? 'เลือกไฟล์ .csv หรือ .json (ไม่เกิน 5 MB)' : isSql ? 'เลือกไฟล์ .sql (ไม่เกิน 5 MB)' : 'เลือกไฟล์ Mongo Backup .json')}
              </div>
              <input
                type="file"
                accept={importKind === 'table' ? '.csv,.json' : isSql ? '.sql,.txt' : '.json'}
                onChange={handleFilePick}
                className="hidden"
              />
            </label>

            {importKind === 'table' && parsedRows.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] text-zinc-500">
                  Preview: พบทั้งหมด {parsedRows.length} แถว · {parsedCols.length} คอลัมน์ (แสดง 5 แถวแรก)
                </div>
                <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-x-auto max-h-48">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-zinc-50 dark:bg-zinc-950/60 border-b border-zinc-200 dark:border-zinc-800">
                        {parsedCols.map(c => (
                          <th key={c} className="px-2.5 py-1.5 font-mono font-medium">{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                      {parsedRows.slice(0, 5).map((r, i) => (
                        <tr key={i}>
                          {parsedCols.map(c => (
                            <td key={c} className="px-2.5 py-1 font-mono max-w-[160px] truncate">
                              {String(r[c] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {importKind === 'script' && scriptText && (
              <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono text-[11px] max-h-40 overflow-auto whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">
                {scriptText.slice(0, 2000)}
                {scriptText.length > 2000 ? `\n... (ทั้งหมด ${scriptText.length.toLocaleString()} ตัวอักษร)` : ''}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <Button type="button" variant="outline" size="sm" onClick={onClose} className="cursor-pointer">
                ปิด
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={
                  busy ||
                  (importKind === 'table' && (!activeImportTable || parsedRows.length === 0)) ||
                  (importKind === 'script' && !scriptText.trim())
                }
                onClick={handleImportSubmit}
                className="cursor-pointer"
              >
                {busy ? <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Upload className="h-3.5 w-3.5 mr-1.5" />}
                ยืนยัน Import
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
