import { describe, expect, test } from 'bun:test'
import { VISUALIZATION_PROMPT, buildSystemPrompt } from './agent-prompt-builder'

describe('内联可视化提示词', () => {
  test('Given 可视化提示词 When 读取 Then 只包含 mermaid 这一种主动可视化', () => {
    expect(VISUALIZATION_PROMPT).toContain('mermaid')
    expect(VISUALIZATION_PROMPT).toContain('只在表达关系时使用可视化')
    expect(VISUALIZATION_PROMPT).toContain('不再主动输出 proma-chart 或 proma-table 图表/表格可视化')
    expect(VISUALIZATION_PROMPT).not.toContain('用 \`proma-chart\` 代码块')
    expect(VISUALIZATION_PROMPT).not.toContain('用 \`proma-table\` 代码块')
  })

  test('Given 数值或结构化数据 When 读取规则 Then 改用普通 markdown 表格或文字', () => {
    expect(VISUALIZATION_PROMPT).toContain('用普通 markdown 表格或文字')
    expect(VISUALIZATION_PROMPT).toContain('不要包装成自定义代码块')
  })

  test('Given 关系表达 When 读取规则 Then 保留关系场景与决策规则', () => {
    expect(VISUALIZATION_PROMPT).toContain('流程、时序、状态转换、架构、依赖、组织关系、思维导图')
    expect(VISUALIZATION_PROMPT).toContain('决策规则')
    expect(VISUALIZATION_PROMPT).toContain('组成关系')
  })

  test('Given 数据来源 When 读取规则 Then 仍要求不编造数值', () => {
    expect(VISUALIZATION_PROMPT).toContain('数据必须来自可靠来源，不要编造数值')
  })

  test('Given 互斥规则 When 读取 Then 宁可少一种也不重复表示', () => {
    expect(VISUALIZATION_PROMPT).toContain('同一份信息只能表达一次')
    expect(VISUALIZATION_PROMPT).toContain('宁可少一种表示，也不要重复表达同一份信息')
  })
})
describe('地理数据路由提示词', () => {
  const baseContext = {
    sessionId: 'test-session',
    permissionMode: 'bypassPermissions' as const,
    productivityTools: {} as Parameters<typeof buildSystemPrompt>[0]['productivityTools'],
  }

  test('Given 地图 MCP 查询 When 构建系统提示词 Then 要求优先用高德 MCP 而不是浏览器', () => {
    const prompt = buildSystemPrompt(baseContext)
    expect(prompt).toContain('## 地理与位置数据')
    expect(prompt).toContain('先检查当前工具列表中是否有地图 MCP')
    expect(prompt).toContain('maps_text_search')
    expect(prompt).toContain('maps_around_search')
    expect(prompt).toContain('浏览器和网页搜索只作为地图 MCP 不可用、工具失败或结果不足时的兜底')
    expect(prompt).toContain('地图/位置类问题不要先打开浏览器')
  })
})
