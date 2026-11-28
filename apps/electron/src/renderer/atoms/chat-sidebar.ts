/**
 * Chat 侧栏互斥状态
 *
 * 提示词与对话记忆共用同一个右侧侧栏位置，同一时间只显示一个页面。
 * 这是唯一状态源；promptSidebarOpenAtom / chatMemoryPanelOpenAtom 均为派生 atom。
 */

import { atom } from 'jotai'

/** 当前打开的 chat 侧栏页面 */
export type ActiveChatSidebar = 'prompt' | 'memory'

/** 当前打开的侧栏；null 表示全部收起 */
export const activeChatSidebarAtom = atom<ActiveChatSidebar | null>(null)
