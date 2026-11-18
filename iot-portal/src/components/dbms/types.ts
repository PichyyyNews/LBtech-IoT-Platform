export type DbEngine = 'mysql' | 'postgres' | 'mongodb'

export interface StudentSessionLike {
  studentId: string
  token: string
  fullName?: string
}

export interface ProvisionedDbRecord {
  studentId: string
  engine: DbEngine
  dbName: string
  username: string
  password: string
  internalHost: string
  externalHost: string
  directHost: string
  port: number
  internalUri: string
  externalUri: string
  createdAt?: string
  updatedAt?: string
}

export interface ColumnDef {
  name: string
  type: string
  nullable?: boolean
  primaryKey?: boolean
  autoIncrement?: boolean
  defaultValue?: string | null
}

export interface TableSummary {
  name: string
  rows: number
  sizeKb: number
  columns: ColumnDef[]
}

export interface IndexDef {
  name: string
  unique: boolean
  primary: boolean
  type: string
  columns: string[]
}

export interface ForeignKeyDef {
  constraintName: string
  column: string
  refTable: string
  refColumn: string
  onDelete: string
  onUpdate: string
}

export interface TableStructure {
  table: string
  columns: ColumnDef[]
  indexes: IndexDef[]
  foreignKeys: ForeignKeyDef[]
}

export interface SchemaRelation {
  constraintName: string
  fromTable: string
  fromColumn: string
  toTable: string
  toColumn: string
  onDelete: string
  onUpdate: string
}

export interface SchemaGraph {
  tables: TableSummary[]
  relations: SchemaRelation[]
}

export type FilterOp = 'eq' | 'neq' | 'contains' | 'gt' | 'lt' | 'gte' | 'lte' | 'is_null' | 'not_null'

export interface FilterRule {
  id: string
  column: string
  op: FilterOp
  value: string
}

export interface QueryStmtResult {
  index: number
  sql: string
  ok: boolean
  columns: string[]
  rows: Record<string, unknown>[]
  rowCount: number
  affectedRows?: number
  truncated?: boolean
  durationMs: number
  message: string
  error?: string
}

export interface MultiQueryResponse {
  ok?: boolean
  results?: QueryStmtResult[]
  columns: string[]
  rows: Record<string, unknown>[]
  rowCount: number
  affectedRows?: number
  truncated?: boolean
  durationMs: number
  message: string
  error?: string
  queryHistory?: QueryHistoryItem[]
}

export interface SavedQueryItem {
  id: string
  name: string
  query: string
  updatedAt: string
}

export interface QueryHistoryItem {
  id: string
  query: string
  durationMs: number
  ok: boolean
  summary: string
  ranAt: string
}

export const SQL_COLUMN_TYPES = ['INT', 'BIGINT', 'VARCHAR', 'TEXT', 'DOUBLE', 'BOOLEAN', 'DATETIME', 'JSON'] as const

export function formatCellValue(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain; charset=utf-8') {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function rowToSqlInsert(engine: DbEngine, tableName: string, columns: ColumnDef[], row: Record<string, unknown>): string {
  const q = engine === 'mysql'
    ? (id: string) => `\`${id.replace(/`/g, '``')}\``
    : (id: string) => `"${id.replace(/"/g, '""')}"`

  const cols = columns.map(c => c.name).filter(c => c !== '__ctid')
  const vals = cols.map(c => {
    const v = row[c]
    if (v === null || v === undefined) return 'NULL'
    if (typeof v === 'number') return String(v)
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
    const raw = typeof v === 'object' ? JSON.stringify(v) : String(v)
    return `'${raw.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`
  })
  return `INSERT INTO ${q(tableName)} (${cols.map(q).join(', ')}) VALUES (${vals.join(', ')});`
}

/** RFC-4180 CSV parser returning { headers, rows } */
export function parseCsvText(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const clean = csvText.replace(/^\uFEFF/, '')
  const lines: string[][] = []
  let curRow: string[] = []
  let curCell = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    const next = clean[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        curCell += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        curCell += ch
      }
      continue
    }
    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      curRow.push(curCell)
      curCell = ''
    } else if (ch === '\r' && next === '\n') {
      curRow.push(curCell)
      lines.push(curRow)
      curRow = []
      curCell = ''
      i++
    } else if (ch === '\n' || ch === '\r') {
      curRow.push(curCell)
      lines.push(curRow)
      curRow = []
      curCell = ''
    } else {
      curCell += ch
    }
  }
  if (curCell.length > 0 || curRow.length > 0) {
    curRow.push(curCell)
    lines.push(curRow)
  }

  const nonEmpty = lines.filter(r => r.some(cell => cell.trim() !== ''))
  if (nonEmpty.length === 0) return { headers: [], rows: [] }
  const headers = nonEmpty[0].map(h => h.trim())
  const rows = nonEmpty.slice(1).map(vals => {
    const obj: Record<string, string> = {}
    headers.forEach((h, idx) => {
      if (h) obj[h] = vals[idx] ?? ''
    })
    return obj
  })
  return { headers: headers.filter(Boolean), rows }
}
