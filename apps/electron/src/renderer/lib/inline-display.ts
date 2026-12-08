/**
 * 正文内嵌可视化的识别与解析。
 *
 * 只识别带固定语言标记的代码块，不依据内容猜测，避免误判普通 JSON / CSV。
 * 校验逻辑复用工具结果边界的领域函数，保证正文与工具结果走同一套规则。
 */

import { validateChartData, validateTableData } from '@/components/agent/tool-result-renderers/display-envelope'
import type { ChartData, TableData } from '@proma/ui'

/** 语言标记：与系统提示词约定一致 */
export const INLINE_CHART_LANGUAGE = 'proma-chart'
export const INLINE_TABLE_LANGUAGE = 'proma-table'

/** 从代码块 className 中取出语言标记，例如 language-proma-chart → proma-chart */
export function codeBlockLanguage(className: string | undefined): string | undefined {
  if (!className) return undefined
  const match = className.match(/(?:^|\s)language-([^\s]+)/)
  return match?.[1]
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** 解析 ```proma-chart 代码块；JSON 非法或数据非法时返回 null，调用方回退普通代码块。 */
export function parseInlineChart(code: string): ChartData | null {
  const value = parseJson(code)
  return value === undefined ? null : validateChartData(value)
}

/** 解析 ```proma-table 代码块；JSON 非法或数据非法时返回 null，调用方回退普通代码块。 */
export function parseInlineTable(code: string): TableData | null {
  const value = parseJson(code)
  return value === undefined ? null : validateTableData(value)
}
