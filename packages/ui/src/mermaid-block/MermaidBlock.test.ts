import { describe, expect, test } from 'bun:test'
import { beautifyMermaidSvg } from './MermaidBlock'

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
<polyline class="edge" data-from="A" data-to="B" points="10,20 10,60 50,60 50,100" fill="none" stroke="#ccc" marker-end="url(#arrowhead)" />
<polyline class="edge" data-from="B" data-to="C" points="50,100 90,140" fill="none" stroke="#ccc" marker-end="url(#arrowhead)" />
<g class="node" data-id="A" data-label="开始" data-shape="rectangle">
  <rect x="0" y="0" width="60" height="30" rx="0" ry="0" fill="var(--_node-fill)" stroke="var(--_node-stroke)" />
  <text x="30" y="15" fill="var(--_text)">开始</text>
</g>
<g class="node" data-id="B" data-label="判断" data-shape="diamond">
  <polygon points="30,60 60,90 30,120 0,90" fill="var(--_node-fill)" stroke="var(--_node-stroke)" />
  <text x="30" y="90" fill="var(--_text)">判断</text>
</g>
</svg>`

const SUBGRAPH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
<g class="subgraph" data-id="group1" data-label="Group">
  <rect x="0" y="0" width="120" height="160" rx="0" ry="0" fill="var(--_group-fill)" stroke="var(--_node-stroke)" />
  <rect x="0" y="0" width="120" height="28" rx="0" ry="0" fill="var(--_group-hdr)" stroke="var(--_node-stroke)" />
  <text x="12" y="18" font-weight="bold" fill="var(--_text-sec)">Group</text>
</g>
</svg>`

const LIGHT_FILLS = ['#EDE9FE', '#DBEAFE', '#DCFCE7', '#FEF3C7']
const DARK_FILLS = ['#312E81', '#1E3A8A', '#14532D', '#78350F']

describe('Mermaid SVG 美化', () => {
  test('Given 折线边 When 美化 Then 输出平滑曲线路径并保留箭头属性', () => {
    const result = beautifyMermaidSvg(SAMPLE_SVG, false)
    expect(result).not.toContain('polyline')
    expect(result).toContain('<path class="edge"')
    expect(result).toContain('Q 10 60')
    expect(result).toContain('marker-end="url(#arrowhead)"')
  })

  test('Given 直角节点 When 美化 Then 矩形节点带圆角', () => {
    const result = beautifyMermaidSvg(SAMPLE_SVG, false)
    const rect = result.match(/<rect[^>]*>/)?.[0] ?? ''
    expect(rect).toContain('rx="10"')
    expect(rect).toContain('ry="10"')
    expect(rect.match(/rx=/g)).toHaveLength(1)
  })

  test('Given 节点 When 美化 Then 按标签稳定分配柔和配色', () => {
    const first = beautifyMermaidSvg(SAMPLE_SVG, false)
    const second = beautifyMermaidSvg(SAMPLE_SVG, false)
    expect(first).toBe(second)

    for (const fill of LIGHT_FILLS) {
      if (first.includes(`fill="${fill}"`)) return
    }
    throw new Error('未找到预期的柔和配色')
  })

  test('Given 深色模式 When 美化 Then 节点使用深色填充与浅色文字', () => {
    const result = beautifyMermaidSvg(SAMPLE_SVG, true)
    for (const fill of DARK_FILLS) {
      if (result.includes(`fill="${fill}"`)) return
    }
    throw new Error('未找到预期的深色配色')
  })

  test('Given 深色模式 When 美化 Then 节点文字使用亮色', () => {
    const result = beautifyMermaidSvg(SAMPLE_SVG, true)
    const texts = result.match(/<text[^>]*fill="[^"]+"/g) ?? []
    expect(texts).toHaveLength(2)
    for (const text of texts) {
      const fill = text.match(/fill="([^"]+)"/)?.[1]
      expect(['#EDE9FE', '#DBEAFE', '#DCFCE7', '#FEF3C7'].includes(fill ?? '')).toBe(true)
    }
  })

  test('Given 非节点区域 When 美化 Then 不改动原有内容', () => {
    const result = beautifyMermaidSvg(SAMPLE_SVG, false)
    expect(result).toContain('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">')
    expect(result).toContain('data-from="A" data-to="B"')
    expect(result).toContain('data-shape="diamond"')
  })

  test('Given 自带背景的 SVG When 美化 Then 背景透明以显示点阵', () => {
    const svg = '<svg style="background:var(--bg);--bg:#ffffff"><g class="node" data-id="A" data-label="A"><rect fill="x" stroke="y" /></g></svg>'
    const result = beautifyMermaidSvg(svg, false)
    expect(result).toContain('background:transparent')
    expect(result).not.toContain('background:var(--bg)')
  })

  test('Given 分组框 When 美化 Then 外框和标题带带圆角并加粗边框', () => {
    const result = beautifyMermaidSvg(SUBGRAPH_SVG, false)
    const groupRects = result.match(/<g class="subgraph"[\s\S]*?<\/g>/)?.[0] ?? ''
    const rects = groupRects.match(/<rect[^>]*>/g) ?? []
    expect(rects).toHaveLength(2)
    for (const rect of rects) {
      expect(rect).toContain('rx="12"')
      expect(rect).toContain('ry="12"')
      expect(rect).toContain('stroke-width="2.5"')
    }
  })
})
