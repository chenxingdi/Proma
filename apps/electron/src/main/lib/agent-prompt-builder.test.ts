import { describe, expect, test } from 'bun:test'
import { VISUALIZATION_PROMPT } from './agent-prompt-builder'

describe('内联可视化提示词', () => {
  test('Given 可视化提示词 When 读取 Then 包含互斥去重规则', () => {
    expect(VISUALIZATION_PROMPT).toContain('互斥去重')
    expect(VISUALIZATION_PROMPT).toContain('同一份数据或同一组信息只能可视化一次')
    expect(VISUALIZATION_PROMPT).toContain('禁止用两种可视化重复表达')
  })

  test('Given 同一份数据既适合图表又适合表格 When 读取规则 Then 要求二选一而非同时输出', () => {
    expect(VISUALIZATION_PROMPT).toContain('按用户意图只选一种')
    expect(VISUALIZATION_PROMPT).toContain('不要再附一张 proma-table')
    expect(VISUALIZATION_PROMPT).toContain('不要再附一张 proma-chart')
  })

  test('Given 流程信息已画 mermaid When 读取规则 Then 不再用表格重复列步骤', () => {
    expect(VISUALIZATION_PROMPT).toContain('画了 mermaid，就不要再用表格把同样的步骤列一遍')
  })

  test('Given 互斥规则 When 读取 Then 宁可少一种也不重复表示', () => {
    expect(VISUALIZATION_PROMPT).toContain('宁可少一种可视化，也不要对同一份内容重复表示')
  })

  test('Given 可视化提示词 When 读取 Then 仍保留三种标记与决策规则', () => {
    expect(VISUALIZATION_PROMPT).toContain('mermaid')
    expect(VISUALIZATION_PROMPT).toContain('proma-chart')
    expect(VISUALIZATION_PROMPT).toContain('proma-table')
    expect(VISUALIZATION_PROMPT).toContain('决策规则')
  })
})
