import { describe, expect, test } from 'bun:test'
import {
  buildMapWebUrl,
  gcj02ToWgs84,
  isMapToolName,
  parseMapResult,
  parsePolyline,
  toTileCrs,
  type MapMarker,
} from './map-result-parse'

describe('isMapToolName', () => {
  test('识别 mcp__<server>__show_map', () => {
    expect(isMapToolName('mcp__map__show_map')).toBe(true)
  })

  test('拒绝非 show_map 工具', () => {
    expect(isMapToolName('mcp__map__other')).toBe(false)
    expect(isMapToolName('show_map')).toBe(false)
  })
})

describe('parseMapResult', () => {
  test('解析合法 JSON', () => {
    const raw = JSON.stringify({
      type: 'proma-map',
      title: '北京景点',
      crs: 'gcj02',
      markers: [
        { name: '故宫', lat: 39.9163, lng: 116.3972, note: '明清皇宫' },
        { name: '天安门', lat: 39.9087, lng: 116.3975 },
      ],
    })
    const payload = parseMapResult(raw)
    expect(payload).not.toBeNull()
    expect(payload?.title).toBe('北京景点')
    expect(payload?.crs).toBe('gcj02')
    expect(payload?.markers).toHaveLength(2)
    expect(payload?.markers[0]?.note).toBe('明清皇宫')
  })

  test('解析新 proma-display/kind:map 信封', () => {
    const raw = JSON.stringify({
      type: 'proma-display',
      version: 1,
      kind: 'map',
      title: '北京景点',
      data: {
        crs: 'gcj02',
        markers: [{ name: '故宫', lat: 39.9163, lng: 116.3972, note: '明清皇宫' }],
        route: { polyline: '116.39,39.91;116.40,39.92', mode: 'driving' },
      },
    })
    const payload = parseMapResult(raw)
    expect(payload).not.toBeNull()
    expect(payload?.title).toBe('北京景点')
    expect(payload?.markers).toHaveLength(1)
    expect(payload?.markers[0]?.note).toBe('明清皇宫')
    expect(payload?.route?.mode).toBe('driving')
  })

  test('解析 [{ type: "text", text: "..." }] 包装', () => {
    const inner = JSON.stringify({
      type: 'proma-map',
      markers: [{ name: '东京塔', lat: 35.6586, lng: 139.7454 }],
    })
    const raw = JSON.stringify([{ type: 'text', text: inner }])
    const payload = parseMapResult(raw)
    expect(payload).not.toBeNull()
    expect(payload?.markers[0]?.name).toBe('东京塔')
  })

  test('缺省 crs 时为 gcj02', () => {
    const raw = JSON.stringify({
      type: 'proma-map',
      markers: [{ name: '故宫', lat: 39.9163, lng: 116.3972 }],
    })
    expect(parseMapResult(raw)?.crs).toBe('gcj02')
  })

  test('坐标越界的标记被丢弃；全部越界返回 null', () => {
    const raw = JSON.stringify({
      type: 'proma-map',
      markers: [
        { name: '坏纬度', lat: 91, lng: 116 },
        { name: '坏经度', lat: 39, lng: -181 },
        { name: '非有限值', lat: null, lng: 116 },
      ],
    })
    expect(parseMapResult(raw)).toBeNull()
  })

  test('保留合法标记并丢弃非法标记', () => {
    const raw = JSON.stringify({
      type: 'proma-map',
      markers: [
        { name: '合法', lat: 39.9163, lng: 116.3972 },
        { name: '坏纬度', lat: 91, lng: 116 },
        { name: '缺字段', lat: 39 },
      ],
    })
    const payload = parseMapResult(raw)
    expect(payload?.markers).toHaveLength(1)
    expect(payload?.markers[0]?.name).toBe('合法')
  })

  test('非 JSON 字符串返回 null', () => {
    expect(parseMapResult('不是 JSON')).toBeNull()
  })

  test('全部标记非法返回 null', () => {
    expect(parseMapResult(JSON.stringify({ type: 'proma-map', markers: [] }))).toBeNull()
    expect(parseMapResult(JSON.stringify({ type: 'other', markers: [{ name: 'A', lat: 1, lng: 2 }] }))).toBeNull()
  })

  test('最多保留 50 个标记', () => {
    const markers = Array.from({ length: 60 }, (_, i) => ({ name: `点${i}`, lat: 39, lng: 116 }))
    const payload = parseMapResult(JSON.stringify({ type: 'proma-map', markers }))
    expect(payload?.markers).toHaveLength(50)
  })
})

