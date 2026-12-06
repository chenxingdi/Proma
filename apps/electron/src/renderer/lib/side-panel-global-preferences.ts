/**
 * 右侧侧边栏的全局偏好迁移。
 *
 * 旧版本把侧边栏开合、宽度和分栏比例按 sessionId 存储，切换会话会回到各自的
 * 位置。用户级偏好应当是全局的，因此首次读取全局键时从最近更新的旧会话记录
 * 迁移一次；之后所有会话共享同一份状态。
 */

export interface SidePanelLayout {
  width: number
  hasOpenedWideWorkspace: boolean
  widePanelWidthOverride: number | null
}

export interface SidePanelPreferenceSources {
  getItem: (key: string) => string | null
  sessionUpdatedAt: Readonly<Record<string, number>>
}

export const SIDE_PANEL_OPEN_LEGACY_KEY = 'proma-agent-sidepanel-open-by-session'
export const SIDE_PANEL_LAYOUT_LEGACY_KEY = 'proma-agent-workspace-layout-by-session'
export const SIDE_PANEL_SPLIT_RATIO_LEGACY_KEY = 'proma-agent-workspace-split-ratio-by-session'

export const SIDE_PANEL_OPEN_KEY = 'proma-agent-sidepanel-open'
export const SIDE_PANEL_LAYOUT_KEY = 'proma-agent-workspace-layout'
export const SIDE_PANEL_SPLIT_RATIO_KEY = 'proma-agent-workspace-split-ratio'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readJson(sources: SidePanelPreferenceSources, key: string): unknown {
  const raw = sources.getItem(key)
  if (raw === null) return undefined
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

function pickLatest<T>(
  sources: SidePanelPreferenceSources,
  legacyKey: string,
  isValid: (value: unknown) => value is T,
): T | undefined {
  const stored = readJson(sources, legacyKey)
  if (!isRecord(stored)) return undefined
  const entries = Object.entries(stored)
    .filter((entry): entry is [string, T] => isValid(entry[1]))
    .sort(([idA], [idB]) => (sources.sessionUpdatedAt[idB] ?? 0) - (sources.sessionUpdatedAt[idA] ?? 0))
  return entries[0]?.[1]
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean'
}

function isLayout(value: unknown): value is SidePanelLayout {
  if (!isRecord(value)) return false
  if (typeof value.width !== 'number' || !Number.isFinite(value.width) || value.width <= 0) return false
  if (typeof value.hasOpenedWideWorkspace !== 'boolean') return false
  return value.widePanelWidthOverride === null
    || typeof value.widePanelWidthOverride === 'number' && Number.isFinite(value.widePanelWidthOverride) && value.widePanelWidthOverride > 0
}

function isSplitRatio(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

/** 把旧会话级记录中的最近值迁移到全局键，返回迁移后的值供 atom 初始化使用。 */
export function resolveSidePanelPreference<T>(
  sources: SidePanelPreferenceSources,
  globalKey: string,
  legacyKey: string,
  isValid: (value: unknown) => value is T,
  fallback: T,
): T {
  const global = readJson(sources, globalKey)
  if (isValid(global)) return global
  return pickLatest(sources, legacyKey, isValid) ?? fallback
}

/** 判断当前偏好来源是否仍是旧版按会话存储，便于迁移后清理。 */
export function hasLegacySidePanelPreference(sources: SidePanelPreferenceSources): boolean {
  return [SIDE_PANEL_OPEN_LEGACY_KEY, SIDE_PANEL_LAYOUT_LEGACY_KEY, SIDE_PANEL_SPLIT_RATIO_LEGACY_KEY]
    .some((key) => isRecord(readJson(sources, key)))
}

/** 从存储中读取并校验侧边栏开合偏好。 */
export function resolveSidePanelOpen(sources: SidePanelPreferenceSources, fallback = true): boolean {
  return resolveSidePanelPreference(sources, SIDE_PANEL_OPEN_KEY, SIDE_PANEL_OPEN_LEGACY_KEY, isBoolean, fallback)
}

/** 从存储中读取并校验侧边栏布局偏好。 */
export function resolveSidePanelLayout(
  sources: SidePanelPreferenceSources,
  fallback: SidePanelLayout,
): SidePanelLayout {
  return resolveSidePanelPreference(sources, SIDE_PANEL_LAYOUT_KEY, SIDE_PANEL_LAYOUT_LEGACY_KEY, isLayout, fallback)
}

/** 从存储中读取并校验双栏分屏比例偏好。 */
export function resolveSidePanelSplitRatio(sources: SidePanelPreferenceSources, fallback = 0.5): number {
  return resolveSidePanelPreference(sources, SIDE_PANEL_SPLIT_RATIO_KEY, SIDE_PANEL_SPLIT_RATIO_LEGACY_KEY, isSplitRatio, fallback)
}
