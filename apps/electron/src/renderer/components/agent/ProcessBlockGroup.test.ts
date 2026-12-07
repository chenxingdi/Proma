import { describe, expect, test } from 'bun:test'
import { buildAssistantTurnRenderItems } from './ProcessBlockGroup'
import type { SDKContentBlock } from '@proma/shared'

const text = (value: string): SDKContentBlock => ({ type: 'text', text: value })
const tool = (id: string, name: string): SDKContentBlock => ({ type: 'tool_use', id, name, input: {} })

describe('buildAssistantTurnRenderItems 地图块浮出', () => {
  test('地图工具块从过程组浮出，保留原始 index', () => {
    const blocks: SDKContentBlock[] = [
      tool('t1', 'mcp__amap__maps_geo'),
      tool('t2', 'mcp__map__show_map'),
      tool('t3', 'mcp__amap__maps_text_search'),
      text('最终答案'),
    ]
    const items = buildAssistantTurnRenderItems(blocks)
    const standalone = items.filter((item) => item.type === 'block' && item.item.block.type === 'tool_use')
    expect(standalone).toHaveLength(1)
    const mapItem = standalone[0]
    if (mapItem?.type !== 'block') throw new Error('地图块未浮出')
    expect(mapItem.item.index).toBe(1)
    expect((mapItem.item.block as { name: string }).name).toBe('mcp__map__show_map')
  })

  test('没有地图工具时行为不变：工具块仍在过程组内', () => {
    const blocks: SDKContentBlock[] = [
      tool('t1', 'mcp__amap__maps_geo'),
      tool('t2', 'Read'),
      text('最终答案'),
    ]
    const items = buildAssistantTurnRenderItems(blocks)
    expect(items.every((item) => item.type === 'block' || item.type === 'process-group')).toBe(true)
    const groups = items.filter((item) => item.type === 'process-group')
    expect(groups).toHaveLength(1)
    if (groups[0]?.type === 'process-group') {
      expect(groups[0].items).toHaveLength(2)
      expect(groups[0].items[0]?.index).toBe(0)
      expect(groups[0].items[1]?.index).toBe(1)
    }
  })
})
