import { expect, test } from 'bun:test'
import type { ToolCall } from '@proma/core'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readChatMemory } from '../chat-memory-service'
import { MEMORY_TOOL_DEFINITIONS, executeMemoryTool, isMemoryToolCall } from './memory-tool'

function toolCall(section: unknown, entry: unknown): ToolCall {
  return { id: 'call-1', name: 'remember_preference', arguments: { section, entry } }
}

test('Given 工具名 When 判定 Then 只识别 remember_preference', () => {
  expect(isMemoryToolCall('remember_preference')).toBe(true)
  expect(isMemoryToolCall('WebSearch')).toBe(false)
})

test('Given 合法参数 When 执行记忆工具 Then 条目写入对应分类并返回成功文本', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'proma-memory-tool-'))
  try {
    const filePath = join(dir, 'memory.md')
    const result = await executeMemoryTool(
      toolCall('表达风格', '简单易懂，少用术语'),
      filePath,
    )

    expect(result.isError).toBeUndefined()
    expect(result.content).toContain('已记住')
    expect(result.content).toContain('简单易懂')
    expect(readChatMemory(filePath).sections['表达风格']).toEqual(['简单易懂，少用术语'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Given 非法分类或空条目 When 执行 Then 返回错误结果', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'proma-memory-tool-'))
  try {
    const filePath = join(dir, 'memory.md')
    const badSection = await executeMemoryTool(toolCall('不存在', '内容'), filePath)
    expect(badSection.isError).toBe(true)
    expect(badSection.content).toContain('section')

    const emptyEntry = await executeMemoryTool(toolCall('其他', '   '), filePath)
    expect(emptyEntry.isError).toBe(true)
    expect(emptyEntry.content).toContain('entry')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Given 重复条目 When 再次执行 Then 不重复写入', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'proma-memory-tool-'))
  try {
    const filePath = join(dir, 'memory.md')
    await executeMemoryTool(toolCall('回复语言', '用英文回复'), filePath)
    await executeMemoryTool(toolCall('回复语言', '用英文回复'), filePath)

    expect(readChatMemory(filePath).sections['回复语言']).toEqual(['用英文回复'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Given 记忆工具定义 When 读取 description Then 明确要求识别到偏好就立即写入', () => {
  const definition = MEMORY_TOOL_DEFINITIONS.find((d) => d.name === 'remember_preference')
  expect(definition).toBeDefined()
  const description = definition!.description
  // 写入时机必须强硬，否则模型会推迟写入，导致「不产生新记忆」
  expect(description).toContain('IMMEDIATELY')
  expect(description).toMatch(/MUST|never wait/i)
  // 必须强调跨新对话生效，否则「新会话应用不灵敏」
  expect(description).toMatch(/ALL future conversations|every new chat/i)
})
