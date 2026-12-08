/**
 * TableBlock - 结构化表格组件
 *
 * 按 columns 声明的顺序渲染列，忽略未声明的字段；单元格值仅作为文本插入，
 * 绝不解析为 HTML。超过 maxRows 时默认折叠，提供「展开全部」按钮。
 * 长文本用 CSS 截断 + 横向滚动，支持键盘操作，深浅主题随主题变量切换。
 */

import * as React from 'react'

/** 单元格允许的基础类型 */
export type TableCellValue = string | number | boolean | null

/** 列定义 */
export interface TableColumn {
  key: string
  title: string
  align?: 'left' | 'center' | 'right'
  width?: string
}

/** TableBlock 的 data 形状 */
export interface TableData {
  columns: TableColumn[]
  rows: Array<Record<string, TableCellValue>>
  maxRows?: number
  caption?: string
}

export interface TableBlockProps {
  data: TableData
  title?: string
}

/** maxRows 默认值 */
const DEFAULT_MAX_ROWS = 100

/** 对齐方式到 Tailwind class 的映射 */
const ALIGN_CLASS: Record<NonNullable<TableColumn['align']>, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
}

/** 把单元格值安全地转成显示文本 */
function cellText(value: TableCellValue | undefined): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'boolean') return value ? '是' : '否'
  return String(value)
}

/** 判断是否为有限数字 */
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

// ===== 展开图标 =====
const ICON_ATTRS = {
  width: 14, height: 14, viewBox: '0 0 24 24',
  fill: 'none', stroke: 'currentColor', strokeWidth: 2,
  strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
}
const chevronDown = <polyline points="6 9 12 15 18 9" />
const chevronUp = <polyline points="18 15 12 9 6 15" />

// ===== 主组件 =====

export function TableBlock({ data, title }: TableBlockProps): React.ReactElement {
  const [expanded, setExpanded] = React.useState(false)

  const columns = React.useMemo(
    () => (data?.columns ?? []).filter((col) => typeof col?.key === 'string' && typeof col?.title === 'string'),
    [data?.columns]
  )
  const rows = React.useMemo(() => (data?.rows ?? []).filter((row) => row != null && typeof row === 'object'), [data?.rows])

  const rawMaxRows = data?.maxRows
  const maxRows = isFiniteNumber(rawMaxRows) && rawMaxRows > 0 ? Math.floor(rawMaxRows) : DEFAULT_MAX_ROWS
  const hasMore = rows.length > maxRows
  const visibleRows = hasMore && !expanded ? rows.slice(0, maxRows) : rows

  const isEmpty = columns.length === 0 || rows.length === 0
  const caption = data?.caption

  return (
    <div className="table-block-wrapper rounded-lg overflow-hidden my-2 border border-border/50 bg-background">
      {/* 头部栏 */}
      <div className="flex items-center justify-between h-[34px] px-2 py-1 bg-muted/60 text-muted-foreground text-xs">
        <span className="font-medium select-none">{title || '表格'}</span>
        {!isEmpty && (
          <span className="tabular-nums select-none">
            {rows.length} 行{hasMore && !expanded ? `（显示前 ${maxRows} 行）` : ''}
          </span>
        )}
      </div>

      {isEmpty ? (
        <div className="flex items-center justify-center h-[120px] text-sm text-muted-foreground">
          暂无表格数据
        </div>
      ) : (
        <>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="表格滚动区域">
            <table className="w-full border-collapse text-sm text-foreground">
              {caption && (
                <caption className="text-left text-xs text-muted-foreground px-3 py-1.5">{caption}</caption>
              )}
              <thead>
                <tr className="bg-muted/40 border-b border-border/60">
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      scope="col"
                      className={`px-3 py-2 font-medium whitespace-nowrap ${(ALIGN_CLASS[col.align ?? 'left'] ?? 'text-left')}`}
                      style={col.width ? { width: col.width } : undefined}
                    >
                      {col.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row, rowIndex) => (
                  <tr key={rowIndex} className="border-b border-border/40 last:border-b-0 hover:bg-muted/30">
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={`px-3 py-1.5 max-w-[320px] truncate ${(ALIGN_CLASS[col.align ?? 'left'] ?? 'text-left')}`}
                        title={cellText(row[col.key])}
                      >
                        {cellText(row[col.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {hasMore && (
            <div className="px-3 py-1.5 border-t border-border/50">
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                aria-expanded={expanded}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground rounded px-1 py-0.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <svg {...ICON_ATTRS}>{expanded ? chevronUp : chevronDown}</svg>
                {expanded ? '收起' : `展开全部 ${rows.length} 行`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
