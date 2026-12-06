import { describe, expect, test, beforeEach } from 'bun:test'
import { createStore } from 'jotai'
import { agentSidePanelOpenAtom, agentSidePanelLayoutAtom, agentSidePanelSplitRatioAtom, migrateSidePanelPreferencesAtom, agentSessionsAtom } from '../atoms/agent-atoms'

describe('侧边栏全局 atom 迁移', () => {
  beforeEach(() => {
    const mem = new Map<string,string>()
    Object.defineProperty(globalThis, 'window', { value: { localStorage: { getItem: (k)=>mem.get(k)??null, setItem: (k,v)=>mem.set(k,v), removeItem:(k)=>mem.delete(k) } }, configurable: true })
    mem.set('proma-agent-sidepanel-open-by-session', JSON.stringify({ s1: true, s2: false }))
    mem.set('proma-agent-workspace-layout-by-session', JSON.stringify({ s1: { width: 400, hasOpenedWideWorkspace: false, widePanelWidthOverride: null }, s2: { width: 700, hasOpenedWideWorkspace: true, widePanelWidthOverride: 800 } }))
    mem.set('proma-agent-workspace-split-ratio-by-session', JSON.stringify({ s1: 0.4, s2: 0.66 }))
  })

  test('迁移选择最新会话的值并写入全局键', () => {
    const store = createStore()
    store.set(agentSessionsAtom, [{ id: 's1', updatedAt: 1 }, { id: 's2', updatedAt: 9 }] as never)
    store.set(migrateSidePanelPreferencesAtom)
    expect(store.get(agentSidePanelOpenAtom)).toBe(false)
    expect(store.get(agentSidePanelLayoutAtom).width).toBe(700)
    expect(store.get(agentSidePanelSplitRatioAtom)).toBe(0.66)
  })
})
