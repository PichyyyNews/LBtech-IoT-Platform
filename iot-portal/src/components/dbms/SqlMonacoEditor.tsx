import React, { useState, useEffect, useRef } from 'react'
import Editor, { type OnMount } from '@monaco-editor/react'
import { format as formatSql } from 'sql-formatter'
import {
  Play,
  RefreshCw,
  Wand2,
  Bookmark,
  History,
  Trash2,
  Download,
  Gauge,
  Check,
  AlertTriangle,
  Plus
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  type DbEngine,
  type TableSummary,
  type MultiQueryResponse,
  type SavedQueryItem,
  type QueryHistoryItem,
  formatCellValue,
  downloadTextFile
} from './types'

interface Props {
  engine: DbEngine
  resolvedTheme: 'light' | 'dark'
  tables: TableSummary[]
  queryText: string
  onChangeQuery: (val: string) => void
  presets: { label: string; query: string }[]
  queryLoading: boolean
  queryResult: MultiQueryResponse | null
  savedQueries: SavedQueryItem[]
  queryHistory: QueryHistoryItem[]
  onExecute: (sqlToRun: string, explain?: boolean) => void
  onSaveQuery: (name: string, query: string) => Promise<void>
  onDeleteSavedQuery: (id: string) => Promise<void>
  onClearHistory: () => Promise<void>
}

