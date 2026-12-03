import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'bun:test'

const viewSource = readFileSync(new URL('./AgentSkillsView.tsx', import.meta.url), 'utf-8')
const toolbarSource = viewSource.slice(
  viewSource.indexOf('      {/* 工具条 */}'),
  viewSource.indexOf('      {/* 内容 */}'),
)

describe('Skills 工具条布局契约', () => {
  test('Given 右侧边栏被拖窄 When 工具条收缩 Then 搜索区可收缩且操作按钮保持单行', () => {
    const searchContainer = toolbarSource.match(/<div className="([^"]*flex-1[^"]*)">/)
    expect(searchContainer?.[1]).toContain('min-w-0')

    const searchInput = toolbarSource.match(/className="w-full([^"]*) bg-transparent/)
    expect(searchInput?.[1]).toContain('min-w-0')

    const buttonClasses = [
      'flex h-8 shrink-0 cursor-not-allowed items-center gap-1.5 whitespace-nowrap rounded-lg border border-dashed border-border/60 px-3 text-[13px] font-medium text-foreground/35',
      'flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border/60 bg-content-area px-3 text-[13px] font-medium text-foreground/80 shadow-sm transition-colors hover:bg-foreground/[0.04] disabled:cursor-not-allowed disabled:opacity-50',
      'flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border/60 bg-content-area px-3 text-[13px] font-medium text-foreground/80 shadow-sm transition-colors hover:bg-foreground/[0.04]',
      'flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:cursor-wait disabled:opacity-60',
    ]
    for (const className of buttonClasses) {
      expect(toolbarSource).toContain(`className="${className}"`)
    }
  })
})
