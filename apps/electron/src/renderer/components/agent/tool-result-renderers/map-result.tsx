/**
 * MapResultRenderer — 地图卡片渲染器
 *
 * 使用 Leaflet + OpenStreetMap 瓦片显示 show_map 工具返回的地点。
 */

import * as React from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { DefaultResultRenderer } from './default-result'
import { gcj02ToWgs84, parseMapResult, parsePolyline, toTileCrs, type MapCrs, type MapMarker, type MapPayload } from './map-result-parse'

// 瓦片源：OSM 公共瓦片有使用政策，正式发布前建议换成自己的服务商
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const TILE_ATTRIBUTION = '© OpenStreetMap contributors'
// 瓦片使用的坐标系：OSM 是 wgs84。若以后换成高德瓦片，改为 'gcj02'，高德坐标就不再转换
const TILE_CRS: MapCrs = 'wgs84'

interface MapResultRendererProps {
  result: string
  isError: boolean
}

/** 把米格式化为公里文本 */
function formatDistance(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} 公里` : `${Math.round(meters)} 米`
}

/** 把秒格式化为时长文本 */
function formatDurationText(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.round((seconds % 3600) / 60)
  return hours > 0 ? `${hours} 小时 ${minutes} 分钟` : `${minutes} 分钟`
}

export function MapResultRenderer({ result, isError }: MapResultRendererProps): React.ReactElement {
  const payload = React.useMemo(() => (isError ? null : parseMapResult(result)), [result, isError])
  if (!payload) return <DefaultResultRenderer result={result} isError={isError} />
  return <MapCard payload={payload} />
}

function MapCard({ payload }: { payload: MapPayload }): React.ReactElement {
  const hostRef = React.useRef<HTMLDivElement>(null)
  const [visible, setVisible] = React.useState(false)

  React.useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  React.useEffect(() => {
    const host = hostRef.current
    if (!visible || !host) return
    const map = L.map(host, { scrollWheelZoom: false })
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(map)
    // 先把坐标统一转换到底图坐标系，再画线和点、计算视野
    const placed = payload.markers.map((m) => ({ m, p: toTileCrs(m, payload.crs, TILE_CRS) }))
    const routeLatLngs: L.LatLngExpression[] = []
    if (payload.route) {
      const parsed = parsePolyline(payload.route.polyline)
      if (parsed) {
        const from = payload.route.crs ?? payload.crs
        for (const point of parsed) {
          const p = from === TILE_CRS ? point : gcj02ToWgs84(point.lat, point.lng)
          routeLatLngs.push([p.lat, p.lng])
        }
        L.polyline(routeLatLngs, { color: '#2563eb', weight: 4, opacity: 0.85 }).addTo(map)
      }
    }
    for (const { m, p } of placed) {
      L.circleMarker([p.lat, p.lng], { radius: 7 }).bindTooltip(m.name).addTo(map)
    }
    const points = routeLatLngs.length > 0
      ? routeLatLngs.map((x) => L.latLng(x as [number, number]))
      : placed.map(({ p }) => L.latLng(p.lat, p.lng))
    const first = points[0]
    if (points.length === 1 && first) map.setView(first, 14)
    else map.fitBounds(L.latLngBounds(points), { padding: [24, 24] })
    return () => { map.remove() }
  }, [visible, payload])

  return (
    <div className="space-y-2">
      {payload.title && <div className="text-[13px] font-medium text-foreground/80">{payload.title}</div>}
      <div ref={hostRef} className="h-64 w-full overflow-hidden rounded-md bg-muted/20" />
      {payload.route && (payload.route.distance !== undefined || payload.route.duration !== undefined) && (
        <div className="text-[12px] text-muted-foreground">
          路线{payload.route.distance !== undefined ? ` · ${formatDistance(payload.route.distance)}` : ''}{payload.route.duration !== undefined ? ` · ${formatDurationText(payload.route.duration)}` : ''}
        </div>
      )}
      <ul className="space-y-0.5 text-[12px] text-muted-foreground">
        {payload.markers.map((m: MapMarker, i) => (
          <li key={`${m.name}-${i}`}>{m.name}{m.note ? ` · ${m.note}` : ''}</li>
        ))}
      </ul>
    </div>
  )
}
