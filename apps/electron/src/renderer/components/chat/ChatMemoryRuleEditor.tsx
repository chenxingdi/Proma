/**
 * ChatMemoryRuleEditor - 记忆规则编辑器
 *
 * 编辑「模型判断何时写入记忆」的系统提示词。
 * 保存后下一次对话生效；清空内容可恢复为内置默认规则。
 */

import * as React from 'react'
import { toast } from 'sonner'
import { Loader2, RotateCcw, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { MAX_CHAT_MEMORY_CONTENT_LENGTH } from '@proma/shared'

const AUTO_SAVE_DELAY = 800

export function ChatMemoryRuleEditor(): React.ReactElement {
  const [draft, setDraft] = React.useState('')
  const [loading, setLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [dirty, setDirty] = React.useState(false)

  const draftRef = React.useRef('')
  const saveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const savingRef = React.useRef(false)

  const persist = React.useCallback(async (): Promise<void> => {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      const saved = await window.electronAPI.saveChatMemoryPrompt(draftRef.current)
      setDraft(saved)
      draftRef.current = saved
      setDirty(false)
    } catch (error) {
      console.error('[Chat 记忆] 保存记忆规则失败:', error)
      toast.error('记忆规则保存失败')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }, [])

  React.useEffect(() => {
    let cancelled = false
    window.electronAPI.getChatMemoryPrompt()
      .then((loaded) => {
        if (cancelled) return
        setDraft(loaded)
        draftRef.current = loaded
        setDirty(false)
      })
      .catch((error) => {
        if (cancelled) return
        console.error('[Chat 记忆] 加载记忆规则失败:', error)
        toast.error('记忆规则加载失败')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  React.useEffect(() => () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
  }, [])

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

  const handleReset = React.useCallback((): void => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    setDraft('')
    draftRef.current = ''
    setDirty(true)
    void persist()
    toast.success('已恢复默认记忆规则')
  }, [persist])

  const overLimit = draft.length > MAX_CHAT_MEMORY_CONTENT_LENGTH

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    )
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 p-3">
      <p className="text-xs text-muted-foreground">
        这段规则决定模型判断「什么该记、什么不该记」。保存后下一次对话生效；清空可恢复默认。
      </p>
      <Textarea
        value={draft}
        onChange={(event) => handleChange(event.target.value)}
        className="flex-1 min-h-[220px] resize-none font-mono text-xs"
        aria-label="记忆规则提示词"
      />
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => void persist()} disabled={saving || overLimit}>
          <Save className="size-3.5" />
          立即保存
        </Button>
        <Button variant="ghost" size="sm" onClick={handleReset} disabled={saving}>
          <RotateCcw className="size-3.5" />
          恢复默认
        </Button>
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{saving ? '保存中…' : (dirty ? '有未保存的修改' : '修改后自动保存')}</span>
        <span className={overLimit ? 'text-destructive' : undefined}>
          {draft.length} / {MAX_CHAT_MEMORY_CONTENT_LENGTH}
        </span>
      </div>
      {overLimit && <p className="text-xs text-destructive">内容超出上限，请精简后再保存。</p>}
    </div>
  )
}
