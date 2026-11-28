/**
 * Chat 内置记忆工具：remember_preference
 *
 * 让模型在对话中识别到用户表达的稳定偏好/要求时，自动写入全局 chat 记忆文件。
 * 写入内容受分类枚举、条目长度与条数上限约束，不做任意文件写权限开放。
 */

import type { ToolCall, ToolResult, ToolDefinition } from '@proma/core'
import type { ChatToolMeta } from '@proma/shared'
import { CHAT_MEMORY_SECTIONS } from '@proma/shared'
import { enqueueMemoryWrite, readChatMemoryPrompt, upsertChatMemoryEntry } from '../chat-memory-service'

/** 工具 id 与 chat-tools.json 中已预留的开关一致 */
export const MEMORY_TOOL_ID = 'memory'
export const MEMORY_TOOL_NAME = 'remember_preference'

export const MEMORY_TOOL_META: ChatToolMeta = {
  id: MEMORY_TOOL_ID,
  name: '记忆',
  description: '把用户的稳定偏好与要求写入长期记忆（所有对话共享）',
  params: [
    {
      name: 'section',
      type: 'string',
      description: `记忆分类，取值：${CHAT_MEMORY_SECTIONS.join(' / ')}`,
      required: true,
      enum: [...CHAT_MEMORY_SECTIONS],
    },
    {
      name: 'entry',
      type: 'string',
      description: '要记住的偏好内容，用一句简洁、可独立理解的话表达',
      required: true,
    },
  ],
  icon: 'Brain',
  category: 'builtin',
  executorType: 'builtin',
}

export const MEMORY_TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: MEMORY_TOOL_NAME,
    description: 'Save a durable user preference or long-term interest to chat memory shared by ALL future conversations. You MUST call this tool IMMEDIATELY in the current reply whenever the user states a stable preference, corrects your behavior for the future, or mentions a topic they are consistently interested in — never wait until the conversation ends, never ask for permission. These memories are read and obeyed in every new chat. Do NOT save one-off task instructions or sensitive information.',
    parameters: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          enum: [...CHAT_MEMORY_SECTIONS],
          description: `Memory category: ${CHAT_MEMORY_SECTIONS.join(', ')}`,
        },
        entry: {
          type: 'string',
          description: 'A concise, self-contained statement of the preference to remember',
        },
      },
      required: ['section', 'entry'],
    },
  },
]

/** 动态读取用户可编辑的记忆提示词，供 registry 注入系统提示词 */
export function getMemorySystemPromptAppend(): string {
  return readChatMemoryPrompt()
}

/** 记忆工具始终可用（无需外部凭据） */
export function isMemoryToolAvailable(): boolean {
  return true
}

const MEMORY_TOOL_NAMES = new Set([MEMORY_TOOL_NAME])

export function isMemoryToolCall(toolName: string): boolean {
  return MEMORY_TOOL_NAMES.has(toolName)
}

/**
 * 执行记忆写入。
 *
 * filePath 仅用于测试注入；生产环境使用默认全局记忆路径。
 */
export async function executeMemoryTool(
  toolCall: ToolCall,
  filePath?: string,
): Promise<ToolResult> {
  const section = toolCall.arguments.section
  const entry = toolCall.arguments.entry

  if (typeof section !== 'string' || !(CHAT_MEMORY_SECTIONS as readonly string[]).includes(section)) {
    return {
      toolCallId: toolCall.id,
      content: `参数错误: section 必须是以下之一：${CHAT_MEMORY_SECTIONS.join('、')}`,
      isError: true,
    }
  }
  if (typeof entry !== 'string' || entry.trim().length === 0) {
    return {
      toolCallId: toolCall.id,
      content: '参数错误: entry 不能为空',
      isError: true,
    }
  }

  try {
    const result = await enqueueMemoryWrite(() =>
      upsertChatMemoryEntry(section as (typeof CHAT_MEMORY_SECTIONS)[number], entry, filePath),
    )
    const count = result.sections[section as (typeof CHAT_MEMORY_SECTIONS)[number]].length
    return {
      toolCallId: toolCall.id,
      content: `已记住（${section}）：${entry.trim()}。当前该分类共 ${count} 条。`,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      toolCallId: toolCall.id,
      content: `记忆写入失败: ${message}`,
      isError: true,
    }
  }
}
