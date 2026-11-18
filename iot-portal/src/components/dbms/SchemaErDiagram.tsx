import React, { useState, useEffect, useRef, useCallback } from 'react'
import { KeyRound, Link2, RefreshCw, ZoomIn, ZoomOut, RotateCcw, Network, Focus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { SchemaGraph } from './types'

interface Props {
  graph: SchemaGraph | null
  loading: boolean
  isSql: boolean
  onRefresh: () => void
  onSelectTable: (tableName: string) => void
}

interface NodePos {
  x: number
  y: number
}

const NODE_WIDTH = 250
const HEADER_HEIGHT = 34
const ROW_HEIGHT = 24

function computeInitialPositions(graph: SchemaGraph | null): Record<string, NodePos> {
  if (!graph || graph.tables.length === 0) return {}
  const count = graph.tables.length
  const cols = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(count))))
  const map: Record<string, NodePos> = {}
  const colHeights = Array.from({ length: cols }, () => 40)

  graph.tables.forEach((tbl, idx) => {
    const colIdx = idx % cols
    const x = 40 + colIdx * (NODE_WIDTH + 80)
    const y = colHeights[colIdx]
    const visibleCols = Math.max(1, Math.min(12, tbl.columns.length))
    const boxH = HEADER_HEIGHT + visibleCols * ROW_HEIGHT + 16
    map[tbl.name] = { x, y }
    colHeights[colIdx] += boxH + 40
  })
  return map
}

