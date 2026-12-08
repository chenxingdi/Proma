/**
 * 通用显示层协议与边界解析。
 *
 * 工具结果先在这里解析成已校验、已收窄的领域数据；解析失败返回 null，
 * 调用方回退到默认渲染器。渲染组件不再重复做边界检查。
 */

import type { ChartData, ChartPoint, ChartSeries, TableCellValue, TableColumn, TableData } from '@proma/ui'

// 图表与表格的数据结构以 @proma/ui 的组件定义为准，这里只解析并转交，避免两处类型漂移。
export type { ChartType, ChartPoint, ChartSeries, ChartData, ChartBlockProps } from '@proma/ui'
export type { TableCellValue, TableColumn, TableData, TableBlockProps } from '@proma/ui'

/** 显示类型：地图 / Mermaid / 图表 / 表格 */
export type PromaDisplayKind = 'map' | 'mermaid' | 'chart' | 'table'

/** 工具结果携带的原始显示信封；data 未校验 */
export interface PromaDisplayEnvelope {
  type: 'proma-display'
  version: 1
  kind: PromaDisplayKind
  title?: string
  data: unknown
}

/** 坐标系：高德为 gcj02，GPS / OSM 为 wgs84 */
export type DisplayCrs = 'gcj02' | 'wgs84'

/** 地图标记点 */
export interface MapDataMarker {
  name: string
  lat: number
  lng: number
  note?: string
  /** 该点坐标系；缺省时使用 MapData.crs */
  crs?: DisplayCrs
}

/** 地图路线折线 */
export interface MapDataRoute {
  /** 明文折线："经度,纬度;经度,纬度;..." */
  polyline: string
  crs?: DisplayCrs
  /** 距离（米） */
  distance?: number
  /** 预计时长（秒） */
  duration?: number
  mode?: 'driving' | 'walking' | 'bicycling'
}

/** kind: 'map' 的领域数据 */
export interface MapData {
  crs: DisplayCrs
  markers: MapDataMarker[]
  route?: MapDataRoute
}

/** kind: 'mermaid' 的领域数据 */
export interface MermaidData {
  code: string
}

/** 单元格值类型别名，沿用 @proma/ui 的定义 */
type TableCell = TableCellValue

interface DisplayBase {
  type: 'proma-display'
  version: 1
  title?: string
}

/** 边界解析成功后得到的判别联合，供注册表按 kind 分发 */
export type PromaDisplayPayload =
  | (DisplayBase & { kind: 'map'; data: MapData })
  | (DisplayBase & { kind: 'mermaid'; data: MermaidData })
  | (DisplayBase & { kind: 'chart'; data: ChartData })
  | (DisplayBase & { kind: 'table'; data: TableData })

const DISPLAY_KINDS: ReadonlySet<PromaDisplayKind> = new Set<PromaDisplayKind>(['map', 'mermaid', 'chart', 'table'])
const MAX_MARKERS = 50

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** 从工具结果字符串或 MCP [{ type: 'text', text: '...' }] 数组中取出 JSON 值 */
function extractJsonValue(raw: string): unknown {
  const first = tryParseJson(raw)
  if (Array.isArray(first)) {
    const text = first
      .map((item) => (isRecord(item) && typeof item.text === 'string' ? item.text : ''))
      .join('')
    return tryParseJson(text)
  }
  return first
}

/** 坐标系缺省或非法时按高德坐标处理，与原地图解析器行为一致 */
function parseCrs(value: unknown): DisplayCrs {
  return value === 'wgs84' ? 'wgs84' : 'gcj02'
}

function validateMapData(value: unknown): MapData | null {
  if (!isRecord(value) || !Array.isArray(value.markers)) return null

  const markers: MapDataMarker[] = []
  for (const item of value.markers.slice(0, MAX_MARKERS)) {
    if (!isRecord(item)) continue
    const { name, lat, lng, note } = item
    if (typeof name !== 'string' || typeof lat !== 'number' || typeof lng !== 'number') continue
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue
    markers.push({
      name, lat, lng,
      ...(typeof note === 'string' ? { note } : {}),
      ...(item.crs === 'wgs84' || item.crs === 'gcj02' ? { crs: item.crs } : {}),
    })
  }
  // 空地图没有展示价值，与原解析器保持一致：无合法标记即视为非法
  if (markers.length === 0) return null

  let route: MapDataRoute | undefined
  if (isRecord(value.route) && typeof value.route.polyline === 'string') {
    route = {
      polyline: value.route.polyline,
      ...(value.route.crs === 'wgs84' || value.route.crs === 'gcj02' ? { crs: value.route.crs } : {}),
      ...(typeof value.route.distance === 'number' && Number.isFinite(value.route.distance)
        ? { distance: value.route.distance } : {}),
      ...(typeof value.route.duration === 'number' && Number.isFinite(value.route.duration)
        ? { duration: value.route.duration } : {}),
      ...(value.route.mode === 'driving' || value.route.mode === 'walking' || value.route.mode === 'bicycling'
        ? { mode: value.route.mode } : {}),
    }
  }

  return { crs: parseCrs(value.crs), markers, ...(route ? { route } : {}) }
}

