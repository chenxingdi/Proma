/**
 * 全局 Chat 记忆面板状态
 *
 * 只控制记忆面板的显隐；记忆内容由面板组件自行加载全局文件。
 * 所有 chat 会话共享一份记忆，与项目级记忆（WorkspaceMemory）完全独立。
 */

import { atom } from 'jotai'
import { activeChatSidebarAtom } from './chat-sidebar'

/** Chat 记忆面板是否打开（打开时自动关闭提示词侧栏） */
export const chatMemoryPanelOpenAtom = atom(
  (get): boolean => get(activeChatSidebarAtom) === 'memory',
  (_get, set, next: boolean) => {
    set(activeChatSidebarAtom, next ? 'memory' : null)
  },
)
