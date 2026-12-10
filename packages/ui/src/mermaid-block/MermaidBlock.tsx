/**
 * MermaidBlock - Mermaid 图表渲染组件
 *
 * 优先使用 beautiful-mermaid 渲染，遇到 beautiful-mermaid 不支持的图型时
 * 自动回退到官方 mermaid 渲染器。
 *
 * 渲染时序：
 *   流式输出 → 源码自然增长（零跳动）
 *   code 稳定 350ms → 后台 renderMermaid
 *   成功 → SVG 替换源码展示
 *   失败 → 保持源码展示
 *
 * 防竞态：generation 计数器，只有最新一代的渲染结果才会生效
 *
 * 缩放与平移：头部按钮负责缩放（缩小 / 重置 / 放大）；在图上按住鼠标
 * 拖动可平移浏览区域，光标显示 grab / grabbing。滚轮仍交给容器原生滚动。
 */

import * as React from 'react'
import type { DiagramColors, RenderOptions } from 'beautiful-mermaid'

interface MermaidBlockProps {
  /** mermaid 源码 */
  code: string
  /** 覆盖默认剪贴板实现（Electron 可注入主进程剪贴板） */
  onCopy?: (text: string) => Promise<void>
}

/** 防抖间隔（ms） */
const DEBOUNCE_MS = 350
/** 缩放范围 */
const ZOOM_MIN = 0.25
const ZOOM_MAX = 3
const ZOOM_STEP = 0.15
const INITIAL_SCALE = 1
/** 固定渲染字体，保证中英文节点宽度可预测，布局稳定。 */
const MERMAID_FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'
/** 加宽层间与同层间距，减少节点重叠并突出层级。 */
const NODE_LAYOUT = { padding: 48, nodeSpacing: 40, layerSpacing: 72 } as const
let mermaidRenderId = 0

function isDarkMode(): boolean {
  return document.documentElement.classList.contains('dark')
}

function getThemeOptions(themes: Record<string, DiagramColors>): RenderOptions {
  const colors = isDarkMode() ? themes['github-dark'] : themes['github-light']
  const layout: RenderOptions = {
    font: MERMAID_FONT,
    padding: NODE_LAYOUT.padding,
    nodeSpacing: NODE_LAYOUT.nodeSpacing,
    layerSpacing: NODE_LAYOUT.layerSpacing,
  }
  return colors ? { ...colors, ...layout } : layout
}

interface BranchPalette {
  fill: string
  stroke: string
  text: string
}

/** 柔和的分支配色：紫、蓝、绿、黄。深色主题用深填充和亮文字保持对比。 */
const LIGHT_BRANCH_PALETTES: readonly BranchPalette[] = [
  { fill: '#EDE9FE', stroke: '#A78BFA', text: '#4C1D95' },
  { fill: '#DBEAFE', stroke: '#60A5FA', text: '#1E3A8A' },
  { fill: '#DCFCE7', stroke: '#4ADE80', text: '#14532D' },
  { fill: '#FEF3C7', stroke: '#FBBF24', text: '#78350F' },
]

const DARK_BRANCH_PALETTES: readonly BranchPalette[] = [
  { fill: '#312E81', stroke: '#A78BFA', text: '#EDE9FE' },
  { fill: '#1E3A8A', stroke: '#60A5FA', text: '#DBEAFE' },
  { fill: '#14532D', stroke: '#4ADE80', text: '#DCFCE7' },
  { fill: '#78350F', stroke: '#FBBF24', text: '#FEF3C7' },
]

/** 同一节点始终得到同一组颜色；label 优先，id 兜底。 */
function paletteIndex(label: string, id: string): number {
  const key = label || id
  let hash = 0
  for (let index = 0; index < key.length; index++) {
    hash = (hash * 31 + key.charCodeAt(index)) | 0
  }
  return Math.abs(hash) % LIGHT_BRANCH_PALETTES.length
}

/** 把折线的拐角替换为二次贝塞尔平滑段，保留原有属性与箭头。 */
function curveEdgePoints(points: string): string {
  const vertices = points
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number)
  if (vertices.length < 4 || vertices.length % 2 !== 0) return ''

  const segments: string[] = [`M ${vertices[0]} ${vertices[1]}`]
  for (let index = 2; index < vertices.length; index += 2) {
    const currentX = vertices[index]
    const currentY = vertices[index + 1]
    const nextX = vertices[index + 2]
    const nextY = vertices[index + 3]
    if (currentX === undefined || currentY === undefined) break
    if (nextX === undefined || nextY === undefined) {
      segments.push(`L ${currentX} ${currentY}`)
    } else {
      segments.push(`Q ${currentX} ${currentY} ${(currentX + nextX) / 2} ${(currentY + nextY) / 2}`)
    }
  }
  return segments.join(' ')
}

