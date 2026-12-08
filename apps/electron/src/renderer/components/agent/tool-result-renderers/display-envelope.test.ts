import { describe, expect, test } from 'bun:test'
import { parseDisplayEnvelope } from './display-envelope'

/** 构造一个最小合法地图信封 */
function mapEnvelope(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: 'proma-display',
    version: 1,
    kind: 'map',
    data: {
      crs: 'gcj02',
      markers: [{ name: '故宫', lat: 39.9163, lng: 116.3972 }],
      ...overrides,
    },
  })
}

describe('parseDisplayEnvelope 解析通用信封', () => {
  test('给定合法地图信封，解析为 kind=map 且保留标记', () => {
    const payload = parseDisplayEnvelope(mapEnvelope())
    expect(payload).not.toBeNull()
    expect(payload?.kind).toBe('map')
    if (payload?.kind === 'map') {
      expect(payload.data.markers).toHaveLength(1)
      expect(payload.data.markers[0]?.name).toBe('故宫')
      expect(payload.data.crs).toBe('gcj02')
    }
  })

  test('给定 MCP text 数组包装，先取文本再解析', () => {
    const inner = mapEnvelope()
    const raw = JSON.stringify([{ type: 'text', text: inner }])
    expect(parseDisplayEnvelope(raw)?.kind).toBe('map')
  })

  test('给定 title，解析后保留标题', () => {
    const raw = JSON.stringify({
      type: 'proma-display', version: 1, kind: 'mermaid', title: '流程',
      data: { code: 'graph TD; A-->B' },
    })
    const payload = parseDisplayEnvelope(raw)
    expect(payload?.title).toBe('流程')
    expect(payload?.kind).toBe('mermaid')
  })
})

describe('parseDisplayEnvelope 解析 mermaid / chart / table', () => {
  test('给定合法 mermaid 信封，解析出 code', () => {
    const raw = JSON.stringify({
      type: 'proma-display', version: 1, kind: 'mermaid',
      data: { code: 'graph TD; A-->B' },
    })
    const payload = parseDisplayEnvelope(raw)
    expect(payload?.kind).toBe('mermaid')
    if (payload?.kind === 'mermaid') expect(payload.data.code).toBe('graph TD; A-->B')
  })

  test('给定合法柱状图信封，解析出系列与数据点', () => {
    const raw = JSON.stringify({
      type: 'proma-display', version: 1, kind: 'chart',
      data: {
        chartType: 'bar',
        series: [{ name: '销量', points: [{ label: '一月', value: 12 }, { label: '二月', value: 18 }] }],
      },
    })
    const payload = parseDisplayEnvelope(raw)
    expect(payload?.kind).toBe('chart')
    if (payload?.kind === 'chart') {
      expect(payload.data.chartType).toBe('bar')
      expect(payload.data.series[0]?.points).toHaveLength(2)
    }
  })

  test('给定合法表格信封，按列顺序保留列定义与单元格', () => {
    const raw = JSON.stringify({
      type: 'proma-display', version: 1, kind: 'table',
      data: {
        columns: [
          { key: 'name', title: '名称', align: 'left', width: '40%' },
          { key: 'count', title: '数量', align: 'right' },
        ],
        rows: [{ name: '甲', count: 3, secret: '忽略' }],
      },
    })
    const payload = parseDisplayEnvelope(raw)
    expect(payload?.kind).toBe('table')
    if (payload?.kind === 'table') {
      expect(payload.data.columns).toHaveLength(2)
      expect(payload.data.columns[0]?.width).toBe('40%')
      expect(payload.data.rows[0]?.name).toBe('甲')
      // 解析器保留所有基础类型单元格；只渲染声明列是 TableBlock 的职责
      expect(payload.data.rows[0]?.secret).toBe('忽略')
    }
  })

  test('给定空表格结构，仍解析成功并交给组件显示空状态', () => {
    const raw = JSON.stringify({
      type: 'proma-display', version: 1, kind: 'table',
      data: { columns: [], rows: [] },
    })
    expect(parseDisplayEnvelope(raw)?.kind).toBe('table')
  })
})

describe('parseDisplayEnvelope 拒绝非法输入并回退', () => {
  test('非 JSON 字符串返回 null', () => {
    expect(parseDisplayEnvelope('不是 JSON')).toBeNull()
  })

  test('非显示信封返回 null', () => {
    expect(parseDisplayEnvelope(JSON.stringify({ type: 'proma-map', markers: [] }))).toBeNull()
  })

  test('版本不为 1 返回 null', () => {
    expect(parseDisplayEnvelope(JSON.stringify({
      type: 'proma-display', version: 2, kind: 'mermaid', data: { code: 'x' },
    }))).toBeNull()
  })

  test('未知 kind 返回 null', () => {
    expect(parseDisplayEnvelope(JSON.stringify({
      type: 'proma-display', version: 1, kind: 'video', data: {},
    }))).toBeNull()
  })

  test('data 缺失返回 null', () => {
    expect(parseDisplayEnvelope(JSON.stringify({
      type: 'proma-display', version: 1, kind: 'mermaid',
    }))).toBeNull()
  })

  test('地图无合法标记返回 null', () => {
    expect(parseDisplayEnvelope(JSON.stringify({
      type: 'proma-display', version: 1, kind: 'map',
      data: { crs: 'gcj02', markers: [{ name: '坏', lat: 91, lng: 116 }] },
    }))).toBeNull()
  })

  test('mermaid 的 code 非字符串返回 null', () => {
    expect(parseDisplayEnvelope(JSON.stringify({
      type: 'proma-display', version: 1, kind: 'mermaid', data: { code: 123 },
    }))).toBeNull()
  })

  test('chart 的 chartType 非法返回 null', () => {
    expect(parseDisplayEnvelope(JSON.stringify({
      type: 'proma-display', version: 1, kind: 'chart',
      data: { chartType: 'scatter', series: [] },
    }))).toBeNull()
  })

  test('chart 的非法数据点被丢弃而非污染渲染数据', () => {
    const raw = JSON.stringify({
      type: 'proma-display', version: 1, kind: 'chart',
      data: {
        chartType: 'line',
        series: [{ name: '序列', points: [
          { label: '有效', value: 1 },
          { label: '非法', value: 'x' },
        ] }],
      },
    })
    const payload = parseDisplayEnvelope(raw)
    if (payload?.kind === 'chart') expect(payload.data.series[0]?.points).toHaveLength(1)
  })

  test('table 的非基础类型单元格被过滤', () => {
    const raw = JSON.stringify({
      type: 'proma-display', version: 1, kind: 'table',
      data: {
        columns: [{ key: 'v', title: '值' }],
        rows: [{ v: { dangerous: true } }, { v: null }],
      },
    })
    const payload = parseDisplayEnvelope(raw)
    if (payload?.kind === 'table') {
      expect(payload.data.rows[0]?.v).toBeUndefined()
      expect(payload.data.rows[1]?.v).toBeNull()
    }
  })

  test('最多保留 50 个地图标记', () => {
    const markers = Array.from({ length: 60 }, (_, i) => ({ name: `点${i}`, lat: 39, lng: 116 }))
    const payload = parseDisplayEnvelope(mapEnvelope({ markers }))
    if (payload?.kind === 'map') expect(payload.data.markers).toHaveLength(50)
  })
})
