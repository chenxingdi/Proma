import { describe, expect, test } from 'bun:test'
import {
  resolveSidePanelLayout,
  resolveSidePanelOpen,
  resolveSidePanelSplitRatio,
  SIDE_PANEL_LAYOUT_KEY,
  SIDE_PANEL_OPEN_KEY,
  SIDE_PANEL_SPLIT_RATIO_KEY,
  type SidePanelPreferenceSources,
} from './side-panel-global-preferences'

function sources(items: Record<string, string>, updatedAt: Record<string, number> = {}): SidePanelPreferenceSources {
  return {
    getItem: (key) => items[key] ?? null,
    sessionUpdatedAt: updatedAt,
  }
}

describe('右侧侧边栏全局偏好迁移', () => {
  test('全局键存在时直接使用全局值，不受旧会话记录影响', () => {
    const store = sources({
      [SIDE_PANEL_OPEN_KEY]: JSON.stringify(false),
      'proma-agent-sidepanel-open-by-session': JSON.stringify({ old: true }),
    }, { old: 10 })
    expect(resolveSidePanelOpen(store, true)).toBe(false)
  })

  test('全局键缺失时从最近更新的旧会话迁移开合状态', () => {
    const store = sources({
      'proma-agent-sidepanel-open-by-session': JSON.stringify({ older: true, newer: false }),
    }, { older: 1, newer: 9 })
    expect(resolveSidePanelOpen(store, true)).toBe(false)
  })

  test('全局键缺失时迁移最近会话的布局与分屏比例', () => {
    const store = sources({
      'proma-agent-workspace-layout-by-session': JSON.stringify({
        older: { width: 300, hasOpenedWideWorkspace: false, widePanelWidthOverride: null },
        newer: { width: 720, hasOpenedWideWorkspace: true, widePanelWidthOverride: 800 },
      }),
      'proma-agent-workspace-split-ratio-by-session': JSON.stringify({ older: 0.3, newer: 0.65 }),
    }, { older: 1, newer: 9 })
    expect(resolveSidePanelLayout(store, { width: 460, hasOpenedWideWorkspace: false, widePanelWidthOverride: null })).toEqual({
      width: 720,
      hasOpenedWideWorkspace: true,
      widePanelWidthOverride: 800,
    })
    expect(resolveSidePanelSplitRatio(store, 0.5)).toBe(0.65)
  })

  test('非法或空数据回退到默认值', () => {
    const store = sources({
      [SIDE_PANEL_LAYOUT_KEY]: '{not json',
      [SIDE_PANEL_SPLIT_RATIO_KEY]: JSON.stringify('bad'),
      'proma-agent-sidepanel-open-by-session': JSON.stringify({ old: 'yes' }),
    }, { old: 1 })
    expect(resolveSidePanelOpen(store, true)).toBe(true)
    expect(resolveSidePanelLayout(store, { width: 460, hasOpenedWideWorkspace: false, widePanelWidthOverride: null })).toEqual({
      width: 460,
      hasOpenedWideWorkspace: false,
      widePanelWidthOverride: null,
    })
    expect(resolveSidePanelSplitRatio(store, 0.5)).toBe(0.5)
  })
})
