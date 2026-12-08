/**
 * ChartBlock - 轻量 SVG 图表组件
 *
 * 使用纯 SVG 渲染柱状图 / 折线图 / 饼图，不引入图表库。
 * 配色优先读取主题 --chart-1 ~ --chart-5 token；未定义时回退到一组区分度较高的颜色。
 * 网格线与坐标文字使用主题变量，自动适配深浅主题。
 */

import * as React from 'react'

/** 支持的图表类型 */
export type ChartType = 'bar' | 'line' | 'pie'

/** 单个数据点 */
export interface ChartPoint {
  label: string
  value: number
}

/** 一个数据系列 */
export interface ChartSeries {
  name: string
  points: ChartPoint[]
}

/** ChartBlock 的 data 形状 */
export interface ChartData {
  chartType: ChartType
  series: ChartSeries[]
  xLabel?: string
  yLabel?: string
}

export interface ChartBlockProps {
  data: ChartData
  title?: string
}

// ===== 画布尺寸与留白 =====
const WIDTH = 640
const HEIGHT = 320
const PAD_TOP = 22
const PAD_RIGHT = 20
const PAD_BOTTOM = 52
const PAD_LEFT = 56
const PLOT_W = WIDTH - PAD_LEFT - PAD_RIGHT
const PLOT_H = HEIGHT - PAD_TOP - PAD_BOTTOM
const GRID_TICKS = 4

/** 系列配色：优先主题 token，缺失时使用回退色 */
const SERIES_COLORS: readonly string[] = [
  'hsl(var(--chart-1, 221 83% 53%))',
  'hsl(var(--chart-2, 160 84% 39%))',
  'hsl(var(--chart-3, 35 92% 50%))',
  'hsl(var(--chart-4, 280 75% 60%))',
  'hsl(var(--chart-5, 340 82% 55%))',
]

const AXIS_COLOR = 'hsl(var(--muted-foreground))'
const GRID_COLOR = 'hsl(var(--border))'
const BG_COLOR = 'hsl(var(--background))'

const TYPE_LABEL: Record<ChartType, string> = {
  bar: '柱状图',
  line: '折线图',
  pie: '饼图',
}