/** 给 subgraph 外框与标题带加圆角并加粗，让层级边界更清楚。 */
function roundSubgroups(svg: string): string {
  return svg.replace(/<g class="subgraph"([^>]*)>([\s\S]*?)<\/g>/g, (group, attributes: string, inner: string) => {
    const rounded = inner.replace(/<rect\b([^>]*?)\/?>/g, (rect, rectAttributes: string) => {
      const styled = rectAttributes
        .replace(/\s+\b(?:rx|ry)="[^"]*"/g, '') + ` rx="12" ry="12" stroke-width="2.5"`
      return `<rect${styled}/>`
    })
    return `<g class="subgraph"${attributes}>${rounded}</g>`
  })
}

/** 对 beautiful-mermaid 的 SVG 做最小后处理：圆角节点、平滑连线、分支配色。 */
export function beautifyMermaidSvg(svg: string, dark: boolean): string {
  const palettes = dark ? DARK_BRANCH_PALETTES : LIGHT_BRANCH_PALETTES
  // 让 SVG 背景透明，露出容器的点阵背景。
  const transparent = svg.replace(/(<svg\b[^>]*\bstyle="[^"]*?)background:var\(--bg\)/, '$1background:transparent')
  return roundSubgroups(transparent)
    .replace(/<polyline\b([^>]*)\bpoints="([^"]+)"([^>]*)\/>/g, (match, before: string, points: string, after: string) => {
      const curve = curveEdgePoints(points)
      return curve ? `<path${before} d="${curve}"${after}/>` : match
    })
    .replace(/<g class="node"([^>]*)>([\s\S]*?)<\/g>/g, (group, attributes: string, inner: string) => {
      const label = attributes.match(/data-label="([^"]*)"/)?.[1] ?? ''
      const id = attributes.match(/data-id="([^"]*)"/)?.[1] ?? ''
      const palette = palettes[paletteIndex(label, id)]
      if (!palette) return group
      const tintedInner = inner
        .replace(/<rect\b([^>]*?)\/?>/g, (rect, rectAttributes: string) => {
          const attributes = rectAttributes
            .replace(/\s+\b(?:rx|ry)="[^"]*"/g, '') + ` rx="10" ry="10"`
          const styled = attributes
            .replace(/\bfill="[^"]*"/, `fill="${palette.fill}"`)
            .replace(/\bstroke="[^"]*"/, `stroke="${palette.stroke}"`)
          return `<rect${styled}/>`
        })
        .replace(/<polygon\b([^>]*?)\/?>/g, (polygon, polygonAttributes: string) => {
          const styled = polygonAttributes
            .replace(/\bfill="[^"]*"/, `fill="${palette.fill}"`)
            .replace(/\bstroke="[^"]*"/, `stroke="${palette.stroke}"`)
          return `<polygon${styled}/>`
        })
        .replace(/(<text\b[^>]*\bfill=")[^"]*(")/g, `$1${palette.text}$2`)
      return `<g class="node"${attributes}>${tintedInner}</g>`
    })
}

function isUsableSvg(svg: unknown): svg is string {
  if (typeof svg !== 'string' || !svg.includes('<svg')) return false
  if (/(?:^|[^a-z])(?:NaN|Infinity|-Infinity)(?:[^a-z]|$)/i.test(svg)) return false
  // mermaid 解析失败时会返回带错误标记的 SVG，需要识别后走兜底
  if (svg.includes('aria-roledescription="error"')) return false
  if (svg.includes('class="error-text"')) return false
  return true
}

