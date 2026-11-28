/**
 * ChatMemoryPanel - 全局 Chat 记忆面板（内嵌侧栏）
 *
 * 查看并编辑所有 chat 会话共享的记忆文件。
 * 版式与提示词侧栏一致：顶部标题栏、分类列表、编辑区、底部状态行。
 * 助手会在识别到稳定偏好时自动写入；用户也可在此手动编辑。
 * 与项目级记忆（WorkspaceMemory / AGENTS.md）完全无关。
 */

import * as React from 'react'
import { useAtom } from 'jotai'
import { toast } from 'sonner'
import { Brain, Loader2, Plus, Save, Trash2, X } from 'lucide-react'
import {
  CHAT_MEMORY_SECTIONS,
  MAX_CHAT_MEMORY_CONTENT_LENGTH,
  type ChatMemory,
  type ChatMemorySection,
} from '@proma/shared'
import { chatMemoryPanelOpenAtom } from '@/atoms/chat-memory'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import {
  isChatMemoryEmpty,
  normalizeEntries,
  replaceChatMemorySection,
} from '@/lib/chat-memory-editor'

const AUTO_SAVE_DELAY = 800

export function ChatMemoryPanel(): React.ReactElement {
  const [open, setOpen] = useAtom(chatMemoryPanelOpenAtom)

  const [memory, setMemory] = React.useState<ChatMemory | null>(null)
  const [content, setContent] = React.useState('')
  const [selectedSection, setSelectedSection] = React.useState<ChatMemorySection>('回复语言')
  const [entryDraft, setEntryDraft] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [dirty, setDirty] = React.useState(false)

  const contentRef = React.useRef('')
  const saveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const savingRef = React.useRef(false)

  const persist = React.useCallback(async (nextContent?: string): Promise<void> => {
    if (savingRef.current) return
    const target = nextContent ?? contentRef.current
    savingRef.current = true
    setSaving(true)
    try {
      const saved = await window.electronAPI.saveChatMemory(target)
      setMemory(saved)
      contentRef.current = saved.content
      setContent(saved.content)
      setDirty(false)
    } catch (error) {
      console.error('[Chat 记忆] 保存失败:', error)
      toast.error('记忆保存失败')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }, [])

  React.useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    window.electronAPI.getChatMemory()
      .then((loaded) => {
        if (cancelled) return
        setMemory(loaded)
        setContent(loaded.content)
        contentRef.current = loaded.content
        setDirty(false)
      })
      .catch((error) => {
        if (cancelled) return
        console.error('[Chat 记忆] 加载失败:', error)
        toast.error('记忆加载失败')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [open])

  const closePanel = React.useCallback((): void => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
      if (dirty) void persist()
    }
    setOpen(false)
  }, [dirty, persist, setOpen])

  React.useEffect(() => () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
  }, [])

  const currentEntries = React.useMemo(
    () => normalizeEntries(memory?.sections[selectedSection]),
    [memory, selectedSection]
  )

  React.useEffect(() => {
    setEntryDraft(currentEntries.join('\n'))
  }, [selectedSection, currentEntries])

  const applyContent = React.useCallback((nextContent: string): void => {
    setContent(nextContent)
    contentRef.current = nextContent
    setDirty(true)
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null
      void persist()
    }, AUTO_SAVE_DELAY)
  }, [persist])

  const handleSaveSection = React.useCallback((): void => {
    const entries = entryDraft
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
    const nextContent = replaceChatMemorySection(contentRef.current, selectedSection, entries)
    applyContent(nextContent)
  }, [entryDraft, selectedSection, applyContent])

  const handleAddEntry = React.useCallback((): void => {
    const entry = entryDraft.trim()
    if (!entry) {
      toast.info('请先输入记忆内容')
      return
    }
    const entries = [...currentEntries, entry]
    const nextContent = replaceChatMemorySection(contentRef.current, selectedSection, entries)
    applyContent(nextContent)
    setEntryDraft('')
  }, [entryDraft, currentEntries, selectedSection, applyContent])

  const handleDeleteEntry = React.useCallback((entry: string): void => {
    const entries = currentEntries.filter((item) => item !== entry)
    const nextContent = replaceChatMemorySection(contentRef.current, selectedSection, entries)
    applyContent(nextContent)
  }, [currentEntries, selectedSection, applyContent])

  const overLimit = content.length > MAX_CHAT_MEMORY_CONTENT_LENGTH
  const empty = memory ? isChatMemoryEmpty(memory.sections) : true

  if (!open) return <></>

  return (
    <div className="w-[300px] h-full flex flex-col bg-background border-l shrink-0 titlebar-no-drag">
      <div className="flex items-center justify-between h-12 px-3 border-b shrink-0">
        <span className="flex items-center gap-2 text-sm font-medium">
          <Brain className="size-4" />
          对话记忆
        </span>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={closePanel} title="关闭">
          <X className="size-4" />
        </Button>
      </div>

      <ScrollArea className="max-h-[240px] shrink-0">
        <div className="py-1">
          {CHAT_MEMORY_SECTIONS.map((section) => {
            const entries = normalizeEntries(memory?.sections[section])
            const active = section === selectedSection
            return (
              <div
                key={section}
                className={cn(
                  'flex items-center gap-1 px-3 py-1.5 cursor-pointer transition-colors',
                  active ? 'bg-accent/50' : 'hover:bg-muted/50'
                )}
                onClick={() => setSelectedSection(section)}
              >
                <span className="flex-1 min-w-0 text-sm truncate">{section}</span>
                <span className="text-[11px] text-muted-foreground shrink-0">{entries.length}</span>
              </div>
            )
          })}
        </div>
      </ScrollArea>

      <Separator />

      {loading ? (
        <div className="flex flex-1 items-center justify-center text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : (
        <>
          <ScrollArea className="max-h-[180px] shrink-0 border-b">
            <div className="py-1 px-3 space-y-1">
              {currentEntries.length === 0 ? (
                <p className="text-xs text-muted-foreground py-1">这一分类还没有记忆</p>
              ) : (
                currentEntries.map((entry) => (
                  <div key={entry} className="flex items-center gap-1 group">
                    <span className="flex-1 min-w-0 text-xs text-foreground/80 break-all">{entry}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5 shrink-0 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive"
                      onClick={() => handleDeleteEntry(entry)}
                      title="删除这条记忆"
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                ))
              )}
            </div>
          </ScrollArea>

          <div className="flex-1 min-h-0 flex flex-col overflow-y-auto p-3 gap-2">
            <label className="text-xs font-medium text-muted-foreground">
              添加或编辑「{selectedSection}」记忆（每行一条），保存后自动生效
            </label>
            <Textarea
              value={entryDraft}
              onChange={(event) => setEntryDraft(event.target.value)}
              placeholder={'例如：用英文回复\n例如：简洁一点，少用术语'}
              className="flex-1 min-h-[120px] resize-none text-sm"
              aria-label="记忆内容"
            />
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={handleAddEntry} disabled={!entryDraft.trim() || overLimit}>
                <Plus className="size-3.5" />
                追加一条
              </Button>
              <Button variant="outline" size="sm" onClick={handleSaveSection} disabled={overLimit}>
                保存此分类
              </Button>
            </div>
            {overLimit && (
              <p className="text-xs text-destructive">内容超出上限，请精简后再保存。</p>
            )}
          </div>
        </>
      )}

      <div className="border-t px-3 py-2.5 shrink-0 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {saving ? <Loader2 className="size-3 animate-spin" /> : <Save className="size-3" />}
          {saving ? '保存中…' : (dirty ? '有未保存的修改' : (empty ? '还没有记忆内容' : '已保存，修改后自动保存'))}
        </span>
        <span className={cn('text-xs text-muted-foreground', overLimit && 'text-destructive')}>
          {content.length} / {MAX_CHAT_MEMORY_CONTENT_LENGTH}
        </span>
      </div>
    </div>
  )
}