/** 取第 index 个系列颜色（循环复用） */
function colorAt(index: number): string {
  return SERIES_COLORS[index % SERIES_COLORS.length] ?? 'currentColor'
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function formatValue(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

function truncate(text: string, max: number = 10): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** 归一化后的系列：只保留有限数值，label 以首现顺序去重 */
interface NormalizedSeries {
  name: string
  color: string
  values: Map<string, number>
}

function normalizeSeries(series: ChartSeries[]): NormalizedSeries[] {
  return series
    .map((item, index) => {
      const values = new Map<string, number>()
      for (const point of item.points ?? []) {
        if (typeof point?.label === 'string' && isFiniteNumber(point.value)) {
          values.set(point.label, point.value)
        }
      }
      return {
        name: typeof item.name === 'string' && item.name ? item.name : `系列 ${index + 1}`,
        color: colorAt(index),
        values,
      }
    })
    .filter((item) => item.values.size > 0)
}

function collectLabels(series: NormalizedSeries[]): string[] {
  const labels: string[] = []
  const seen = new Set<string>()
  for (const item of series) {
    for (const label of item.values.keys()) {
      if (!seen.has(label)) {
        seen.add(label)
        labels.push(label)
      }
    }
  }
  return labels
}

function domainOf(series: NormalizedSeries[], labels: string[]): { min: number; max: number } {
  let min = 0
  let max = 0
  for (const item of series) {
    for (const label of labels) {
      const value = item.values.get(label)
      if (value === undefined) continue
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
  }
  if (min === max) max = min + 1
  return { min, max }
}

function yScale(value: number, min: number, max: number): number {
  return PAD_TOP + PLOT_H * (1 - (value - min) / (max - min))
}

/** 分类中心点的 x 坐标（柱状图、折线图、x 轴文字共用） */
function categoryX(index: number, count: number): number {
  return PAD_LEFT + ((index + 0.5) * PLOT_W) / count
}

// ===== 坐标系与坐标轴 =====

function renderAxes(
  labels: string[],
  min: number,
  max: number,
  xLabel?: string,
  yLabel?: string
): React.ReactNode {
  const grid: React.ReactNode[] = []
  for (let i = 0; i <= GRID_TICKS; i++) {
    const value = min + ((max - min) * i) / GRID_TICKS
    const y = yScale(value, min, max)
    grid.push(
      <g key={`tick-${i}`}>
        <line x1={PAD_LEFT} y1={y} x2={WIDTH - PAD_RIGHT} y2={y} stroke={GRID_COLOR} strokeWidth={1} />
        <text x={PAD_LEFT - 8} y={y + 4} textAnchor="end" fill={AXIS_COLOR} fontSize={11}>
          {formatValue(value)}
        </text>
      </g>
    )
  }

  return (
    <g>
      {grid}
      {labels.map((label, index) => (
        <text
          key={`label-${label}-${index}`}
          x={categoryX(index, labels.length)}
          y={HEIGHT - PAD_BOTTOM + 18}
          textAnchor="middle"
          fill={AXIS_COLOR}
          fontSize={11}
        >
          {truncate(label)}
        </text>
      ))}
      {yLabel && (
        <text x={PAD_LEFT} y={PAD_TOP - 8} textAnchor="start" fill={AXIS_COLOR} fontSize={11}>
          {yLabel}
        </text>
      )}
      {xLabel && (
        <text x={PAD_LEFT + PLOT_W / 2} y={HEIGHT - 6} textAnchor="middle" fill={AXIS_COLOR} fontSize={11}>
          {xLabel}
        </text>
      )}
    </g>
  )
}

// ===== 柱状图 =====

function renderBars(series: NormalizedSeries[], labels: string[], min: number, max: number): React.ReactNode {
  const groupWidth = PLOT_W / labels.length
  const barWidth = Math.max(2, (groupWidth * 0.7) / series.length)
  const zeroY = yScale(0, min, max)

  return (
    <g>
      {labels.map((label, labelIndex) => {
        const groupX = categoryX(labelIndex, labels.length) - groupWidth / 2
        return (
          <g key={`group-${label}-${labelIndex}`}>
            {series.map((item, seriesIndex) => {
              const value = item.values.get(label) ?? 0
              const y = yScale(value, min, max)
              const x = groupX + (groupWidth - barWidth * series.length) / 2 + seriesIndex * barWidth
              return (
                <rect
                  key={`bar-${seriesIndex}`}
                  x={x}
                  y={Math.min(zeroY, y)}
                  width={barWidth}
                  height={Math.max(1, Math.abs(zeroY - y))}
                  rx={2}
                  fill={item.color}
                >
                  <title>{`${item.name} · ${label}：${formatValue(value)}`}</title>
                </rect>
              )
            })}
          </g>
        )
      })}
    </g>
  )
}

// ===== 折线图 =====

function renderLines(series: NormalizedSeries[], labels: string[], min: number, max: number): React.ReactNode {
  return (
    <g>
      {series.map((item, seriesIndex) => {
        const coords: Array<{ x: number; y: number; value: number }> = []
        labels.forEach((label, labelIndex) => {
          const value = item.values.get(label)
          if (value === undefined) return
          coords.push({ x: categoryX(labelIndex, labels.length), y: yScale(value, min, max), value })
        })
        if (coords.length === 0) return null

        const path = coords
          .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(2)},${point.y.toFixed(2)}`)
          .join(' ')

        return (
          <g key={`line-${seriesIndex}`}>
            <path
              d={path}
              fill="none"
              stroke={item.color}
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {coords.map((point, pointIndex) => (
              <circle
                key={`dot-${pointIndex}`}
                cx={point.x}
                cy={point.y}
                r={3.5}
                fill={item.color}
                stroke={BG_COLOR}
                strokeWidth={1.5}
              >
                <title>{`${item.name}：${formatValue(point.value)}`}</title>
              </circle>
            ))}
          </g>
        )
      })}
    </g>
  )
}

// ===== 饼图 =====

interface PieItem {
  label: string
  value: number
  color: string
}

interface LegendItem {
  label: string
  color: string
}

function polarToCartesian(cx: number, cy: number, radius: number, angle: number): { x: number; y: number } {
  return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) }
}

function slicePath(cx: number, cy: number, radius: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(cx, cy, radius, startAngle)
  const end = polarToCartesian(cx, cy, radius, endAngle)
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`
}

function renderPie(items: PieItem[]): React.ReactNode {
  const cx = PAD_LEFT + PLOT_W / 2
  const cy = PAD_TOP + PLOT_H / 2
  const radius = Math.min(PLOT_W, PLOT_H) / 2 - 12
  const total = items.reduce((sum, item) => sum + item.value, 0)
  if (total <= 0) return null

  let angle = -Math.PI / 2
  return (
    <g>
      {items.map((item) => {
        const sweep = (item.value / total) * Math.PI * 2
        const startAngle = angle
        angle += sweep
        // 单一切片占满整圆时，起止点重合无法用弧线表达，改用 circle
        const full = sweep >= Math.PI * 2 - 1e-6
        return (
          <g key={`slice-${item.label}`}>
            {full ? (
              <circle cx={cx} cy={cy} r={radius} fill={item.color}>
                <title>{`${item.label}：${formatValue(item.value)}`}</title>
              </circle>
            ) : (
              <path
                d={slicePath(cx, cy, radius, startAngle, angle)}
                fill={item.color}
                stroke={BG_COLOR}
                strokeWidth={2}
              >
                <title>{`${item.label}：${formatValue(item.value)}`}</title>
              </path>
            )}
          </g>
        )
      })}
    </g>
  )
}

// ===== 主组件 =====

export function ChartBlock({ data, title }: ChartBlockProps): React.ReactElement {
  const chartType = data?.chartType
  const typeLabel = (chartType && TYPE_LABEL[chartType]) || '图表'

  const series = React.useMemo(() => normalizeSeries(data?.series ?? []), [data?.series])
  const labels = React.useMemo(() => collectLabels(series), [series])
  const domain = React.useMemo(() => domainOf(series, labels), [series, labels])

  /** 饼图只取第一个系列，且忽略非正值 */
  const pieItems: PieItem[] = React.useMemo(() => {
    const first = series[0]
    if (!first) return []
    return Array.from(first.values.entries())
      .filter(([, value]) => value > 0)
      .map(([label, value], index) => ({ label, value, color: colorAt(index) }))
  }, [series])

  const isPie = chartType === 'pie'
  const isEmpty = isPie ? pieItems.length === 0 : series.length === 0 || labels.length === 0

  const legend: LegendItem[] = isPie
    ? pieItems.map(({ label, color }) => ({ label, color }))
    : series.map(({ name: label, color }) => ({ label, color }))

  return (
    <div className="chart-block-wrapper rounded-lg overflow-hidden my-2 border border-border/50 bg-background">
      {/* 头部栏 */}
      <div className="flex items-center justify-between h-[34px] px-2 py-1 bg-muted/60 text-muted-foreground text-xs">
        <span className="font-medium select-none">{title || '图表'}</span>
        <span className="select-none">{typeLabel}</span>
      </div>

      {isEmpty ? (
        <div className="flex items-center justify-center h-[180px] text-sm text-muted-foreground">
          暂无图表数据
        </div>
      ) : (
        <>
          <div className="overflow-x-auto p-2">
            <svg
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              className="w-full h-auto min-w-[420px]"
              role="img"
              aria-label={`${title || '图表'}：${typeLabel}`}
            >
              {isPie ? (
                renderPie(pieItems)
              ) : (
                <>
                  {renderAxes(labels, domain.min, domain.max, data?.xLabel, data?.yLabel)}
                  {chartType === 'line'
                    ? renderLines(series, labels, domain.min, domain.max)
                    : renderBars(series, labels, domain.min, domain.max)}
                </>
              )}
            </svg>
          </div>

          {legend.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 pb-2 text-xs text-muted-foreground">
              {legend.map((item, index) => (
                <span key={`legend-${item.label}-${index}`} className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.label}
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