async function renderWithOfficialMermaid(code: string): Promise<string> {
  const { default: mermaid } = await import('mermaid')
  const dark = isDarkMode()
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    // 解析/绘制失败时清理临时节点并抛错，而非把错误图注入 document.body
    // （后者会在页面底部残留一条孤立的 "Syntax error in text" bar）
    suppressErrorRendering: true,
    theme: dark ? 'dark' : 'default',
    flowchart: {
      htmlLabels: true,
      nodeSpacing: NODE_LAYOUT.nodeSpacing,
      rankSpacing: NODE_LAYOUT.layerSpacing,
      curve: 'basis',
      defaultRenderer: 'elk',
    },
    themeVariables: {
      background: dark ? '#0f172a' : '#ffffff',
      mainBkg: dark ? '#1e293b' : '#f8fafc',
      primaryColor: dark ? '#1e293b' : '#f8fafc',
      primaryTextColor: dark ? '#e2e8f0' : '#0f172a',
      primaryBorderColor: dark ? '#475569' : '#cbd5e1',
      lineColor: dark ? '#94a3b8' : '#64748b',
      textColor: dark ? '#e2e8f0' : '#0f172a',
    },
  })

  const id = `proma-mermaid-${Date.now()}-${mermaidRenderId++}`
  const { svg } = await mermaid.render(id, code)
  if (!isUsableSvg(svg)) throw new Error('Mermaid 输出了无效 SVG')
  return svg
}

