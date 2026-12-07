/**
 * 全局 MCP 配置文件监听器
 *
 * 监听 global-mcp.json 所在目录，兼容配置首次创建、删除重建及原子替换。
 * 全局 MCP 变更后通知渲染进程刷新 MCP 列表与能力状态。
 *
 * 过滤无关文件并使用 500ms 防抖，避免临时文件和高频写入重复通知。
 */

import { watch } from 'node:fs'
import type { FSWatcher } from 'node:fs'
import { basename, dirname } from 'node:path'
import { BrowserWindow } from 'electron'
import { AGENT_IPC_CHANNELS } from '@proma/shared'
import { getGlobalMcpPath } from './config-paths'

const DEBOUNCE_MS = 500

let watcher: FSWatcher | null = null
let debounceTimer: ReturnType<typeof setTimeout> | null = null

/** 启动全局 MCP 配置监听；重复启动时先关闭旧监听。 */
export function startGlobalMcpWatcher(): void {
  stopGlobalMcpWatcher()

  try {
    const filePath = getGlobalMcpPath()
    const targetName = basename(filePath)
    const currentWatcher = watch(dirname(filePath), (_eventType, filename) => {
      if (watcher !== currentWatcher) return
      if (filename != null && filename.toString() !== targetName) return

      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
        if (watcher !== currentWatcher) return
        debounceTimer = null
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) {
            win.webContents.send(AGENT_IPC_CHANNELS.CAPABILITIES_CHANGED)
          }
        }
        console.log('[全局 MCP 监听] 配置变更，已通知渲染进程')
      }, DEBOUNCE_MS)
    })
    watcher = currentWatcher

    currentWatcher.on('error', (err) => {
      if (watcher !== currentWatcher) return
      console.error('[全局 MCP 监听] 运行时错误，关闭监听:', err)
      stopGlobalMcpWatcher()
    })

    console.log('[全局 MCP 监听] 已启动')
  } catch (err) {
    stopGlobalMcpWatcher()
    console.error('[全局 MCP 监听] 启动失败:', err)
  }
}

/** 停止监听并取消尚未广播的防抖回调。 */
export function stopGlobalMcpWatcher(): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  const currentWatcher = watcher
  watcher = null
  if (currentWatcher) {
    try { currentWatcher.close() } catch { /* 已关闭 */ }
    console.log('[全局 MCP 监听] 已停止')
  }
}