export function SqlMonacoEditor({
  engine,
  resolvedTheme,
  tables,
  queryText,
  onChangeQuery,
  presets,
  queryLoading,
  queryResult,
  savedQueries,
  queryHistory,
  onExecute,
  onSaveQuery,
  onDeleteSavedQuery,
  onClearHistory
}: Props) {
  const isSql = engine !== 'mongodb'
  const editorRef = useRef<any>(null)
  const monacoRef = useRef<any>(null)
  const tablesRef = useRef<TableSummary[]>(tables)
  const engineRef = useRef<DbEngine>(engine)
  const onExecuteRef = useRef(onExecute)
  const providerRef = useRef<{ dispose: () => void } | null>(null)

  const [hasSelection, setHasSelection] = useState(false)
  const [resultView, setResultView] = useState<'table' | 'json'>('table')
  const [selectedStmtIdx, setSelectedStmtIdx] = useState(0)
  const [sideDrawer, setSideDrawer] = useState<'none' | 'saved' | 'history'>('none')
  const [saveName, setSaveName] = useState('')
  const [saveOpen, setSaveOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  tablesRef.current = tables
  engineRef.current = engine
  onExecuteRef.current = onExecute

  useEffect(() => {
    setSelectedStmtIdx(0)
    if (queryResult?.results && queryResult.results.length > 0) {
      // Auto-select error statement if failed, else last statement with columns or last statement
      const errIdx = queryResult.results.findIndex(r => !r.ok)
      if (errIdx >= 0) {
        setSelectedStmtIdx(errIdx)
      } else {
        const lastWithCols = [...queryResult.results]
          .reverse()
          .findIndex(r => r.columns && r.columns.length > 0)
        setSelectedStmtIdx(
          lastWithCols >= 0 ? queryResult.results.length - 1 - lastWithCols : queryResult.results.length - 1
        )
      }
    }
  }, [queryResult])

  useEffect(() => {
    if (monacoRef.current) {
      monacoRef.current.editor.setTheme(resolvedTheme === 'dark' ? 'lbtech-dark' : 'lbtech-light')
    }
  }, [resolvedTheme])

  useEffect(() => {
    return () => {
      providerRef.current?.dispose()
    }
  }, [])

  const registerAutocomplete = (monaco: any) => {
    providerRef.current?.dispose()
    const langId = isSql ? 'sql' : 'javascript'
    const sqlKeywords = [
      'SELECT', 'FROM', 'WHERE', 'ORDER BY', 'GROUP BY', 'HAVING', 'LIMIT', 'OFFSET',
      'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM', 'CREATE TABLE',
      'ALTER TABLE', 'ADD COLUMN', 'DROP TABLE', 'JOIN', 'LEFT JOIN', 'INNER JOIN', 'ON',
      'COUNT(*)', 'AVG(', 'SUM(', 'MAX(', 'MIN(', 'DISTINCT', 'AS', 'AND', 'OR', 'NOT NULL', 'EXPLAIN'
    ]

    providerRef.current = monaco.languages.registerCompletionItemProvider(langId, {
      triggerCharacters: ['.', ' '],
      provideCompletionItems: (model: any, position: any) => {
        const word = model.getWordUntilPosition(position)
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn
        }
        const linePrefix = model.getValueInRange({
          startLineNumber: position.lineNumber,
          startColumn: 1,
          endLineNumber: position.lineNumber,
          endColumn: position.column
        })

        const suggestions: any[] = []
        const liveTables = tablesRef.current || []

        if (engineRef.current === 'mongodb') {
          for (const tbl of liveTables) {
            suggestions.push({
              label: `db.${tbl.name}.find({})`,
              kind: monaco.languages.CompletionItemKind.Snippet,
              insertText: `db.${tbl.name}.find({})`,
              detail: `Collection (${tbl.rows} docs)`,
              range
            })
            suggestions.push({
              label: `db.${tbl.name}.insertOne({})`,
              kind: monaco.languages.CompletionItemKind.Snippet,
              insertText: `db.${tbl.name}.insertOne({ })`,
              detail: 'Insert document',
              range
            })
            suggestions.push({
              label: `db.${tbl.name}.aggregate([])`,
              kind: monaco.languages.CompletionItemKind.Snippet,
              insertText: `db.${tbl.name}.aggregate([\n  { "$match": {} }\n])`,
              detail: 'Aggregation pipeline',
              range
            })
          }
          return { suggestions }
        }

        // Check if typing `tableName.`
        const dotMatch = linePrefix.match(/([a-zA-Z_][a-zA-Z0-9_]*)\.$/)
        if (dotMatch) {
          const targetTbl = liveTables.find(t => t.name === dotMatch[1])
          if (targetTbl) {
            for (const c of targetTbl.columns) {
              suggestions.push({
                label: c.name,
                kind: monaco.languages.CompletionItemKind.Field,
                insertText: c.name,
                detail: `${c.type}${c.primaryKey ? ' PK' : ''}`,
                range
              })
            }
            return { suggestions }
          }
        }

        for (const tbl of liveTables) {
          suggestions.push({
            label: tbl.name,
            kind: monaco.languages.CompletionItemKind.Class,
            insertText: tbl.name,
            detail: `Table (${tbl.rows} rows)`,
            range
          })
          for (const c of tbl.columns) {
            suggestions.push({
              label: `${c.name} (${tbl.name})`,
              kind: monaco.languages.CompletionItemKind.Field,
              insertText: c.name,
              detail: `${tbl.name}.${c.name} · ${c.type}`,
              range
            })
          }
        }

        for (const kw of sqlKeywords) {
          suggestions.push({
            label: kw,
            kind: monaco.languages.CompletionItemKind.Keyword,
            insertText: kw,
            range
          })
        }
        return { suggestions }
      }
    })
  }

  const getSelectedOrFullText = (): string => {
    const ed = editorRef.current
    if (ed) {
      const sel = ed.getSelection()
      if (sel && !sel.isEmpty()) {
        const selected = ed.getModel()?.getValueInRange(sel)
        if (selected && selected.trim()) return selected
      }
    }
    return queryText
  }

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor
    monacoRef.current = monaco

    monaco.editor.defineTheme('lbtech-light', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '71717a', fontStyle: 'italic' },
        { token: 'keyword', foreground: '09090b', fontStyle: 'bold' },
        { token: 'string', foreground: '047857' },
        { token: 'number', foreground: 'b45309' }
      ],
      colors: {
        'editor.background': '#ffffff',
        'editor.foreground': '#18181b',
        'editor.lineHighlightBackground': '#f4f4f5',
        'editorLineNumber.foreground': '#a1a1aa',
        'editorLineNumber.activeForeground': '#18181b',
        'editorGutter.background': '#ffffff'
      }
    })

    monaco.editor.defineTheme('lbtech-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '71717a', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'f4f4f5', fontStyle: 'bold' },
        { token: 'string', foreground: '34d399' },
        { token: 'number', foreground: 'fbbf24' }
      ],
      colors: {
        'editor.background': '#121214',
        'editor.foreground': '#f4f4f5',
        'editor.lineHighlightBackground': '#18181b',
        'editorLineNumber.foreground': '#52525b',
        'editorLineNumber.activeForeground': '#a1a1aa',
        'editorGutter.background': '#121214'
      }
    })

    monaco.editor.setTheme(resolvedTheme === 'dark' ? 'lbtech-dark' : 'lbtech-light')
    registerAutocomplete(monaco)

    editor.onDidChangeCursorSelection(() => {
      const sel = editor.getSelection()
      const txt = sel && !sel.isEmpty() ? editor.getModel()?.getValueInRange(sel) : ''
      setHasSelection(Boolean(txt && txt.trim()))
    })

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      const sel = editor.getSelection()
      const selected = sel && !sel.isEmpty() ? editor.getModel()?.getValueInRange(sel) : ''
      const toRun = selected && selected.trim() ? selected : editor.getValue()
      onExecuteRef.current(toRun, false)
    })
  }

  const handleFormat = () => {
    try {
      if (isSql) {
        const formatted = formatSql(queryText, {
          language: engine === 'mysql' ? 'mysql' : 'postgresql',
          tabWidth: 2,
          keywordCase: 'upper'
        })
        onChangeQuery(formatted)
      } else {
        const trimmed = queryText.trim()
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          onChangeQuery(JSON.stringify(JSON.parse(trimmed), null, 2))
        }
      }
    } catch {
      // Keep original query on unformattable draft
    }
  }

  const handleSaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!queryText.trim()) return
    setSaving(true)
    try {
      await onSaveQuery(saveName.trim() || 'Query ใหม่', queryText)
      setSaveName('')
      setSaveOpen(false)
      setSideDrawer('saved')
    } finally {
      setSaving(false)
    }
  }

  const stmtList = queryResult?.results || (queryResult ? [{
    index: 1,
    sql: queryText,
    ok: queryResult.ok !== false,
    columns: queryResult.columns,
    rows: queryResult.rows,
    rowCount: queryResult.rowCount,
    affectedRows: queryResult.affectedRows,
    truncated: queryResult.truncated,
    durationMs: queryResult.durationMs,
    message: queryResult.message,
    error: queryResult.error
  }] : [])

  const activeStmt = stmtList[selectedStmtIdx] || stmtList[0] || null

  const exportResultCsv = () => {
    if (!activeStmt || activeStmt.columns.length === 0) return
    const esc = (v: unknown) => {
      const s = formatCellValue(v)
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const header = activeStmt.columns.map(esc).join(',')
    const lines = activeStmt.rows.map(r => activeStmt.columns.map(c => esc(r[c])).join(','))
    downloadTextFile(`query_result_${engine}.csv`, '\uFEFF' + [header, ...lines].join('\r\n'), 'text/csv; charset=utf-8')
  }

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0">
      {/* Main Editor + Result Area */}
      <div className="flex-1 min-w-0 p-3.5 space-y-3 flex flex-col">
        {/* Top Preset & Tool Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-zinc-400 mr-0.5">ตัวอย่าง:</span>
            {presets.map(p => (
              <button
                key={p.label}
                type="button"
                onClick={() => onChangeQuery(p.query)}
                className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleFormat}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              title="จัดรูปแบบโค้ด"
            >
              <Wand2 className="h-3 w-3" />
              <span>Format</span>
            </button>
            <button
              type="button"
              onClick={() => onExecute(getSelectedOrFullText(), true)}
              disabled={queryLoading || !queryText.trim()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
              title="วิเคราะห์ Query Plan (EXPLAIN)"
            >
              <Gauge className="h-3 w-3" />
              <span>EXPLAIN</span>
            </button>
            <button
              type="button"
              onClick={() => setSaveOpen(v => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>บันทึก</span>
            </button>
            <button
              type="button"
              onClick={() => setSideDrawer(d => (d === 'saved' ? 'none' : 'saved'))}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] cursor-pointer ${
                sideDrawer === 'saved'
                  ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Bookmark className="h-3 w-3" />
              <span>ที่บันทึก ({savedQueries.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSideDrawer(d => (d === 'history' ? 'none' : 'history'))}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] cursor-pointer ${
                sideDrawer === 'history'
                  ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <History className="h-3 w-3" />
              <span>ประวัติ ({queryHistory.length})</span>
            </button>
          </div>
        </div>

        {/* Inline Save Query Prompt */}
        {saveOpen && (
          <form
            onSubmit={handleSaveSubmit}
            className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200 dark:border-zinc-800 flex items-center gap-2"
          >
            <Input
              value={saveName}
              onChange={e => setSaveName(e.target.value)}
              placeholder="ตั้งชื่อ Query เช่น ดึงค่า temp ย้อนหลัง"
              className="h-8 text-xs flex-1"
              required
            />
            <Button type="submit" size="sm" disabled={saving} className="h-8 text-xs cursor-pointer">
              บันทึก
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setSaveOpen(false)} className="h-8 text-xs cursor-pointer">
              ยกเลิก
            </Button>
          </form>
        )}

        {/* Monaco Code Editor */}
        <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
          <Editor
            height="220px"
            language={isSql ? 'sql' : 'javascript'}
            value={queryText}
            onChange={v => onChangeQuery(v ?? '')}
            onMount={handleMount}
            theme={resolvedTheme === 'dark' ? 'lbtech-dark' : 'lbtech-light'}
            options={{
              minimap: { enabled: false },
              fontSize: 13,
              lineHeight: 20,
              scrollBeyondLastLine: false,
              automaticLayout: true,
              wordWrap: 'on',
              padding: { top: 10, bottom: 10 },
              suggestOnTriggerCharacters: true,
              quickSuggestions: true,
              tabSize: 2
            }}
          />
        </div>

        {/* Run Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-zinc-400">
            Ctrl/Cmd + Enter เพื่อรัน{hasSelection ? ' (เฉพาะส่วนที่เลือก)' : 'ทั้งหมด'} · รองรับหลายคำสั่งคั่นด้วย ; และ Autocomplete ชื่อตาราง/คอลัมน์
          </span>
          <div className="flex items-center gap-2">
            {hasSelection && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={queryLoading}
                onClick={() => onExecute(getSelectedOrFullText(), false)}
                className="h-8 px-3 text-xs border-zinc-200 dark:border-zinc-800 cursor-pointer"
              >
                <Play className="h-3 w-3 mr-1" />
                รันส่วนที่เลือก
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={queryLoading || !queryText.trim()}
              onClick={() => onExecute(queryText, false)}
              className="h-8 px-3.5 text-xs cursor-pointer"
            >
              {queryLoading ? (
                <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 mr-1.5" />
              )}
              รันคำสั่งทั้งหมด
            </Button>
          </div>
        </div>

        {/* Multi-Statement Result Area */}
        {queryResult && (
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden flex-1 flex flex-col min-h-[220px]">
            {/* Statement Selector Pills if > 1 */}
            {stmtList.length > 1 && (
              <div className="px-3 py-1.5 bg-zinc-50 dark:bg-zinc-950/70 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-1.5 overflow-x-auto">
                <span className="text-[11px] text-zinc-400 shrink-0">คำสั่ง:</span>
                {stmtList.map((st, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedStmtIdx(idx)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono shrink-0 cursor-pointer ${
                      idx === selectedStmtIdx
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-medium'
                        : st.ok
                        ? 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                        : 'bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {st.ok ? <Check className="h-3 w-3 text-emerald-500" /> : <AlertTriangle className="h-3 w-3 text-red-500" />}
                    <span>#{st.index} ({st.durationMs}ms)</span>
                  </button>
                ))}
              </div>
            )}

            {activeStmt && (
              <>
                <div className="px-3 py-2 bg-zinc-50 dark:bg-zinc-950/60 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={activeStmt.ok ? 'text-zinc-700 dark:text-zinc-300' : 'text-red-600 dark:text-red-400 font-medium'}>
                      {activeStmt.message}
                    </span>
                    <span className="text-[11px] text-zinc-400 font-mono shrink-0">
                      ({activeStmt.durationMs} ms)
                    </span>
                  </div>
                  {activeStmt.rows.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={exportResultCsv}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <Download className="h-3 w-3" />
                        <span>CSV</span>
                      </button>
                      <div className="inline-flex rounded border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setResultView('table')}
                          className={`px-2 py-0.5 text-[11px] cursor-pointer ${
                            resultView === 'table'
                              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                              : 'text-zinc-500'
                          }`}
                        >
                          ตาราง
                        </button>
                        <button
                          type="button"
                          onClick={() => setResultView('json')}
                          className={`px-2 py-0.5 text-[11px] cursor-pointer ${
                            resultView === 'json'
                              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                              : 'text-zinc-500'
                          }`}
                        >
                          JSON
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {activeStmt.error ? (
                  <div className="p-4 text-xs font-mono text-red-600 dark:text-red-400 whitespace-pre-wrap">
                    {activeStmt.error}
                  </div>
                ) : activeStmt.rows.length > 0 ? (
                  resultView === 'table' ? (
                    <div className="overflow-auto max-h-80 flex-1">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900 sticky top-0">
                            {activeStmt.columns.map(c => (
                              <th key={c} className="px-3 py-1.5 font-mono font-medium text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                                {c}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                          {activeStmt.rows.map((row, idx) => (
                            <tr key={idx} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                              {activeStmt.columns.map(col => (
                                <td
                                  key={col}
                                  className="px-3 py-1.5 font-mono text-[11px] text-zinc-800 dark:text-zinc-200 max-w-[300px] truncate"
                                  title={formatCellValue(row[col])}
                                >
                                  {row[col] === null || row[col] === undefined ? (
                                    <span className="text-zinc-400">NULL</span>
                                  ) : (
                                    formatCellValue(row[col])
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <pre className="p-3 text-[11px] font-mono text-zinc-800 dark:text-zinc-200 overflow-auto max-h-80">
                      {JSON.stringify(activeStmt.rows, null, 2)}
                    </pre>
                  )
                ) : null}
              </>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Saved Queries & History Drawer */}
      {sideDrawer !== 'none' && (
        <div className="w-full lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/40 flex flex-col">
          <div className="px-3 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              {sideDrawer === 'saved' ? 'คำสั่งที่บันทึกไว้' : 'ประวัติการรันล่าสุด'}
            </span>
            {sideDrawer === 'history' && queryHistory.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="text-[11px] text-zinc-400 hover:text-red-600 cursor-pointer"
              >
                ล้างประวัติ
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5 max-h-[520px]">
            {sideDrawer === 'saved' ? (
              savedQueries.length === 0 ? (
                <div className="text-center py-8 text-xs text-zinc-400">
                  ยังไม่มีคำสั่งที่บันทึกไว้
                </div>
              ) : (
                savedQueries.map(item => (
                  <div
                    key={item.id}
                    className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1 group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onChangeQuery(item.query)}
                        className="text-xs font-medium text-zinc-900 dark:text-zinc-100 hover:underline truncate text-left flex-1 cursor-pointer"
                      >
                        {item.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedQuery(item.id)}
                        className="text-zinc-400 hover:text-red-600 opacity-70 group-hover:opacity-100 cursor-pointer"
                        aria-label="ลบคำสั่งที่บันทึก"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <pre
                      onClick={() => onChangeQuery(item.query)}
                      className="text-[10px] font-mono text-zinc-500 truncate cursor-pointer"
                    >
                      {item.query}
                    </pre>
                  </div>
                ))
              )
            ) : queryHistory.length === 0 ? (
              <div className="text-center py-8 text-xs text-zinc-400">
                ยังไม่มีประวัติการรันคำสั่ง
              </div>
            ) : (
              queryHistory.map(h => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onChangeQuery(h.query)}
                  className="w-full text-left p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 space-y-1 cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[10px] text-zinc-400">
                    <span className={h.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}>
                      {h.ok ? 'OK' : 'ERROR'} · {h.durationMs}ms
                    </span>
                    <span>{new Date(h.ranAt).toLocaleTimeString('th-TH')}</span>
                  </div>
                  <div className="font-mono text-[11px] text-zinc-800 dark:text-zinc-200 line-clamp-2 break-all">
                    {h.query}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
