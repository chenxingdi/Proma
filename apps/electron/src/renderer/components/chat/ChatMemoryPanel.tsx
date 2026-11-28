/**
 * ChatMemoryPanel - 全局 Chat 记忆面板
 *
 * 查看并编辑所有 chat 会话共享的记忆文件。
 * 助手会在识别到稳定偏好时自动写入；用户也可在此手动编辑。
 * 与项目级记忆（WorkspaceMemory / AGENTS.md）完全无关。
 */

import * as React from 'react'
import { useAtom } from 'jotai'
import { toast } from 'sonner'
import { Brain, Loader2, Save } from 'lucide-react'
import { CHAT_MEMORY_SECTIONS, MAX_CHAT_MEMORY_CONTENT_LENGTH, type ChatMemory } from '@proma/shared'
import { chatMemoryPanelOpenAtom } from '@/atoms/chat-memory'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'

/** 自动保存防抖延迟（毫秒） */
const AUTO_SAVE_DELAY = 800

export function ChatMemoryPanel(): React.ReactElement {
  const [open, setOpen] = useAtom(chatMemoryPanelOpenAtom)

  const [memory, setMemory] = React.useState<ChatMemory | null>(null)
  const [draft, setDraft] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [dirty, setDirty] = React.useState(false)

  const draftRef = React.useRef('')
  const saveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const savingRef = React.useRef(false)

  const persist = React.useCallback(async (): Promise<void> => {
    if (savingRef.current) return
    const content = draftRef.current
    savingRef.current = true
    setSaving(true)
    try {
      const saved = await window.electronAPI.saveChatMemory(content)
      setMemory(saved)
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
        setDraft(loaded.content)
        draftRef.current = loaded.content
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

  const handleOpenChange = React.useCallback((nextOpen: boolean): void => {
    if (!nextOpen && dirty && saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
      void persist()
    }
    setOpen(nextOpen)
  }, [dirty, persist, setOpen])

  const handleChange = React.useCallback((value: string): void => {
    setDraft(value)
    draftRef.current = value
    setDirty(true)
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null
      void persist()
    }, AUTO_SAVE_DELAY)
  }, [persist])

  React.useEffect(() => () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
  }, [])

  const overLimit = draft.length > MAX_CHAT_MEMORY_CONTENT_LENGTH

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent side="right" className="w-[460px] sm:max-w-[460px] flex flex-col">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <Brain className="size-4" />
            对话记忆
          </SheetTitle>
          <SheetDescription>
            所有对话共享这份记忆，助手会在你表达稳定偏好时自动写入。也可以在这里手动编辑。
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 min-h-0 flex flex-col gap-3 mt-4">
          {loading ? (
            <div className="flex flex-1 items-center justify-center text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : (
            <>
              {memory && CHAT_MEMORY_SECTIONS.some((s) => memory.sections[s].length > 0) && (
                <div className="rounded-lg border border-border/60 bg-muted/30 p-3 text-xs space-y-1.5 max-h-[160px] overflow-auto">
                  <p className="font-medium text-foreground/80 mb-1">已记住的偏好</p>
                  {CHAT_MEMORY_SECTIONS.flatMap((section) =>
                    memory.sections[section]
                      .filter((item) => item !== '（暂无）')
                      .map((entry) => (
                        <p key={`${section}-${entry}`} className="text-muted-foreground">
                          <span className="text-foreground/70">{section}：</span>{entry}
                        </p>
                      )),
                  )}
                </div>
              )}
              <Textarea
                value={draft}
                onChange={(event) => handleChange(event.target.value)}
                placeholder={'# Chat 记忆\n\n## 回复语言\n- 用英文回复\n\n## 表达风格\n- 简单易懂，少用术语'}
                className="flex-1 min-h-[240px] resize-none font-mono text-xs"
                aria-label="对话记忆内容"
              />
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  {saving ? <Loader2 className="size-3 animate-spin" /> : <Save className="size-3" />}
                  {saving ? '保存中…' : (dirty ? '有未保存的修改' : '修改后自动保存')}
                </span>
                <span className={overLimit ? 'text-destructive' : undefined}>
                  {draft.length} / {MAX_CHAT_MEMORY_CONTENT_LENGTH}
                </span>
              </div>
              {overLimit && (
                <p className="text-xs text-destructive">内容超出上限，请精简后再保存。</p>
              )}
              <Button variant="outline" size="sm" onClick={() => void persist()} disabled={saving || overLimit}>
                立即保存
              </Button>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
