/** 地图工具结果解析 */

import type { MapData, MapDataMarker, MapDataRoute, PromaDisplayEnvelope } from './display-envelope'

export interface MapMarker {
  name: string
  lat: number
  lng: number
  note?: string
  /** 该点的坐标系；缺省时使用 MapPayload.crs */
  crs?: MapCrs
}

/** 坐标系：高德为 gcj02，GPS / OSM 为 wgs84 */
export type MapCrs = 'gcj02' | 'wgs84'

export interface MapRoute {
  /** 高德返回的分号分隔折线："经度,纬度;经度,纬度;..." */
  polyline: string
  /** 折线坐标系；缺省时使用 MapPayload.crs */
  crs?: MapCrs
  /** 路线距离（米） */
  distance?: number
  /** 预计时长（秒） */
  duration?: number
  /** 出行方式：driving / walking / bicycling */
  mode?: 'driving' | 'walking' | 'bicycling'
}

export interface MapPayload {
  title?: string
  crs: MapCrs
  markers: MapMarker[]
  route?: MapRoute
}

const MAX_MARKERS = 50

/** 判断是否为地图工具：mcp__<server>__show_map */
export function isMapToolName(toolName: string): boolean {
  return toolName.startsWith('mcp__') && toolName.endsWith('__show_map')
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 把高德明文折线 "经度,纬度;..." 解析成 [纬度, 经度] 数组；格式非法返回 null */
export function parsePolyline(text: string): Array<{ lat: number; lng: number }> | null {
  const chunks = text.split(';')
  const points: Array<{ lat: number; lng: number }> = []
  for (const chunk of chunks) {
    const parts = chunk.split(',')
    if (parts.length !== 2) return null
    const lng = Number(parts[0])
    const lat = Number(parts[1])
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
    points.push({ lat, lng })
  }
  return points.length >= 2 ? points : null
}

/**
 * 把旧 proma-map 协议或新 proma-display/kind:map 信封转换成内部 MapPayload。
 * 两种外壳下的 data 形状一致，因此共用同一套字段校验。
 *
 * 返回 null 表示输入不是受支持的地图协议；调用方回退默认渲染器。
 */
export function toMapDisplayEnvelope(raw: string): PromaDisplayEnvelope | null {
  let value = tryParseJson(raw)
  if (Array.isArray(value)) {
    const text = value
      .map((item) => (isRecord(item) && typeof item.text === 'string' ? item.text : ''))
      .join('')
    value = tryParseJson(text)
  }
  if (!isRecord(value)) return null

  // 新协议：type='proma-display', kind='map'
  if (value.type === 'proma-display' && value.kind === 'map') {
    return {
      type: 'proma-display',
      version: 1,
      kind: 'map',
      ...(typeof value.title === 'string' ? { title: value.title } : {}),
      data: value.data,
    }
  }

  // 旧协议：type='proma-map'，其余字段即 data
  if (value.type === 'proma-map') {
    const { type: _type, title, ...data } = value
    void _type
    void title
    return {
      type: 'proma-display',
      version: 1,
      kind: 'map',
      ...(typeof title === 'string' ? { title } : {}),
      data,
    }
  }

  return null
}

/** 把内部 MapPayload 转成新显示信封，便于工具输出统一协议。 */
export function mapPayloadToEnvelope(payload: MapPayload): PromaDisplayEnvelope {
  const data: MapData = {
    crs: payload.crs,
    markers: payload.markers.map((m): MapDataMarker => ({
      name: m.name,
      lat: m.lat,
      lng: m.lng,
      ...(m.note !== undefined ? { note: m.note } : {}),
      ...(m.crs !== undefined ? { crs: m.crs } : {}),
    })),
    ...(payload.route
      ? {
          route: {
            polyline: payload.route.polyline,
            ...(payload.route.crs !== undefined ? { crs: payload.route.crs } : {}),
            ...(payload.route.distance !== undefined ? { distance: payload.route.distance } : {}),
            ...(payload.route.duration !== undefined ? { duration: payload.route.duration } : {}),
            ...(payload.route.mode !== undefined ? { mode: payload.route.mode } : {}),
          } satisfies MapDataRoute,
        }
      : {}),
  }
  return {
    type: 'proma-display',
    version: 1,
    kind: 'map',
    ...(payload.title !== undefined ? { title: payload.title } : {}),
    data,
  }
}

/** 解析工具结果，失败返回 null（调用方回退到默认渲染器） */
export function parseMapResult(raw: string): MapPayload | null {
  let value = tryParseJson(raw)

  // MCP 结果可能是 [{ type: 'text', text: '...' }]，先取出文本再解析一次
  if (Array.isArray(value)) {
    const text = value
      .map((item) => (isRecord(item) && typeof item.text === 'string' ? item.text : ''))
      .join('')
    value = tryParseJson(text)
  }

  // 兼容旧 proma-map 外壳与新 proma-display/kind:map 信封：两者 data 形状一致
  if (!isRecord(value)) return null
  let data: Record<string, unknown>
  let envelopeTitle: string | undefined
  if (value.type === 'proma-display' && value.kind === 'map' && isRecord(value.data)) {
    data = value.data
    if (typeof value.title === 'string') envelopeTitle = value.title
  } else if (value.type === 'proma-map') {
    data = value
  } else {
    return null
  }
  if (!Array.isArray(data.markers)) return null

  const markers: MapMarker[] = []
  for (const item of data.markers.slice(0, MAX_MARKERS)) {
    if (!isRecord(item)) continue
    const { name, lat, lng, note } = item
    const markerCrs = item.crs === 'wgs84' || item.crs === 'gcj02' ? item.crs : undefined
    if (typeof name !== 'string' || typeof lat !== 'number' || typeof lng !== 'number') continue
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue
    markers.push({
      name, lat, lng,
      ...(typeof note === 'string' ? { note } : {}),
      ...(markerCrs ? { crs: markerCrs } : {}),
    })
  }
  if (markers.length === 0) return null

  const crs: MapCrs = data.crs === 'wgs84' ? 'wgs84' : 'gcj02'

  // 路线折线：只有格式合法时才保留，非法则退化为纯标记点地图
  let route: MapRoute | undefined
  if (isRecord(data.route) && typeof data.route.polyline === 'string') {
    if (parsePolyline(data.route.polyline)) {
      const routeCrs = data.route.crs === 'wgs84' || data.route.crs === 'gcj02' ? data.route.crs : undefined
      route = {
        polyline: data.route.polyline,
        ...(routeCrs ? { crs: routeCrs } : {}),
        ...(typeof data.route.distance === 'number' && Number.isFinite(data.route.distance) ? { distance: data.route.distance } : {}),
        ...(typeof data.route.duration === 'number' && Number.isFinite(data.route.duration) ? { duration: data.route.duration } : {}),
        ...(data.route.mode === 'driving' || data.route.mode === 'walking' || data.route.mode === 'bicycling'
          ? { mode: data.route.mode as MapRoute['mode'] }
          : {}),
      }
    }
  }

  return {
    ...(typeof data.title === 'string' ? { title: data.title } : envelopeTitle ? { title: envelopeTitle } : {}),
    crs, markers,
    ...(route ? { route } : {}),
  }
}

// ===== GCJ-02 → WGS-84（经典近似算法，国内误差约 1~2 米；境外坐标原样返回） =====

const SEMI_MAJOR = 6378245.0
const ECCENTRICITY_SQ = 0.00669342162296594323

function outOfChina(lat: number, lng: number): boolean {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271
}

function transformLat(x: number, y: number): number {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0
  ret += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0
  ret += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0
  return ret
}

function transformLng(x: number, y: number): number {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0
  ret += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0
  ret += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0
  return ret
}

export function gcj02ToWgs84(lat: number, lng: number): { lat: number; lng: number } {
  if (outOfChina(lat, lng)) return { lat, lng }
  let dLat = transformLat(lng - 105.0, lat - 35.0)
  let dLng = transformLng(lng - 105.0, lat - 35.0)
  const radLat = (lat / 180.0) * Math.PI
  let magic = Math.sin(radLat)
  magic = 1 - ECCENTRICITY_SQ * magic * magic
  const sqrtMagic = Math.sqrt(magic)
  dLat = (dLat * 180.0) / (((SEMI_MAJOR * (1 - ECCENTRICITY_SQ)) / (magic * sqrtMagic)) * Math.PI)
  dLng = (dLng * 180.0) / ((SEMI_MAJOR / sqrtMagic) * Math.cos(radLat) * Math.PI)
  return { lat: lat - dLat, lng: lng - dLng }
}

/** 把标记点坐标转换成底图所需的坐标系 */
export function toTileCrs(marker: MapMarker, defaultCrs: MapCrs, tileCrs: MapCrs): { lat: number; lng: number } {
  const from = marker.crs ?? defaultCrs
  if (from === tileCrs) return { lat: marker.lat, lng: marker.lng }
  if (from === 'gcj02' && tileCrs === 'wgs84') return gcj02ToWgs84(marker.lat, marker.lng)
  // 目前不需要 wgs84 → gcj02（使用高德瓦片时坐标本来就是 gcj02），保持原样
  return { lat: marker.lat, lng: marker.lng }
}

/** 高德 URI API 的出行方式映射 */
const WEB_MAP_MODES: Record<NonNullable<MapRoute['mode']>, string> = {
  driving: 'car',
  walking: 'walk',
  bicycling: 'ride',
}

/** 把地图数据转换成高德网页地图 URL，用于系统浏览器打开。
 *  markers 单项格式为「经度,纬度,名称」，名称和标记之间分别用逗号与竖线分隔。
 *  名称里的逗号和竖线必须编码成 %2C/%7C，分隔符本身保持字面量，因此手工拼接 query。 */
export function buildMapWebUrl(payload: MapPayload): string {
  if (payload.route) {
    const points = parsePolyline(payload.route.polyline)
    if (points && points.length >= 2) {
      const first = points.at(0)
      const last = points.at(-1)
      if (first && last) {
        return `https://uri.amap.com/navigation?from=${first.lng},${first.lat}&to=${last.lng},${last.lat}&mode=${WEB_MAP_MODES[payload.route.mode ?? 'driving']}&src=proma&callnative=0`
      }
    }
  }

  const markers = payload.markers.slice(0, 10)
    .map((m) => `${m.lng},${m.lat},${encodeURIComponent(m.name)}`)
    .join('|')
  return `https://uri.amap.com/marker?markers=${markers}&src=proma&callnative=0`
}