async function renderMermaidSvg(code: string): Promise<string> {
  try {
    const { renderMermaidSVGAsync, THEMES } = await import('beautiful-mermaid')
    const svg = await renderMermaidSVGAsync(code, getThemeOptions(THEMES))
    if (isUsableSvg(svg)) return beautifyMermaidSvg(svg, isDarkMode())
  } catch {
    // beautiful-mermaid 只覆盖部分图型，不支持时交给官方 mermaid 兜底。
  }

  return renderWithOfficialMermaid(code)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

// ===== 图标（与 CodeBlock 一致） =====

const ICON_ATTRS = {
  width: 14, height: 14, viewBox: '0 0 24 24',
  fill: 'none', stroke: 'currentColor', strokeWidth: 2,
  strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
}
const copyIconPath = (
  <>
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </>
)
const checkIconPath = <polyline points="20 6 9 17 4 12" />
const zoomInPath = (
  <>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
    <line x1="11" y1="8" x2="11" y2="14" />
    <line x1="8" y1="11" x2="14" y2="11" />
  </>
)
const zoomOutPath = (
  <>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
    <line x1="8" y1="11" x2="14" y2="11" />
  </>
)
const fitIconPath = (
  <>
    <path d="M8 3H5a2 2 0 0 0-2 2v3" />
    <path d="M16 3h3a2 2 0 0 1 2 2v3" />
    <path d="M21 16v3a2 2 0 0 1-2 2h-3" />
    <path d="M3 16v3a2 2 0 0 0 2 2h3" />
  </>
)

// ===== 主组件 =====

export function MermaidBlock({ code, onCopy }: MermaidBlockProps): React.ReactElement {
  const [renderedSvg, setRenderedSvg] = React.useState<string | null>(null)
  const [copied, setCopied] = React.useState(false)
  const [scale, setScale] = React.useState<number>(INITIAL_SCALE)
  const panRef = React.useRef<HTMLDivElement | null>(null)
  /** 拖拽平移起点快照；为 null 表示当前未在拖拽 */
  const dragRef = React.useRef<{
    pointerId: number
    startX: number
    startY: number
    startScrollLeft: number
    startScrollTop: number
  } | null>(null)
  const [isPanning, setIsPanning] = React.useState(false)

  const codeRef = React.useRef(code)
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  /** generation 计数器：每次 code 变化递增，防止异步竞态 */
  const generationRef = React.useRef(0)

  codeRef.current = code

  const renderCurrentCode = React.useCallback(async (generation: number) => {
    try {
      const svg = await renderMermaidSvg(codeRef.current)
      if (generationRef.current !== generation) return
      setRenderedSvg(svg)
    } catch {
      if (generationRef.current === generation) setRenderedSvg(null)
    }
  }, [])

  // ==== 唯一的渲染 effect：全部走防抖，generation 防竞态 ====
  React.useEffect(() => {
    // 每次 code 变化递增 generation，作废所有旧的异步渲染
    generationRef.current++
    const currentGen = generationRef.current

    if (debounceRef.current) clearTimeout(debounceRef.current)
    setRenderedSvg(null)
    setScale(INITIAL_SCALE)
    debounceRef.current = setTimeout(() => {
      void renderCurrentCode(currentGen)
    }, DEBOUNCE_MS)

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [code, renderCurrentCode])

  // ---- 主题变化：重新渲染当前 code ----
  React.useEffect(() => {
    const observer = new MutationObserver(() => {
      generationRef.current++
      void renderCurrentCode(generationRef.current)
    })
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [renderCurrentCode])

  const handleZoomIn = React.useCallback(() => {
    setScale((prev) => clamp(prev + ZOOM_STEP, ZOOM_MIN, ZOOM_MAX))
  }, [])
  const handleZoomOut = React.useCallback(() => {
    setScale((prev) => clamp(prev - ZOOM_STEP, ZOOM_MIN, ZOOM_MAX))
  }, [])
  const handleZoomReset = React.useCallback(() => setScale(INITIAL_SCALE), [])

  /** 一键缩放到刚好完整显示图宽，省去反复点缩小。 */
  const handleFit = React.useCallback(() => {
    const container = panRef.current
    if (!container) return
    const svg = container.querySelector('svg')
    const naturalWidth = svg?.viewBox.baseVal.width
    if (!naturalWidth) return
    const available = container.clientWidth - 32
    setScale(clamp(available / naturalWidth, ZOOM_MIN, ZOOM_MAX))
    container.scrollLeft = 0
    container.scrollTop = 0
  }, [])

  const handlePointerDown = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    // 只响应主键，且必须点在滚动容器上（头部按钮在容器外）
    if (event.button !== 0 || !panRef.current) return
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startScrollLeft: panRef.current.scrollLeft,
      startScrollTop: panRef.current.scrollTop,
    }
    setIsPanning(true)
    event.currentTarget.setPointerCapture(event.pointerId)
  }, [])

  const handlePointerMove = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId || !panRef.current) return
    panRef.current.scrollLeft = drag.startScrollLeft - (event.clientX - drag.startX)
    panRef.current.scrollTop = drag.startScrollTop - (event.clientY - drag.startY)
  }, [])

  const handlePointerUp = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    setIsPanning(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }, [])

  const handleCopy = React.useCallback(async () => {
    try {
      await (onCopy ? onCopy(code) : navigator.clipboard.writeText(code))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      console.error('[MermaidBlock] 复制失败:', error)
    }
  }, [code])

  const zoomPercent = Math.round(scale * 100)

  return (
    <div className="mermaid-block-wrapper group/mermaid rounded-lg overflow-hidden my-2 border border-border/50">
      {/* 头部栏 */}
      <div className="flex items-center justify-between h-[34px] px-2 py-1 bg-muted/60 text-muted-foreground text-xs">
        <span className="font-medium select-none">Mermaid</span>
        <div className="flex items-center gap-1">
          {renderedSvg && (
            <div className="flex items-center gap-0.5 mr-2">
              <button type="button" onClick={handleFit} className="p-0.5 rounded hover:bg-foreground/10 transition-colors" title="适应宽度">
                <svg {...ICON_ATTRS}>{fitIconPath}</svg>
              </button>
              <button type="button" onClick={handleZoomOut} className="p-0.5 rounded hover:bg-foreground/10 transition-colors" title="缩小">
                <svg {...ICON_ATTRS}>{zoomOutPath}</svg>
              </button>
              <button type="button" onClick={handleZoomReset} className="px-1 py-0.5 rounded hover:bg-foreground/10 transition-colors min-w-[40px] text-center tabular-nums" title="重置缩放">
                {zoomPercent}%
              </button>
              <button type="button" onClick={handleZoomIn} className="p-0.5 rounded hover:bg-foreground/10 transition-colors" title="放大">
                <svg {...ICON_ATTRS}>{zoomInPath}</svg>
              </button>
            </div>
          )}
          <button type="button" onClick={handleCopy} className="flex items-center gap-1.5 px-1.5 py-0.5 rounded hover:bg-foreground/10 transition-colors text-muted-foreground hover:text-foreground">
            <svg {...ICON_ATTRS}>{copied ? checkIconPath : copyIconPath}</svg>
            <span>{copied ? '已复制' : '复制'}</span>
          </button>
        </div>
      </div>

      <div className="overflow-hidden">
        {!renderedSvg ? (
          <pre
            className="mermaid-block-scroll overflow-x-auto p-4 m-0 text-[13px] leading-[1.6] bg-muted/30 text-foreground/80"
          >
            <code>{code}</code>
          </pre>
        ) : (
          <div
            ref={panRef}
            className="mermaid-block-scroll mermaid-dot-grid overflow-auto min-h-[180px]"
            style={{ cursor: isPanning ? 'grabbing' : 'grab', userSelect: 'none' }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <div className="flex w-max min-w-full items-center p-4 min-h-[180px]">
              <div
                className="mermaid-svg mx-auto inline-block [&>svg]:block [&>svg]:h-auto"
                style={{ zoom: scale }}
                dangerouslySetInnerHTML={{ __html: renderedSvg }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
