/**
 * Chat 记忆编辑器辅助函数
 *
 * 只替换 Markdown 中指定二级标题分类下的条目块，保留其余内容原样，
 * 避免编辑一个分类时覆盖用户在文件里手写的其他内容。
 * 与项目级记忆（WorkspaceMemory / AGENTS.md）完全无关。
 */

import { CHAT_MEMORY_SECTIONS, type ChatMemorySection } from '@proma/shared'

/** 把某个分类的条目列表渲染为 Markdown 二级标题块 */
function renderSectionBlock(section: ChatMemorySection, entries: string[]): string {
  const lines = [`## ${section}`]
  if (entries.length > 0) {
    lines.push(...entries.map((entry) => `- ${entry}`))
  } else {
    lines.push('- （暂无）')
  }
  return lines.join('\n')
}

/**
 * 替换 Markdown 中指定分类的内容。
 *
 * 行为约定：
 * - 分类已存在：只替换该分类从 `## 分类` 到下一个任意 `## ` 标题之间的内容。
 * - 分类不存在：在文末追加该分类块，前面补一个空行。
 * - 其他分类与文件头保持不变；条目为 undefined 视为空分类。
 */
export function replaceChatMemorySection(
  content: string,
  section: ChatMemorySection,
  entries: string[],
): string {
  const lines = content.split(/\r?\n/)
  const heading = `## ${section}`
  const start = lines.findIndex(
    (line) => line.trim() === heading
  )

  const block = renderSectionBlock(section, entries)

  if (start === -1) {
    const trimmed = content.replace(/\s+$/, '')
    return `${trimmed}\n\n${block}\n`
  }

  let end = lines.length
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i]
    if (line && line.startsWith('## ')) {
      end = i
      break
    }
  }

  const before = lines.slice(0, start)
  const after = lines.slice(end)
  const merged = [...before, ...block.split('\n'), ...after].join('\n')
  return merged.replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '') + '\n'
}

/** 从分类条目列表中移除「（暂无）」占位项 */
export function normalizeEntries(entries: string[] | undefined): string[] {
  if (!entries) return []
  return entries.filter((entry) => entry !== '（暂无）')
}

/** 是否为空记忆（所有分类均无条目） */
export function isChatMemoryEmpty(sections: Record<ChatMemorySection, string[]>): boolean {
  return CHAT_MEMORY_SECTIONS.every(
    (section) => normalizeEntries(sections[section]).length === 0
  )
}
