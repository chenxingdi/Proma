/**
 * MapResultRenderer — 地图卡片渲染器
 *
 * 使用 Leaflet + OpenStreetMap 瓦片显示 show_map 工具返回的地点。
 */

import * as React from 'react'
import * as L from 'leaflet'
import { ExternalLink } from 'lucide-react'
import 'leaflet/dist/leaflet.css'
import { DefaultResultRenderer } from './default-result'
import { buildMapWebUrl, parseMapResult, parsePolyline, toTileCrs, type MapCrs, type MapMarker, type MapPayload } from './map-result-parse'

// 瓦片源：高德公开瓦片（无需 Key）。正式发布前请自行核对其使用条款。
const TILE_URL = 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=7&x={x}&y={y}&z={z}'
const TILE_SUBDOMAINS = '1234'
const TILE_ATTRIBUTION = '© 高德地图'
// 高德瓦片本身就是 GCJ-02，高德坐标无需转换直接绘制
const TILE_CRS: MapCrs = 'gcj02'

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
  const mapWebUrl = React.useMemo(() => buildMapWebUrl(payload), [payload])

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

    // 侧边栏展开/收起或分栏拖动会改变卡片宽度。Leaflet 缓存了初始化时的容器尺寸，
    // 这里在容器尺寸变化后主动重算瓦片布局和视野，避免地图只画到一半。
    let map: L.Map | null = null
    let resizeObserver: ResizeObserver | null = null
    let animationFrame = 0
    let retryFrame = 0
    let disposed = false

    const initialize = (): boolean => {
      if (map || disposed || !host.isConnected) return false
      const { width, height } = host.getBoundingClientRect()
      if (width <= 0 || height <= 0) return false

      // 鼠标悬停在地图卡片上时，允许滚轮缩放；不悬停时滚轮仍由外层面板正常滚动。
      map = L.map(host, { scrollWheelZoom: true })
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION, subdomains: TILE_SUBDOMAINS }).addTo(map)
      // 先把坐标统一转换到底图坐标系，再画线和点、计算视野
      const placed = payload.markers.map((m) => ({ m, p: toTileCrs(m, payload.crs, TILE_CRS) }))
      const routeLatLngs: L.LatLngExpression[] = []
      if (payload.route) {
        const parsed = parsePolyline(payload.route.polyline)
        if (parsed) {
          const from = payload.route.crs ?? payload.crs
          for (const point of parsed) {
            const marker: MapMarker = { name: '', lat: point.lat, lng: point.lng, crs: from }
            const p = toTileCrs(marker, payload.crs, TILE_CRS)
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
      if (points.length === 1 && first) {
        map.setView(first, 14)
      } else {
        map.fitBounds(L.latLngBounds(points), { padding: [24, 24], animate: false })
      }
      map.invalidateSize({ animate: false, pan: false })
      return true
    }

    const scheduleResize = (): void => {
      if (animationFrame) cancelAnimationFrame(animationFrame)
      animationFrame = requestAnimationFrame(() => {
        animationFrame = 0
        if (initialize()) return
        const activeMap = map
        if (!activeMap) return
        // 宽度变化后让 Leaflet 按新旧容器中心差平移视野，保持地理中心仍在容器中央。
        // 不用 fitBounds：每次 resize 都按 padding 重算视野会因向下取整而掉一级缩放，最终把地图缩到空白。
        activeMap.invalidateSize({ animate: false })
      })
    }

    if (!initialize()) {
      resizeObserver = new ResizeObserver(scheduleResize)
      resizeObserver.observe(host)
      retryFrame = requestAnimationFrame(scheduleResize)
    } else {
      resizeObserver = new ResizeObserver(scheduleResize)
      resizeObserver.observe(host)
    }

    return () => {
      disposed = true
      resizeObserver?.disconnect()
      if (animationFrame) cancelAnimationFrame(animationFrame)
      if (retryFrame) cancelAnimationFrame(retryFrame)
      map?.remove()
    }
  }, [visible, payload])

  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2">
        {payload.title && <div className="text-[13px] font-medium text-foreground/80">{payload.title}</div>}
        <button
          type="button"
          onClick={() => { void window.electronAPI.openExternal(mapWebUrl) }}
          title="在浏览器打开地图"
          className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground/70 hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <ExternalLink className="size-3" />
          在浏览器打开
        </button>
      </div>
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
