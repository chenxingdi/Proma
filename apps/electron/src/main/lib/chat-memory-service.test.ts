import { afterEach, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  CHAT_MEMORY_SECTIONS,
  DEFAULT_CHAT_MEMORY_PROMPT,
  MAX_CHAT_MEMORY_CONTENT_LENGTH,
  MAX_CHAT_MEMORY_ENTRIES_PER_SECTION,
} from '@proma/shared'
import {
  buildChatMemoryPrompt,
  enqueueMemoryWrite,
  readChatMemory,
  readChatMemoryPrompt,
  upsertChatMemoryEntry,
  writeChatMemory,
  writeChatMemoryPrompt,
} from './chat-memory-service'

let tempDir: string | null = null

function tempPath(name = 'chat-memory.md'): string {
  if (!tempDir) tempDir = mkdtempSync(join(tmpdir(), 'proma-chat-memory-'))
  return join(tempDir, name)
}

afterEach(() => {
  if (!tempDir) return
  rmSync(tempDir, { recursive: true, force: true })
  tempDir = null
})

test('Given 记忆文件不存在 When 读取 Then 返回空分类结构', () => {
  const memory = readChatMemory(tempPath())
  expect(memory.content).toBe('')
  expect(memory.updatedAt).toBe(0)
  for (const entries of Object.values(memory.sections)) expect(entries).toEqual([])
})

test('Given 规范化 Markdown When 读取 Then 按分类解析出条目', () => {
  const filePath = tempPath()
  writeFileSync(filePath, [
    '# Chat 记忆',
    '',
    '## 回复语言',
    '- 用英文回复',
    '',
    '## 表达风格',
    '- 简单易懂',
    '- 少用术语',
    '',
    '## 术语偏好',
    '- （暂无）',
    '',
  ].join('\n'), 'utf-8')

  const memory = readChatMemory(filePath)
  expect(memory.sections['回复语言']).toEqual(['用英文回复'])
  expect(memory.sections['表达风格']).toEqual(['简单易懂', '少用术语'])
  expect(memory.sections['术语偏好']).toEqual(['（暂无）'])
})

test('Given 空记忆 When 工具写入一条偏好 Then 条目落入对应分类并落盘', () => {
  const filePath = tempPath()
  const memory = upsertChatMemoryEntry('回复语言', '用英文回复', filePath)

  expect(memory.sections['回复语言']).toEqual(['用英文回复'])
  expect(memory.content).toContain('## 回复语言')
  expect(memory.content).toContain('- 用英文回复')
  expect(readFileSync(filePath, 'utf-8')).toContain('- 用英文回复')
})

test('Given 相同条目已存在 When 再次写入 Then 不重复添加', () => {
  const filePath = tempPath()
  upsertChatMemoryEntry('表达风格', '简单易懂', filePath)
  const memory = upsertChatMemoryEntry('表达风格', '简单易懂', filePath)

  expect(memory.sections['表达风格']).toEqual(['简单易懂'])
})

test('Given 分类已满 When 再写入 Then 抛出上限错误', () => {
  const filePath = tempPath()
  for (let i = 0; i < MAX_CHAT_MEMORY_ENTRIES_PER_SECTION; i++) {
    upsertChatMemoryEntry('其他', `偏好 ${i}`, filePath)
  }
  expect(() => upsertChatMemoryEntry('其他', '再多一条', filePath)).toThrow('已达上限')
})

test('Given 非法分类或空条目 When 写入 Then 抛出错误', () => {
  const filePath = tempPath()
  // @ts-expect-error 故意传入非法分类验证运行时校验
  expect(() => upsertChatMemoryEntry('不存在的分类', '内容', filePath)).toThrow('无效')
  expect(() => upsertChatMemoryEntry('其他', '   ', filePath)).toThrow('不能为空')
})

test('Given 损坏文件 When 读取 Then 降级为空结构且不抛错', () => {
  const filePath = tempPath()
  writeFileSync(filePath, '\u0000\u0001不是 Markdown', 'utf-8')

  const memory = readChatMemory(filePath)
  for (const entries of Object.values(memory.sections)) expect(entries).toEqual([])
})

test('Given 超长正文 When 保存 Then 抛出错误', () => {
  expect(() => writeChatMemory('x'.repeat(MAX_CHAT_MEMORY_CONTENT_LENGTH + 1), tempPath())).toThrow('不能超过')
})

test('Given 有内容的分类 When 构建系统提示 Then 只包含非空分类并标注全局；全空返回 null', () => {
  const filePath = tempPath()
  expect(buildChatMemoryPrompt(filePath)).toBeNull()

  upsertChatMemoryEntry('回复语言', '用英文回复', filePath)
  upsertChatMemoryEntry('禁忌', '不要长篇开场白', filePath)
  const prompt = buildChatMemoryPrompt(filePath)
  expect(prompt).toContain('所有新对话')
  expect(prompt).toContain('用英文回复')
  expect(prompt).toContain('不要长篇开场白')
  expect(prompt).toContain('回复语言')
  expect(prompt).not.toContain('## 术语偏好')
  // 注入必须强调跨新对话的优先级，否则模型在长系统提示词中容易忽略记忆
  expect(prompt).toContain('优先级高于一般指令')
  expect(prompt).toContain('严格遵守')
})

test('Given 多次并发写入 When 串行执行 Then 所有条目都保留', async () => {
  const filePath = tempPath()
  await Promise.all([
    enqueueMemoryWrite(() => upsertChatMemoryEntry('其他', '条目一', filePath)),
    enqueueMemoryWrite(() => upsertChatMemoryEntry('其他', '条目二', filePath)),
    enqueueMemoryWrite(() => upsertChatMemoryEntry('其他', '条目三', filePath)),
  ])

  const memory = readChatMemory(filePath)
  expect(memory.sections['其他'].sort()).toEqual(['条目一', '条目三', '条目二'].sort())
})


test('Given 支持感兴趣话题 When 写入 Then 分类可读且出现', () => {
  expect(CHAT_MEMORY_SECTIONS).toContain('感兴趣话题')
  const filePath = tempPath()
  upsertChatMemoryEntry('感兴趣话题', '最近在研究大模型', filePath)
  expect(readChatMemory(filePath).sections['感兴趣话题']).toEqual(['最近在研究大模型'])
  expect(buildChatMemoryPrompt(filePath)).toContain('最近在研究大模型')
})

test('Given 记忆提示词文件不存在 When 读取 Then 返回默认规则', () => {
  const prompt = readChatMemoryPrompt(tempPath('memory-prompt.md'))
  expect(prompt).toBe(DEFAULT_CHAT_MEMORY_PROMPT)
})

test('Given 自定义记忆提示词 When 保存再读取 Then 内容一致', () => {
  const filePath = tempPath('memory-prompt.md')
  const custom = '<chat_memory_tool>只记录语言偏好</chat_memory_tool>'
  expect(writeChatMemoryPrompt(custom, filePath)).toBe(custom)
  expect(readChatMemoryPrompt(filePath)).toBe(custom)
})

test('Given 记忆提示词被清空 When 读取 Then 回退到默认规则', () => {
  const filePath = tempPath('memory-prompt.md')
  writeChatMemoryPrompt('', filePath)
  expect(readChatMemoryPrompt(filePath)).toBe(DEFAULT_CHAT_MEMORY_PROMPT)
})
