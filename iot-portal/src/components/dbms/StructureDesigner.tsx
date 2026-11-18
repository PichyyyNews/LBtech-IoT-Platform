import React, { useState, useEffect, useCallback } from 'react'
import {
  Plus,
  Trash2,
  Edit3,
  KeyRound,
  Link2,
  RefreshCw,
  Check,
  X,
  Eraser
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  type DbEngine,
  type TableSummary,
  type TableStructure,
  SQL_COLUMN_TYPES
} from './types'

interface Props {
  engine: DbEngine
  tableName: string
  allTables: TableSummary[]
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>
  onStructureChanged: (renamedTo?: string) => void
  onError: (msg: string) => void
  onSuccess: (msg: string) => void
}

const FK_RULES = ['CASCADE', 'SET NULL', 'RESTRICT', 'NO ACTION']

export function StructureDesigner({
  engine,
  tableName,
  allTables,
  apiFetch,
  onStructureChanged,
  onError,
  onSuccess
}: Props) {
  const isSql = engine !== 'mongodb'
  const [structure, setStructure] = useState<TableStructure | null>(null)
  const [loading, setLoading] = useState(false)
  const [busyAction, setBusyAction] = useState(false)

  // Add column state
  const [addColOpen, setAddColOpen] = useState(false)
  const [newColName, setNewColName] = useState('')
  const [newColType, setNewColType] = useState<string>('VARCHAR')
  const [newColNullable, setNewColNullable] = useState(true)
  const [newColDefault, setNewColDefault] = useState('')

  // Modify/rename column state
  const [editingCol, setEditingCol] = useState<string | null>(null)
  const [editColName, setEditColName] = useState('')
  const [editColType, setEditColType] = useState('VARCHAR')
  const [editColNullable, setEditColNullable] = useState(true)

  // Add Index state
  const [addIdxOpen, setAddIdxOpen] = useState(false)
  const [idxName, setIdxName] = useState('')
  const [idxCols, setIdxCols] = useState<string[]>([])
  const [idxUnique, setIdxUnique] = useState(false)

  // Add FK state
  const [addFkOpen, setAddFkOpen] = useState(false)
  const [fkCol, setFkCol] = useState('')
  const [fkRefTable, setFkRefTable] = useState('')
  const [fkRefCol, setFkRefCol] = useState('')
  const [fkOnDelete, setFkOnDelete] = useState('CASCADE')

  // Table rename & truncate state
  const [renameMode, setRenameMode] = useState(false)
  const [renameTarget, setRenameTarget] = useState(tableName)
  const [truncateConfirm, setTruncateConfirm] = useState(false)

  const loadStructure = useCallback(async () => {
    setLoading(true)
    try {
      const data = await apiFetch<{ structure?: TableStructure } & TableStructure>(
        `/tables/${encodeURIComponent(tableName)}/structure`
      )
      setStructure({
        table: data.table,
        columns: data.columns || [],
        indexes: data.indexes || [],
        foreignKeys: data.foreignKeys || []
      })
    } catch (err) {
      onError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [apiFetch, onError, tableName])

  useEffect(() => {
    setRenameTarget(tableName)
    setRenameMode(false)
    setTruncateConfirm(false)
    setEditingCol(null)
    setAddColOpen(false)
    setAddIdxOpen(false)
    setAddFkOpen(false)
    loadStructure()
  }, [tableName, loadStructure])

  const runAlter = async (body: Record<string, unknown>, renameNext?: string) => {
    setBusyAction(true)
    onError('')
    try {
      const res = await apiFetch<{ message?: string; newName?: string }>(
        `/tables/${encodeURIComponent(tableName)}/alter`,
        {
          method: 'POST',
          body: JSON.stringify(body)
        }
      )
      onSuccess(res.message || 'ปรับปรุงโครงสร้างสำเร็จ')
      await loadStructure()
      onStructureChanged(renameNext || res.newName)
    } catch (err) {
      onError((err as Error).message)
    } finally {
      setBusyAction(false)
    }
  }

  const handleAddColumn = async (e: React.FormEvent) => {
    e.preventDefault()
    await runAlter({
      action: 'addColumn',
      name: newColName.trim(),
      type: newColType,
      nullable: newColNullable,
      defaultValue: newColDefault.trim()
    })
    setNewColName('')
    setNewColDefault('')
    setAddColOpen(false)
  }

  const handleSaveColumnEdit = async (origName: string) => {
    if (editColName.trim() && editColName.trim() !== origName) {
      await runAlter({ action: 'renameColumn', oldName: origName, newName: editColName.trim() })
    }
    await runAlter({
      action: 'modifyColumn',
      name: editColName.trim() || origName,
      type: editColType,
      nullable: editColNullable
    })
    setEditingCol(null)
  }

  const handleAddIndex = async (e: React.FormEvent) => {
    e.preventDefault()
    await runAlter({
      action: 'addIndex',
      indexName: idxName.trim() || undefined,
      columns: idxCols,
      unique: idxUnique
    })
    setIdxName('')
    setIdxCols([])
    setIdxUnique(false)
    setAddIdxOpen(false)
  }

  const handleAddFk = async (e: React.FormEvent) => {
    e.preventDefault()
    await runAlter({
      action: 'addForeignKey',
      column: fkCol,
      refTable: fkRefTable,
      refColumn: fkRefCol,
      onDelete: fkOnDelete,
      onUpdate: 'CASCADE'
    })
    setAddFkOpen(false)
  }

  const refTableCols = allTables.find(t => t.name === fkRefTable)?.columns || []

  if (loading && !structure) {
    return (
      <div className="flex items-center justify-center p-12 text-xs text-zinc-400">
        <RefreshCw className="h-4 w-4 animate-spin mr-2" />
        กำลังโหลดโครงสร้างตาราง...
      </div>
    )
  }

  const columns = structure?.columns || []
  const indexes = structure?.indexes || []
  const foreignKeys = structure?.foreignKeys || []

  return (
    <div className="p-4 space-y-6 text-xs overflow-y-auto flex-1">
      {/* Top Bar: Table Operations */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono font-semibold text-sm text-zinc-900 dark:text-zinc-100">
            {tableName}
          </span>
          {!renameMode ? (
            <button
              type="button"
              onClick={() => {
                setRenameTarget(tableName)
                setRenameMode(true)
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <Edit3 className="h-3 w-3" />
              เปลี่ยนชื่อ
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5">
              <Input
                value={renameTarget}
                onChange={e => setRenameTarget(e.target.value)}
                className="h-7 w-40 font-mono text-xs"
                placeholder="ชื่อใหม่"
              />
              <Button
                type="button"
                size="sm"
                disabled={busyAction || !renameTarget.trim()}
                onClick={() => runAlter({ action: 'renameTable', newName: renameTarget.trim() }, renameTarget.trim())}
                className="h-7 px-2 text-xs cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setRenameMode(false)}
                className="h-7 px-2 text-xs cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadStructure}
            disabled={loading}
            className="h-7 px-2.5 text-[11px] border-zinc-200 dark:border-zinc-800 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 mr-1 ${loading ? 'animate-spin' : ''}`} />
            รีเฟรช
          </Button>

          {!truncateConfirm ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setTruncateConfirm(true)}
              className="h-7 px-2.5 text-[11px] border-zinc-200 dark:border-zinc-800 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
            >
              <Eraser className="h-3 w-3 mr-1" />
              ล้างข้อมูลในตาราง (Truncate)
            </Button>
          ) : (
            <div className="inline-flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                disabled={busyAction}
                onClick={async () => {
                  await runAlter({ action: 'truncateTable' })
                  setTruncateConfirm(false)
                }}
                className="h-7 px-2.5 text-[11px] bg-red-600 hover:bg-red-700 text-white cursor-pointer"
              >
                ยืนยันล้างข้อมูลทั้งหมด
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setTruncateConfirm(false)}
                className="h-7 px-2 text-[11px] cursor-pointer"
              >
                ยกเลิก
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* RESPONSIVE 2-COLUMN SCHEMA BODY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (7/12): COLUMNS */}
        <div className="lg:col-span-7 space-y-3 min-w-0">
          <div className="flex items-center justify-between">
            <div className="font-medium text-zinc-900 dark:text-zinc-100">
              {isSql ? `คอลัมน์ทั้งหมด (${columns.length})` : `ฟิลด์ที่ตรวจพบจากข้อมูล (${columns.length})`}
            </div>
            {isSql && (
              <Button
                type="button"
                size="sm"
                onClick={() => setAddColOpen(v => !v)}
                className="h-7 px-2.5 text-[11px] cursor-pointer"
              >
                <Plus className="h-3 w-3 mr-1" />
                เพิ่มคอลัมน์
              </Button>
            )}
          </div>

          {isSql && addColOpen && (
            <form
              onSubmit={handleAddColumn}
              className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-end"
            >
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500">ชื่อคอลัมน์</span>
                <Input
                  value={newColName}
                  onChange={e => setNewColName(e.target.value)}
                  placeholder="humidity"
                  className="h-8 font-mono text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500">ชนิดข้อมูล</span>
                <select
                  value={newColType}
                  onChange={e => setNewColType(e.target.value)}
                  className="w-full h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-mono"
                >
                  {SQL_COLUMN_TYPES.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500">Default (ถ้ามี)</span>
                <Input
                  value={newColDefault}
                  onChange={e => setNewColDefault(e.target.value)}
                  placeholder="NULL หรือ 0"
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-300 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={newColNullable}
                    onChange={e => setNewColNullable(e.target.checked)}
                  />
                  <span>NULL ได้</span>
                </label>
                <div className="flex items-center gap-1">
                  <Button type="submit" size="sm" disabled={busyAction} className="h-8 px-3 text-xs cursor-pointer">
                    บันทึก
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setAddColOpen(false)}
                    className="h-8 px-2 text-xs cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </form>
          )}

        <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 text-[11px] text-zinc-500">
                <th className="px-3 py-2 font-medium">ชื่อ</th>
                <th className="px-3 py-2 font-medium">ชนิดข้อมูล</th>
                <th className="px-3 py-2 font-medium">Nullable</th>
                <th className="px-3 py-2 font-medium">Key / Extra</th>
                <th className="px-3 py-2 font-medium">Default</th>
                {isSql && <th className="px-3 py-2 font-medium text-right w-24">จัดการ</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {columns.map(col => {
                const isEditing = editingCol === col.name
                return (
                  <tr key={col.name} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="px-3 py-2 font-mono text-zinc-900 dark:text-zinc-100">
                      {isEditing ? (
                        <Input
                          value={editColName}
                          onChange={e => setEditColName(e.target.value)}
                          className="h-7 font-mono text-xs w-36"
                        />
                      ) : (
                        col.name
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-zinc-600 dark:text-zinc-300">
                      {isEditing ? (
                        <select
                          value={editColType}
                          onChange={e => setEditColType(e.target.value)}
                          className="h-7 px-1.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono text-xs"
                        >
                          {SQL_COLUMN_TYPES.map(t => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      ) : (
                        col.type
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {isEditing ? (
                        <input
                          type="checkbox"
                          checked={editColNullable}
                          onChange={e => setEditColNullable(e.target.checked)}
                        />
                      ) : (
                        <span className="text-zinc-500">{col.nullable ? 'YES' : 'NO'}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-zinc-500">
                      {[col.primaryKey ? 'PRI' : '', col.autoIncrement ? 'AUTO' : ''].filter(Boolean).join(' · ') || '-'}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-zinc-500">
                      {col.defaultValue ?? 'NULL'}
                    </td>
                    {isSql && (
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleSaveColumnEdit(col.name)}
                              disabled={busyAction}
                              className="p-1 text-emerald-600 hover:opacity-80 cursor-pointer"
                              aria-label="บันทึก"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCol(null)}
                              className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                              aria-label="ยกเลิก"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                const upper = col.type.toUpperCase()
                                const matched = SQL_COLUMN_TYPES.find(t => upper.includes(t)) || 'VARCHAR'
                                setEditingCol(col.name)
                                setEditColName(col.name)
                                setEditColType(matched)
                                setEditColNullable(col.nullable !== false)
                              }}
                              className="p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                              aria-label="แก้ไขคอลัมน์"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            {!col.primaryKey && columns.length > 1 && (
                              <button
                                type="button"
                                onClick={() => runAlter({ action: 'dropColumn', name: col.name })}
                                disabled={busyAction}
                                className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer"
                                aria-label="ลบคอลัมน์"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* RIGHT COLUMN (5/12): INDEXES + FOREIGN KEYS */}
      <div className="lg:col-span-5 space-y-5 min-w-0">
      {/* SECTION 2: INDEXES */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="font-medium text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-1.5">
            <KeyRound className="h-3.5 w-3.5 text-zinc-500" />
            <span>ดัชนี / Indexes ({indexes.length})</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setIdxCols(columns[0]?.name ? [columns[0].name] : [])
              setAddIdxOpen(v => !v)
            }}
            className="h-7 px-2.5 text-[11px] border-zinc-200 dark:border-zinc-800 cursor-pointer"
          >
            <Plus className="h-3 w-3 mr-1" />
            สร้าง Index
          </Button>
        </div>

        {addIdxOpen && (
          <form
            onSubmit={handleAddIndex}
            className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200 dark:border-zinc-800 space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500">ชื่อ Index (เว้นว่างให้ตั้งอัตโนมัติ)</span>
                <Input
                  value={idxName}
                  onChange={e => setIdxName(e.target.value)}
                  placeholder={`idx_${tableName}_col`}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="flex items-end gap-4 pb-1">
                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={idxUnique}
                    onChange={e => setIdxUnique(e.target.checked)}
                  />
                  <span>UNIQUE Index (ห้ามค่าซ้ำ)</span>
                </label>
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[11px] text-zinc-500">เลือกคอลัมน์ / ฟิลด์ที่ใช้สร้าง Index</span>
              <div className="flex flex-wrap gap-1.5">
                {columns.map(col => {
                  const selected = idxCols.includes(col.name)
                  return (
                    <button
                      key={col.name}
                      type="button"
                      onClick={() =>
                        setIdxCols(prev =>
                          prev.includes(col.name) ? prev.filter(c => c !== col.name) : [...prev, col.name]
                        )
                      }
                      className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${
                        selected
                          ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {col.name}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="flex justify-end gap-1.5">
              <Button type="button" variant="ghost" size="sm" onClick={() => setAddIdxOpen(false)} className="h-7 text-xs cursor-pointer">
                ยกเลิก
              </Button>
              <Button type="submit" size="sm" disabled={busyAction || idxCols.length === 0} className="h-7 text-xs cursor-pointer">
                บันทึก Index
              </Button>
            </div>
          </form>
        )}

        <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 text-[11px] text-zinc-500">
                <th className="px-3 py-2 font-medium">ชื่อ Index</th>
                <th className="px-3 py-2 font-medium">คอลัมน์</th>
                <th className="px-3 py-2 font-medium">ประเภท</th>
                <th className="px-3 py-2 font-medium text-right w-16">ลบ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {indexes.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-center text-zinc-400">
                    ไม่มี Index เพิ่มเติม
                  </td>
                </tr>
              ) : (
                indexes.map(idx => (
                  <tr key={idx.name}>
                    <td className="px-3 py-2 font-mono text-zinc-900 dark:text-zinc-100">{idx.name}</td>
                    <td className="px-3 py-2 font-mono text-zinc-600 dark:text-zinc-300">
                      {idx.columns.join(', ')}
                    </td>
                    <td className="px-3 py-2 text-zinc-500 font-mono text-[11px]">
                      {[idx.primary ? 'PRIMARY' : idx.unique ? 'UNIQUE' : 'INDEX', idx.type].join(' · ')}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {!idx.primary && (
                        <button
                          type="button"
                          onClick={() => runAlter({ action: 'dropIndex', indexName: idx.name })}
                          disabled={busyAction}
                          className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer"
                          aria-label="ลบ Index"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 3: FOREIGN KEYS (SQL ONLY) */}
      {isSql && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="font-medium text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-1.5">
              <Link2 className="h-3.5 w-3.5 text-zinc-500" />
              <span>ความสัมพันธ์ Foreign Keys ({foreignKeys.length})</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={allTables.length < 1}
              onClick={() => {
                const defaultCol = columns[0]?.name || ''
                const otherTbl = allTables.find(t => t.name !== tableName) || allTables[0]
                setFkCol(defaultCol)
                setFkRefTable(otherTbl?.name || '')
                setFkRefCol(otherTbl?.columns?.[0]?.name || 'id')
                setAddFkOpen(v => !v)
              }}
              className="h-7 px-2.5 text-[11px] border-zinc-200 dark:border-zinc-800 cursor-pointer"
            >
              <Plus className="h-3 w-3 mr-1" />
              เชื่อม Foreign Key
            </Button>
          </div>

          {addFkOpen && (
            <form
              onSubmit={handleAddFk}
              className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end"
            >
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500">คอลัมน์ในตารางนี้</span>
                <select
                  value={fkCol}
                  onChange={e => setFkCol(e.target.value)}
                  className="w-full h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-mono"
                >
                  {columns.map(c => (
                    <option key={c.name} value={c.name}>{c.name} ({c.type})</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500">อ้างอิงตาราง</span>
                <select
                  value={fkRefTable}
                  onChange={e => {
                    const nextTbl = e.target.value
                    setFkRefTable(nextTbl)
                    const nextCols = allTables.find(t => t.name === nextTbl)?.columns || []
                    setFkRefCol(nextCols.find(c => c.primaryKey)?.name || nextCols[0]?.name || '')
                  }}
                  className="w-full h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-mono"
                >
                  {allTables.map(t => (
                    <option key={t.name} value={t.name}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500">คอลัมน์อ้างอิง</span>
                <select
                  value={fkRefCol}
                  onChange={e => setFkRefCol(e.target.value)}
                  className="w-full h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-mono"
                >
                  {refTableCols.map(c => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end gap-2">
                <div className="flex-1 space-y-1">
                  <span className="text-[11px] text-zinc-500">ON DELETE</span>
                  <select
                    value={fkOnDelete}
                    onChange={e => setFkOnDelete(e.target.value)}
                    className="w-full h-8 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-mono"
                  >
                    {FK_RULES.map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => setAddFkOpen(false)} className="h-8 px-2 text-xs cursor-pointer">
                  <X className="h-3.5 w-3.5" />
                </Button>
                <Button type="submit" size="sm" disabled={busyAction} className="h-8 px-3 text-xs cursor-pointer">
                  เชื่อม
                </Button>
              </div>
            </form>
          )}

          <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 text-[11px] text-zinc-500">
                  <th className="px-3 py-2 font-medium">Constraint</th>
                  <th className="px-3 py-2 font-medium">คอลัมน์</th>
                  <th className="px-3 py-2 font-medium">อ้างอิงไปที่</th>
                  <th className="px-3 py-2 font-medium">กฎ ON DELETE / UPDATE</th>
                  <th className="px-3 py-2 font-medium text-right w-16">ลบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {foreignKeys.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-zinc-400">
                      ยังไม่มี Foreign Key ในตารางนี้
                    </td>
                  </tr>
                ) : (
                  foreignKeys.map(fk => (
                    <tr key={`${fk.constraintName}-${fk.column}`}>
                      <td className="px-3 py-2 font-mono text-zinc-900 dark:text-zinc-100">{fk.constraintName}</td>
                      <td className="px-3 py-2 font-mono text-zinc-700 dark:text-zinc-300">{fk.column}</td>
                      <td className="px-3 py-2 font-mono text-zinc-700 dark:text-zinc-300">
                        {fk.refTable}.{fk.refColumn}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-zinc-500">
                        {fk.onDelete} / {fk.onUpdate}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => runAlter({ action: 'dropForeignKey', constraintName: fk.constraintName })}
                          disabled={busyAction}
                          className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer"
                          aria-label="ลบ Foreign Key"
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
        </div>
      )}
      </div>
      </div>
    </div>
  )
}
