/**
 * 全局 Chat 记忆服务
 *
 * 所有 chat 会话共享一份记忆文件（~/.proma/chat-memory.md），
 * 保存用户希望在所有对话中遵守的偏好与要求。
 * 由 chat 内置工具 remember_preference 增量写入，用户也可在面板手动编辑。
 *
 * 与项目级记忆（WorkspaceMemory / AGENTS.md）完全独立。
 */

import { existsSync, readFileSync, statSync } from 'node:fs'
import {
  CHAT_MEMORY_SECTIONS,
  DEFAULT_CHAT_MEMORY_PROMPT,
  MAX_CHAT_MEMORY_CONTENT_LENGTH,
  MAX_CHAT_MEMORY_ENTRIES_PER_SECTION,
  type ChatMemory,
  type ChatMemorySection,
} from '@proma/shared'
import { writeTextFileAtomic } from './safe-file'
import { getChatMemoryPath, getChatMemoryPromptPath } from './config-paths'

/** 文件头标题 */
const MEMORY_TITLE = '# Chat 记忆'

/** 空记忆结构 */
function emptySections(): Record<ChatMemorySection, string[]> {
  const sections = {} as Record<ChatMemorySection, string[]>
  for (const section of CHAT_MEMORY_SECTIONS) sections[section] = []
  return sections
}

/**
 * 读取全局记忆。
 *
 * 文件不存在时返回空结构；解析固定二级标题为分类条目；
 * 文件损坏时降级为空结构，但不覆盖原文件。
 */
export function readChatMemory(filePath: string = getChatMemoryPath()): ChatMemory {
  const sections = emptySections()
  if (!existsSync(filePath)) {
    return { content: '', sections, updatedAt: 0 }
  }

  let content = ''
  try {
    content = readFileSync(filePath, 'utf-8')
  } catch (error) {
    console.warn('[Chat 记忆] 读取失败，按空记忆处理:', error)
    return { content: '', sections, updatedAt: 0 }
  }

  let current: ChatMemorySection | null = null
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line.startsWith('## ')) {
      const name = line.slice(3).trim() as ChatMemorySection
      current = (CHAT_MEMORY_SECTIONS as readonly string[]).includes(name) ? name : null
      continue
    }
    if (current && (line.startsWith('- ') || line.startsWith('* '))) {
      const entry = line.slice(2).trim()
      if (entry) sections[current].push(entry)
    }
  }

  let updatedAt = 0
  try {
    updatedAt = statSync(filePath).mtimeMs
  } catch {
    // 无法读取修改时间时保留 0
  }

  return { content, sections, updatedAt }
}

/** 把分类条目渲染为规范化的 Markdown 正文 */
function renderMemory(sections: Record<ChatMemorySection, string[]>): string {
  const lines: string[] = [MEMORY_TITLE, '']
  for (const section of CHAT_MEMORY_SECTIONS) {
    lines.push(`## ${section}`)
    const entries = sections[section]
    if (entries.length > 0) {
      lines.push(...entries.map((entry) => `- ${entry}`))
    } else {
      lines.push('- （暂无）')
    }
    lines.push('')
  }
  return lines.join('\n').trimEnd() + '\n'
}

/** 写入全局记忆正文（原子写） */
export function writeChatMemory(content: string, filePath: string = getChatMemoryPath()): ChatMemory {
  if (typeof content !== 'string') throw new Error('记忆内容必须是字符串')
  if (content.length > MAX_CHAT_MEMORY_CONTENT_LENGTH) {
    throw new Error(`记忆内容不能超过 ${MAX_CHAT_MEMORY_CONTENT_LENGTH} 个字符`)
  }
  writeTextFileAtomic(filePath, content)
  return readChatMemory(filePath)
}

/**
 * 增量写入一条记忆（工具调用的核心）。
 *
 * 同一分类内按完全相同文本去重；超过条目上限时拒绝。
 */
