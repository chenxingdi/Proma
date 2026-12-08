/**
 * ToolResultRenderer — 工具结果分发渲染器
 *
 * 优先解析通用显示信封并按 kind 分发到对应组件；
 * 解析失败时保留原有工具名 switch 作为兜底。
 */

import * as React from 'react'
import { BashResultRenderer } from './bash-result'
import { ReadResultRenderer } from './read-result'
import { EditResultRenderer } from './edit-result'
import { WriteResultRenderer } from './write-result'
import { GrepResultRenderer } from './grep-result'
import { GlobResultRenderer } from './glob-result'
import { WebSearchResultRenderer } from './web-search-result'
import { WebFetchResultRenderer } from './web-fetch-result'
import { TaskGetResultRenderer } from './task-get-result'
import { TaskListResultRenderer } from './task-list-result'
import { DefaultResultRenderer } from './default-result'
import { MapResultRenderer } from './map-result'
import { isMapToolName, parseMapResult } from './map-result-parse'
import { parseDisplayEnvelope } from './display-envelope'
import type { PromaDisplayKind, PromaDisplayPayload } from './display-envelope'
import type { WebImageResult } from '@proma/shared'
import { ChartBlock, MermaidBlock, TableBlock } from '@proma/ui'

export interface ToolResultRendererProps {
  toolName: string
  input: Record<string, unknown>
  result: string
  isError: boolean
  basePath?: string
  images?: WebImageResult[]
}

/** 显示层注册表：每种 kind 对应一个只接收已校验数据的渲染组件。 */
interface DisplayComponentProps<K extends PromaDisplayKind> {
  payload: Extract<PromaDisplayPayload, { kind: K }>
}

type DisplayComponent<K extends PromaDisplayKind> = React.ComponentType<DisplayComponentProps<K>>

/** 地图渲染桥接：把已校验的 MapData 还原为 result 字符串交给现有 MapResultRenderer。 */
function MapDisplayBridge({ payload }: DisplayComponentProps<'map'>): React.ReactElement {
  const { title, data } = payload
  const result = JSON.stringify({
    type: 'proma-map',
    ...(title ? { title } : {}),
    ...data,
  })
  return <MapResultRenderer result={result} isError={false} />
}

/** Mermaid：直接渲染已校验的源码。 */
function MermaidDisplayBridge({ payload }: DisplayComponentProps<'mermaid'>): React.ReactElement {
  return <MermaidBlock code={payload.data.code} />
}

/** 图表：ChartBlock 接收 ChartData。 */
function ChartDisplayBridge({ payload }: DisplayComponentProps<'chart'>): React.ReactElement {
  return <ChartBlock data={payload.data} />
}

/** 表格：TableBlock 接收 TableData。 */
function TableDisplayBridge({ payload }: DisplayComponentProps<'table'>): React.ReactElement {
  return <TableBlock data={payload.data} />
}

/** kind 到渲染组件的映射；新增 kind 时在这里补齐。 */
const DISPLAY_REGISTRY: { [K in PromaDisplayKind]: DisplayComponent<K> } = {
  map: MapDisplayBridge,
  mermaid: MermaidDisplayBridge,
  chart: ChartDisplayBridge,
  table: TableDisplayBridge,
}

/** 按 kind 分发到注册表组件。使用判别联合收窄，避免 any 与运行时重复校验。 */
function DisplayDispatcher({ payload }: { payload: PromaDisplayPayload }): React.ReactElement {
  switch (payload.kind) {
    case 'map':
      return <DISPLAY_REGISTRY.map payload={payload} />
    case 'mermaid':
      return <DISPLAY_REGISTRY.mermaid payload={payload} />
    case 'chart':
      return <DISPLAY_REGISTRY.chart payload={payload} />
    case 'table':
      return <DISPLAY_REGISTRY.table payload={payload} />
  }
}

export function ToolResultRenderer({ toolName, input, result, isError, basePath, images }: ToolResultRendererProps): React.ReactElement {
  if (!isError) {
    // 通用显示信封优先：解析成功走注册表，失败保留原有工具名兜底
    const display = parseDisplayEnvelope(result)
    if (display) return <DisplayDispatcher payload={display} />

    // 旧地图协议：由兼容层转成内部 MapPayload 后走同一地图卡片
    if (isMapToolName(toolName) && parseMapResult(result)) {
      return <MapResultRenderer result={result} isError={isError} />
    }
  } else if (isMapToolName(toolName)) {
    return <MapResultRenderer result={result} isError={isError} />
  }

  switch (toolName) {
    case 'Bash':
      return <BashResultRenderer result={result} isError={isError} input={input} />
    case 'Read':
      return <ReadResultRenderer result={result} isError={isError} input={input} />
    case 'Edit':
      return <EditResultRenderer result={result} isError={isError} input={input} basePath={basePath} />
    case 'Write':
      return <WriteResultRenderer result={result} isError={isError} input={input} />
    case 'Grep':
      return <GrepResultRenderer result={result} isError={isError} input={input} />
    case 'Glob':
      return <GlobResultRenderer result={result} isError={isError} />
    case 'WebSearch':
      return <WebSearchResultRenderer result={result} isError={isError} images={images} />
    case 'WebFetch':
      return <WebFetchResultRenderer result={result} isError={isError} images={images} />
    case 'TaskGet':
      return <TaskGetResultRenderer result={result} isError={isError} />
    case 'TaskList':
      return <TaskListResultRenderer result={result} isError={isError} />
    default:
      return <DefaultResultRenderer result={result} isError={isError} />
  }
}

export { CollapsibleResult } from './collapsible-result'