function validateMermaidData(value: unknown): MermaidData | null {
  if (!isRecord(value) || typeof value.code !== 'string') return null
  return { code: value.code }
}

/** 校验图表数据；供工具结果边界与正文识别共用。 */
export function validateChartData(value: unknown): ChartData | null {
  if (!isRecord(value)) return null
  const chartType = value.chartType
  if (chartType !== 'bar' && chartType !== 'line' && chartType !== 'pie') return null
  if (!Array.isArray(value.series)) return null

  const series: ChartSeries[] = []
  for (const item of value.series) {
    if (!isRecord(item) || typeof item.name !== 'string' || !Array.isArray(item.points)) continue
    const points: ChartPoint[] = []
    for (const point of item.points) {
      if (!isRecord(point)) continue
      const label = point.label
      const pointValue = point.value
      if (typeof label !== 'string' || typeof pointValue !== 'number' || !Number.isFinite(pointValue)) continue
      points.push({ label, value: pointValue })
    }
    series.push({ name: item.name, points })
  }

  return {
    chartType,
    series,
    ...(typeof value.xLabel === 'string' ? { xLabel: value.xLabel } : {}),
    ...(typeof value.yLabel === 'string' ? { yLabel: value.yLabel } : {}),
  }
}

/** 校验表格数据；供工具结果边界与正文识别共用。 */
export function validateTableData(value: unknown): TableData | null {
  if (!isRecord(value) || !Array.isArray(value.columns) || !Array.isArray(value.rows)) return null

  const columns: TableColumn[] = []
  for (const item of value.columns) {
    if (!isRecord(item)) continue
    if (typeof item.key !== 'string' || typeof item.title !== 'string') continue
    columns.push({
      key: item.key,
      title: item.title,
      ...(item.align === 'left' || item.align === 'center' || item.align === 'right'
        ? { align: item.align } : {}),
      ...(typeof item.width === 'string' ? { width: item.width } : {}),
    })
  }

  // 空列或空行是合法结构，交给 TableBlock 显示空状态，而不是回退默认渲染器
  const rows: Array<Record<string, TableCell>> = []
  for (const item of value.rows) {
    if (!isRecord(item)) continue
    const row: Record<string, TableCell> = {}
    for (const [key, cell] of Object.entries(item)) {
      if (typeof cell === 'string' || typeof cell === 'number' || typeof cell === 'boolean' || cell === null) {
        row[key] = cell
      }
    }
    rows.push(row)
  }

  return {
    columns, rows,
    ...(typeof value.maxRows === 'number' && Number.isFinite(value.maxRows) && value.maxRows > 0
      ? { maxRows: value.maxRows } : {}),
    ...(typeof value.caption === 'string' ? { caption: value.caption } : {}),
  }
}

/**
 * 解析工具结果为已收窄的显示数据。
 * 失败（非 JSON / 非显示信封 / 版本或 kind 非法 / 领域数据非法）返回 null。
 */
export function parseDisplayEnvelope(raw: string): PromaDisplayPayload | null {
  const value = extractJsonValue(raw)
  if (!isRecord(value)) return null
  if (value.type !== 'proma-display') return null
  if (value.version !== 1) return null
  if (typeof value.kind !== 'string' || !DISPLAY_KINDS.has(value.kind as PromaDisplayKind)) return null
  if (value.data === undefined || value.data === null) return null

  const kind = value.kind as PromaDisplayKind
  const title = typeof value.title === 'string' ? value.title : undefined
  const base: DisplayBase = { type: 'proma-display', version: 1, ...(title ? { title } : {}) }

  switch (kind) {
    case 'map': {
      const data = validateMapData(value.data)
      return data ? { ...base, kind, data } : null
    }
    case 'mermaid': {
      const data = validateMermaidData(value.data)
      return data ? { ...base, kind, data } : null
    }
    case 'chart': {
      const data = validateChartData(value.data)
      return data ? { ...base, kind, data } : null
    }
    case 'table': {
      const data = validateTableData(value.data)
      return data ? { ...base, kind, data } : null
    }
  }
}