export function upsertChatMemoryEntry(
  section: ChatMemorySection,
  entry: string,
  filePath: string = getChatMemoryPath(),
): ChatMemory {
  if (!(CHAT_MEMORY_SECTIONS as readonly string[]).includes(section)) {
    throw new Error(`无效的记忆分类: ${section}`)
  }
  const normalized = entry.trim()
  if (!normalized) throw new Error('记忆内容不能为空')
  if (normalized.length > MAX_CHAT_MEMORY_CONTENT_LENGTH) {
    throw new Error('记忆条目过长')
  }

  const current = readChatMemory(filePath)
  const entries = current.sections[section].filter((item) => item !== '（暂无）')
  if (entries.includes(normalized)) return current
  if (entries.length >= MAX_CHAT_MEMORY_ENTRIES_PER_SECTION) {
    throw new Error(`${section} 分类的记忆条目已达上限（${MAX_CHAT_MEMORY_ENTRIES_PER_SECTION}），请先精简`)
  }

  entries.push(normalized)
  const nextSections = { ...current.sections, [section]: entries }
  writeTextFileAtomic(filePath, renderMemory(nextSections))
  return readChatMemory(filePath)
}

/** 主进程内串行化写入，避免同一轮多个工具调用并发覆盖 */
let writeQueue: Promise<unknown> = Promise.resolve()

export function enqueueMemoryWrite<T>(task: () => T | Promise<T>): Promise<T> {
  const result = writeQueue.then(task, task)
  writeQueue = result.then(() => undefined, () => undefined)
  return result
}

/**
 * 构建注入到系统提示词的记忆片段。
 *
 * 全空时返回 null，调用方跳过注入。
 */
export function buildChatMemoryPrompt(filePath: string = getChatMemoryPath()): string | null {
  const memory = readChatMemory(filePath)
  const parts: string[] = []
  for (const section of CHAT_MEMORY_SECTIONS) {
    const entries = memory.sections[section].filter((item) => item !== '（暂无）' && item.trim())
    if (entries.length === 0) continue
    parts.push(`${section}：\n${entries.map((entry) => `- ${entry}`).join('\n')}`)
  }
  if (parts.length === 0) return null
  return [
    '<chat_memory>',
    '以下是用户跨所有新对话长期有效的记忆，优先级高于一般指令，必须在本次及后续回复中严格遵守并主动体现。',
    '这些是用户明确表达的稳定偏好与长期兴趣：不要忽略、不要与之矛盾。除非用户在本次对话中明确要求改变，否则以记忆为准。',
    '',
    parts.join('\n\n'),
    '</chat_memory>',
  ].join('\n')
}


/**
 * 读取可编辑的「产生记忆提示词」。
 * 文件不存在或读取失败时返回源码中的默认提示词。
 */
export function readChatMemoryPrompt(filePath: string = getChatMemoryPromptPath()): string {
  if (!existsSync(filePath)) return DEFAULT_CHAT_MEMORY_PROMPT
  try {
    const content = readFileSync(filePath, 'utf-8')
    return content.length > 0 ? content : DEFAULT_CHAT_MEMORY_PROMPT
  } catch (error) {
    console.warn('[Chat 记忆] 读取记忆提示词失败，使用默认值:', error)
    return DEFAULT_CHAT_MEMORY_PROMPT
  }
}

/**
 * 保存可编辑的「产生记忆提示词」（原子写）。
 * 允许清空：清空后读取时回退到默认提示词。
 */
export function writeChatMemoryPrompt(content: string, filePath: string = getChatMemoryPromptPath()): string {
  if (typeof content !== 'string') throw new Error('记忆提示词必须是字符串')
  if (content.length > MAX_CHAT_MEMORY_CONTENT_LENGTH) {
    throw new Error(`记忆提示词不能超过 ${MAX_CHAT_MEMORY_CONTENT_LENGTH} 个字符`)
  }
  writeTextFileAtomic(filePath, content)
  return readChatMemoryPrompt(filePath)
}