describe('坐标转换', () => {
  test('境外坐标原样返回', () => {
    const tokyo = gcj02ToWgs84(35.6586, 139.7454)
    expect(tokyo.lat).toBe(35.6586)
    expect(tokyo.lng).toBe(139.7454)
  })

  test('北京坐标转换后各分量变化不超过 0.01 度，合计变化大于 0.001 度', () => {
    const beijing = gcj02ToWgs84(39.9087, 116.3975)
    const dLat = Math.abs(beijing.lat - 39.9087)
    const dLng = Math.abs(beijing.lng - 116.3975)
    expect(dLat).toBeLessThan(0.01)
    expect(dLng).toBeLessThan(0.01)
    expect(dLat + dLng).toBeGreaterThan(0.001)
  })

  test('from === tileCrs 时原样返回', () => {
    const marker: MapMarker = { name: 'A', lat: 39.9087, lng: 116.3975, crs: 'gcj02' }
    expect(toTileCrs(marker, 'gcj02', 'gcj02')).toEqual({ lat: 39.9087, lng: 116.3975 })
  })

  test('混合来源：标记自带 wgs84 不转换，其余点仍按整体 gcj02 转换', () => {
    const gcjMarker: MapMarker = { name: '故宫（高德）', lat: 39.9163, lng: 116.3972 }
    const wgsMarker: MapMarker = { name: '东京塔（OSM）', lat: 35.6586, lng: 139.7454, crs: 'wgs84' }
    const convertedGcj = toTileCrs(gcjMarker, 'gcj02', 'wgs84')
    const convertedWgs = toTileCrs(wgsMarker, 'gcj02', 'wgs84')
    expect(convertedGcj.lat).not.toBe(gcjMarker.lat)
    expect(convertedGcj.lng).not.toBe(gcjMarker.lng)
    expect(convertedWgs).toEqual({ lat: 35.6586, lng: 139.7454 })
  })
})

describe('路线折线', () => {
  test('parsePolyline 解析高德明文折线（经度,纬度;...）', () => {
    const points = parsePolyline('119.647084,29.079356;119.647008,29.079292;119.64681,29.079195')
    expect(points).not.toBeNull()
    expect(points).toHaveLength(3)
    expect(points?.[0]).toEqual({ lat: 29.079356, lng: 119.647084 })
    expect(points?.[2]).toEqual({ lat: 29.079195, lng: 119.64681 })
  })

  test('parsePolyline 拒绝点数不足和非法格式', () => {
    expect(parsePolyline('119.647084,29.079356')).toBeNull()
    expect(parsePolyline('abc')).toBeNull()
    expect(parsePolyline('119,29;foo')).toBeNull()
    expect(parsePolyline('119,91;119,29')).toBeNull()
  })

  test('parseMapResult 保留合法路线及元信息', () => {
    const raw = JSON.stringify({
      type: 'proma-map',
      crs: 'gcj02',
      markers: [{ name: '金华', lat: 29.079195, lng: 119.647265 }],
      route: {
        polyline: '119.647084,29.079356;119.64681,29.079195',
        crs: 'gcj02',
        distance: 846388,
        duration: 34147,
      },
    })
    const payload = parseMapResult(raw)
    expect(payload?.route).toBeDefined()
    expect(payload?.route?.distance).toBe(846388)
    expect(payload?.route?.duration).toBe(34147)
    expect(parsePolyline(payload?.route?.polyline ?? '')).toHaveLength(2)
  })

  test('路线折线非法时退化为纯标记点地图', () => {
    const raw = JSON.stringify({
      type: 'proma-map',
      markers: [{ name: '金华', lat: 29.079195, lng: 119.647265 }],
      route: { polyline: 'bad-data' },
    })
    const payload = parseMapResult(raw)
    expect(payload).not.toBeNull()
    expect(payload?.route).toBeUndefined()
    expect(payload?.markers).toHaveLength(1)
  })
})

describe('buildMapWebUrl', () => {
  test('无路线时生成高德标记 URL，坐标按经度在前', () => {
    const url = new URL(buildMapWebUrl({
      crs: 'gcj02',
      markers: [
        { name: '金华市（起点）', lat: 29.079195, lng: 119.647265 },
        { name: '周口', lat: 33.65, lng: 114.65 },
      ],
    }))
    expect(url.origin + url.pathname).toBe('https://uri.amap.com/marker')
    expect(url.searchParams.get('markers')).toBe('119.647265,29.079195,金华市（起点）|114.65,33.65,周口')
    expect(url.searchParams.get('callnative')).toBe('0')
  })

  test('有路线时生成导航 URL，取折线首尾点并映射出行方式', () => {
    const url = new URL(buildMapWebUrl({
      crs: 'gcj02',
      markers: [{ name: '金华', lat: 29.079195, lng: 119.647265 }],
      route: {
        polyline: '119.647265,29.079195;118.8,28.9;114.65,33.65',
        mode: 'driving',
      },
    }))
    expect(url.origin + url.pathname).toBe('https://uri.amap.com/navigation')
    expect(url.searchParams.get('from')).toBe('119.647265,29.079195')
    expect(url.searchParams.get('to')).toBe('114.65,33.65')
    expect(url.searchParams.get('mode')).toBe('car')
  })

  test('名称含分隔符时编码后不破坏 markers 结构', () => {
    const url = new URL(buildMapWebUrl({
      crs: 'gcj02',
      markers: [{ name: 'A,B|C', lat: 30, lng: 120 }],
    }))
    expect(url.search).toContain('markers=120,30,A%2CB%7CC&')
  })

  test('最多输出 10 个标记', () => {
    const markers = Array.from({ length: 12 }, (_, i) => ({ name: `点${i}`, lat: 30, lng: 120 }))
    const url = new URL(buildMapWebUrl({ crs: 'gcj02', markers }))
    expect(url.searchParams.get('markers')?.split('|')).toHaveLength(10)
  })
})
