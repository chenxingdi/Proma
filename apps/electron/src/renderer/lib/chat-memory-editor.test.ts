import { expect, test } from 'bun:test'
import {
  isChatMemoryEmpty,
  normalizeEntries,
  replaceChatMemorySection,
} from './chat-memory-editor'

test('Given 规范化记忆 When 替换一个分类 Then 只改该块并保留其他分类', () => {
  const content = [
    '# Chat 记忆',
    '',
    '## 回复语言',
    '- 用英文回复',
    '',
    '## 表达风格',
    '- 简单易懂',
    '',
    '## 禁忌',
    '- 不要写代码',
    '',
  ].join('\n')

  const result = replaceChatMemorySection(content, '回复语言', ['用中文回复', '简洁一点'])

  expect(result).toContain('## 回复语言')
  expect(result).toContain('- 用中文回复')
  expect(result).toContain('- 简洁一点')
  expect(result).not.toContain('- 用英文回复')
  expect(result).toContain('## 表达风格')
  expect(result).toContain('- 简单易懂')
  expect(result).toContain('## 禁忌')
  expect(result).toContain('- 不要写代码')
})

test('Given 分类为空 When 替换 Then 写入暂无占位项', () => {
  const content = '# Chat 记忆\n\n## 回复语言\n- 用英文回复\n'
  const result = replaceChatMemorySection(content, '回复语言', [])
  expect(result).toContain('## 回复语言')
  expect(result).toContain('- （暂无）')
  expect(result).not.toContain('- 用英文回复')
})

test('Given 分类不存在 When 替换 Then 在文末追加分类块', () => {
  const content = '# Chat 记忆\n\n## 回复语言\n- 用英文回复\n'
  const result = replaceChatMemorySection(content, '术语偏好', ['用 React 不用 Vue'])
  expect(result).toContain('## 回复语言')
  expect(result).toContain('## 术语偏好')
  expect(result).toContain('- 用 React 不用 Vue')
})

test('Given 分类块后紧跟下一个标题 When 替换 Then 不会吞掉下一个分类', () => {
  const content = '# Chat 记忆\n## 表达风格\n- 简洁\n## 禁忌\n- 不说废话\n'
  const result = replaceChatMemorySection(content, '表达风格', ['详细展开'])
  expect(result).toContain('## 表达风格')
  expect(result).toContain('- 详细展开')
  expect(result).not.toContain('- 简洁')
  expect(result).toContain('## 禁忌')
  expect(result).toContain('- 不说废话')
})

test('Given 含暂无占位 When 归一化 Then 占位项被移除', () => {
  expect(normalizeEntries(['（暂无）', '用英文', '简洁'])).toEqual(['用英文', '简洁'])
  expect(normalizeEntries(undefined)).toEqual([])
})

test('Given 所有分类为空 When 判断 Then 返回 true', () => {
  const empty = {
    回复语言: ['（暂无）'],
    表达风格: [],
    术语偏好: [],
    禁忌: [],
    感兴趣话题: [],
    其他: [],
  }
  expect(isChatMemoryEmpty(empty)).toBe(true)
  expect(isChatMemoryEmpty({ ...empty, 其他: ['记得叫我老王'] })).toBe(false)
})
