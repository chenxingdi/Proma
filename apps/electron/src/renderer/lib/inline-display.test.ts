import { describe, expect, test } from 'bun:test'
import {
  codeBlockLanguage,
  INLINE_CHART_LANGUAGE,
  INLINE_TABLE_LANGUAGE,
  parseInlineChart,
  parseInlineTable,
} from './inline-display'

describe('codeBlockLanguage 提取语言标记', () => {
  test('给定 language-proma-chart，提取 proma-chart', () => {
    expect(codeBlockLanguage('language-proma-chart')).toBe(INLINE_CHART_LANGUAGE)
  })

  test('给定 language-json，提取 json', () => {
    expect(codeBlockLanguage('language-json')).toBe('json')
  })

  test('给定空 className，返回 undefined', () => {
    expect(codeBlockLanguage(undefined)).toBeUndefined()
    expect(codeBlockLanguage('')).toBeUndefined()
  })
})

describe('parseInlineChart 解析正文图表 JSON', () => {
  test('给定合法柱状图 JSON，解析出图表数据', () => {
    const data = parseInlineChart(JSON.stringify({
      chartType: 'bar',
      series: [{ name: '销量', points: [{ label: '一月', value: 12 }] }],
    }))
    expect(data?.chartType).toBe('bar')
    expect(data?.series[0]?.points).toHaveLength(1)
  })

  test('给定非法 JSON，返回 null 以便回退代码块', () => {
    expect(parseInlineChart('不是 JSON')).toBeNull()
  })

  test('给定非法 chartType，返回 null', () => {
    expect(parseInlineChart(JSON.stringify({ chartType: 'scatter', series: [] }))).toBeNull()
  })

  test('给定空 series 的合法结构，仍解析成功', () => {
    expect(parseInlineChart(JSON.stringify({ chartType: 'pie', series: [] }))?.chartType).toBe('pie')
  })
})

describe('parseInlineTable 解析正文表格 JSON', () => {
  test('给定合法表格 JSON，解析出列与行', () => {
    const data = parseInlineTable(JSON.stringify({
      columns: [{ key: 'name', title: '名称' }],
      rows: [{ name: '甲' }],
    }))
    expect(data?.columns).toHaveLength(1)
    expect(data?.rows[0]?.name).toBe('甲')
  })

  test('给定非法 JSON，返回 null 以便回退代码块', () => {
    expect(parseInlineTable('{ bad json')).toBeNull()
  })

  test('给定缺 columns 的数据，返回 null', () => {
    expect(parseInlineTable(JSON.stringify({ rows: [] }))).toBeNull()
  })

  test('给定空表格结构，仍解析成功以显示空状态', () => {
    const data = parseInlineTable(JSON.stringify({ columns: [], rows: [] }))
    expect(data?.columns).toHaveLength(0)
    expect(data?.rows).toHaveLength(0)
  })
})

describe('正文识别不误判普通代码块', () => {
  test('普通 json 代码块不会被当作可视化标记', () => {
    expect(codeBlockLanguage('language-json')).not.toBe(INLINE_CHART_LANGUAGE)
    expect(codeBlockLanguage('language-json')).not.toBe(INLINE_TABLE_LANGUAGE)
  })

  test('proma-chart 标记与 proma-table 标记互不混淆', () => {
    const chartLanguage = codeBlockLanguage(`language-${INLINE_CHART_LANGUAGE}`)
    expect(chartLanguage).toBe(INLINE_CHART_LANGUAGE)
    expect(chartLanguage).not.toBe(INLINE_TABLE_LANGUAGE)
  })
})