export function SchemaErDiagram({ graph, loading, isSql, onRefresh, onSelectTable }: Props) {
  const [positions, setPositions] = useState<Record<string, NodePos>>({})
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [isPanning, setIsPanning] = useState(false)
  const [hoveredRel, setHoveredRel] = useState<string | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)

  // Drag tracking ref (works for both node dragging and background panning)
  const dragRef = useRef<{
    type: 'node' | 'pan'
    name?: string
    startX: number
    startY: number
    origX: number
    origY: number
  } | null>(null)

  useEffect(() => {
    setPositions(prev => {
      const defaults = computeInitialPositions(graph)
      const next: Record<string, NodePos> = {}
      for (const name of Object.keys(defaults)) {
        next[name] = prev[name] || defaults[name]
      }
      return next
    })
  }, [graph])

  // Center view on nodes
  const handleCenterView = useCallback(() => {
    if (!graph || graph.tables.length === 0 || !containerRef.current) {
      setPan({ x: 0, y: 0 })
      setZoom(1)
      return
    }

    const container = containerRef.current
    const rect = container.getBoundingClientRect()
    const containerW = rect.width || 800
    const containerH = rect.height || 600

    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity

    for (const tbl of graph.tables) {
      const p = positions[tbl.name] || { x: 40, y: 40 }
      const visibleCols = Math.max(1, Math.min(12, tbl.columns.length))
      const boxH = HEADER_HEIGHT + visibleCols * ROW_HEIGHT + 16
      minX = Math.min(minX, p.x)
      minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x + NODE_WIDTH)
      maxY = Math.max(maxY, p.y + boxH)
    }

    const bboxW = Math.max(NODE_WIDTH, maxX - minX)
    const bboxH = Math.max(120, maxY - minY)
    const centerX = minX + bboxW / 2
    const centerY = minY + bboxH / 2

    // Determine scale if content is larger than container
    const fitZoom = Math.min(
      1,
      Math.max(0.6, Math.min((containerW - 80) / bboxW, (containerH - 80) / bboxH))
    )

    const nextPanX = Math.round(containerW / 2 - centerX * fitZoom)
    const nextPanY = Math.round(containerH / 2 - centerY * fitZoom)

    setZoom(fitZoom)
    setPan({ x: nextPanX, y: nextPanY })
  }, [graph, positions])

  // Window pointer move and up listeners for 100% reliable dragging & panning
  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return

      if (drag.type === 'node' && drag.name) {
        const dx = (e.clientX - drag.startX) / zoom
        const dy = (e.clientY - drag.startY) / zoom
        const name = drag.name
        setPositions(prev => ({
          ...prev,
          [name]: {
            x: Math.max(10, Math.round(drag.origX + dx)),
            y: Math.max(10, Math.round(drag.origY + dy))
          }
        }))
      } else if (drag.type === 'pan') {
        const dx = e.clientX - drag.startX
        const dy = e.clientY - drag.startY
        setPan({
          x: Math.round(drag.origX + dx),
          y: Math.round(drag.origY + dy)
        })
      }
    }

    const handleWindowPointerUp = () => {
      if (dragRef.current) {
        dragRef.current = null
        setIsPanning(false)
      }
    }

    window.addEventListener('pointermove', handleWindowPointerMove)
    window.addEventListener('pointerup', handleWindowPointerUp)
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove)
      window.removeEventListener('pointerup', handleWindowPointerUp)
    }
  }, [zoom])

  if (loading && !graph) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 text-xs text-zinc-400 min-h-[540px]">
        <RefreshCw className="h-4 w-4 animate-spin mr-2" />
        กำลังโหลดแผนผังโครงสร้าง...
      </div>
    )
  }

  const tables = graph?.tables || []
  const relations = graph?.relations || []

  if (tables.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-12 text-xs text-zinc-400 space-y-2 min-h-[540px]">
        <Network className="h-7 w-7 opacity-40" />
        <div>ยังไม่มีตารางหรือข้อมูลโครงสร้างสำหรับสร้าง ER Diagram</div>
      </div>
    )
  }

  const fkColSet = new Set(relations.map(r => `${r.fromTable}.${r.fromColumn}`))

  // Calculate dynamic canvas bounds
  let maxRight = 1200
  let maxBottom = 800
  for (const tbl of tables) {
    const p = positions[tbl.name] || { x: 40, y: 40 }
    const boxH = HEADER_HEIGHT + Math.max(1, Math.min(12, tbl.columns.length)) * ROW_HEIGHT + 16
    maxRight = Math.max(maxRight, p.x + NODE_WIDTH + 200)
    maxBottom = Math.max(maxBottom, p.y + boxH + 200)
  }

  const getColCenterY = (tableName: string, colName: string) => {
    const p = positions[tableName] || { x: 0, y: 0 }
    const tbl = tables.find(t => t.name === tableName)
    if (!tbl) return p.y + HEADER_HEIGHT / 2
    const idx = tbl.columns.findIndex(c => c.name === colName)
    if (idx < 0 || idx >= 12) return p.y + HEADER_HEIGHT / 2
    return p.y + HEADER_HEIGHT + idx * ROW_HEIGHT + ROW_HEIGHT / 2
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 select-none">
      {/* Toolbar */}
      <div className="px-3.5 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="text-zinc-500 dark:text-zinc-400 text-[11px] sm:text-xs">
          {isSql
            ? `ทั้งหมด ${tables.length} ตาราง · ${relations.length} Foreign Key (ลากตาราง/ลากพื้นหลังเพื่อเลื่อนมุมมอง)`
            : `ทั้งหมด ${tables.length} Collections (ลากจัดวางได้ · ดับเบิลคลิกเพื่อเปิดตาราง)`}
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setZoom(z => Math.max(0.4, Number((z - 0.1).toFixed(2))))}
            className="h-7 px-2 text-xs border-zinc-200 dark:border-zinc-800 cursor-pointer"
            title="ย่อ"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="text-[11px] font-mono tabular-nums text-zinc-500 w-9 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setZoom(z => Math.min(1.8, Number((z + 0.1).toFixed(2))))}
            className="h-7 px-2 text-xs border-zinc-200 dark:border-zinc-800 cursor-pointer"
            title="ขยาย"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCenterView}
            className="h-7 px-2.5 text-xs border-zinc-200 dark:border-zinc-800 cursor-pointer"
            title="จัดกึ่งกลางหน้าจอ"
          >
            <Focus className="h-3.5 w-3.5 mr-1" />
            จัดกึ่งกลาง
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setZoom(1)
              setPan({ x: 0, y: 0 })
              setPositions(computeInitialPositions(graph))
            }}
            className="h-7 px-2.5 text-xs border-zinc-200 dark:border-zinc-800 cursor-pointer"
            title="รีเซ็ตการจัดวางตาราง"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1" />
            รีเซ็ต
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={loading}
            className="h-7 px-2.5 text-xs border-zinc-200 dark:border-zinc-800 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
            รีเฟรช
          </Button>
        </div>
      </div>

      {/* Interactive Dot-Grid Infinite Canvas with Pan & Zoom */}
      <div
        ref={containerRef}
        onPointerDown={e => {
          // If clicked directly on the canvas background, start panning
          if (e.target === e.currentTarget || (e.target as HTMLElement).tagName === 'svg') {
            e.preventDefault()
            dragRef.current = {
              type: 'pan',
              startX: e.clientX,
              startY: e.clientY,
              origX: pan.x,
              origY: pan.y
            }
            setIsPanning(true)
          }
        }}
        className={`flex-1 w-full overflow-hidden bg-zinc-50/50 dark:bg-zinc-950/70 relative min-h-[540px] ${
          isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{
          backgroundImage: 'radial-gradient(circle, rgba(161,161,170,0.25) 1px, transparent 1px)',
          backgroundSize: `${Math.max(12, Math.round(20 * zoom))}px ${Math.max(12, Math.round(20 * zoom))}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`
        }}
      >
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'top left',
            width: `${maxRight}px`,
            height: `${maxBottom}px`
          }}
          className="relative transition-none"
        >
          {/* SVG Relationship Lines */}
          <svg
            className="absolute inset-0 pointer-events-none"
            style={{ width: `${maxRight}px`, height: `${maxBottom}px` }}
          >
            <defs>
              <marker
                id="er-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="currentColor" />
              </marker>
            </defs>
            {relations.map(rel => {
              const pFrom = positions[rel.fromTable]
              const pTo = positions[rel.toTable]
              if (!pFrom || !pTo) return null
              const y1 = getColCenterY(rel.fromTable, rel.fromColumn)
              const y2 = getColCenterY(rel.toTable, rel.toColumn)

              const fromRight = pFrom.x + NODE_WIDTH <= pTo.x
              const x1 = fromRight ? pFrom.x + NODE_WIDTH : pFrom.x
              const x2 = fromRight ? pTo.x : pTo.x + NODE_WIDTH
              const midOffset = Math.max(44, Math.abs(x2 - x1) * 0.45)
              const cx1 = fromRight ? x1 + midOffset : x1 - midOffset
              const cx2 = fromRight ? x2 - midOffset : x2 + midOffset
              const d = `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`
              const active = hoveredRel === rel.constraintName

              return (
                <g
                  key={`${rel.constraintName}-${rel.fromColumn}`}
                  className={active ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400 dark:text-zinc-500'}
                >
                  <path
                    d={d}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={active ? 2.2 : 1.5}
                    markerEnd="url(#er-arrow)"
                    className="pointer-events-auto cursor-pointer transition-colors"
                    onMouseEnter={() => setHoveredRel(rel.constraintName)}
                    onMouseLeave={() => setHoveredRel(null)}
                  />
                  {active && (
                    <text
                      x={(x1 + x2) / 2}
                      y={(y1 + y2) / 2 - 8}
                      textAnchor="middle"
                      className="fill-zinc-900 dark:fill-zinc-100 text-[11px] font-mono pointer-events-none"
                    >
                      {rel.fromColumn} → {rel.toTable}.{rel.toColumn} ({rel.onDelete})
                    </text>
                  )}
                </g>
              )
            })}
          </svg>

          {/* Draggable Table Cards */}
          {tables.map(tbl => {
            const p = positions[tbl.name] || { x: 40, y: 40 }
            const visibleCols = tbl.columns.slice(0, 12)
            return (
              <div
                key={tbl.name}
                style={{
                  left: `${p.x}px`,
                  top: `${p.y}px`,
                  width: `${NODE_WIDTH}px`
                }}
                className="absolute rounded-lg border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-900 shadow-sm overflow-hidden text-xs"
              >
                {/* Header (Drag Handle) */}
                <div
                  onPointerDown={e => {
                    e.stopPropagation()
                    dragRef.current = {
                      type: 'node',
                      name: tbl.name,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: p.x,
                      origY: p.y
                    }
                  }}
                  onDoubleClick={e => {
                    e.stopPropagation()
                    onSelectTable(tbl.name)
                  }}
                  className="px-2.5 h-[34px] border-b border-zinc-200 dark:border-zinc-800 bg-zinc-100/90 dark:bg-zinc-800/90 flex items-center justify-between cursor-move active:cursor-grabbing hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70 transition-colors"
                  title="ลากเพื่อย้ายตำแหน่ง / ดับเบิลคลิกเพื่อเปิดตาราง"
                >
                  <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {tbl.name}
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-zinc-500 shrink-0">
                    {tbl.rows}
                  </span>
                </div>

                {/* Column List */}
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {visibleCols.map(col => {
                    const isFk = fkColSet.has(`${tbl.name}.${col.name}`)
                    return (
                      <div
                        key={col.name}
                        className="px-2.5 h-[24px] flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {col.primaryKey ? (
                            <KeyRound className="h-3 w-3 text-amber-500 shrink-0" />
                          ) : isFk ? (
                            <Link2 className="h-3 w-3 text-emerald-500 shrink-0" />
                          ) : (
                            <span className="w-3 shrink-0" />
                          )}
                          <span className="font-mono text-zinc-800 dark:text-zinc-200 truncate">
                            {col.name}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500 shrink-0">
                          {col.type}
                        </span>
                      </div>
                    )
                  })}
                  {tbl.columns.length > 12 && (
                    <div className="px-2.5 py-1 text-[10px] text-zinc-400 text-center">
                      +{tbl.columns.length - 12} คอลัมน์
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
