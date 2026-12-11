function intersection(a: DOMRect, b: DOMRect) {
  return (
    Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
    Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  )
}
/** Measure the projected public artwork after perspective, responsive layout, text fitting and clipping. */
export function inspectComposition(chapter: string) {
  const scope = document.querySelector<HTMLElement>('.depth-stage')
  const scene = document.querySelector<HTMLElement>('.depth-journey')
  const viewport = new DOMRect(0, 0, innerWidth, innerHeight)
  if (!scope || !scope.clientWidth || scene?.dataset.activeBeat !== chapter) return null
  const shapes = new Map<string, DOMRect>()
  for (const el of scope.querySelectorAll<HTMLElement>('[data-curation-chapter="' + chapter + '"]')) {
    if (el.closest('[data-exposure="off"]') || getComputedStyle(el).display === 'none') continue
    const key = el.dataset.curationText || el.dataset.curationLayer
    if (!key || key === 'caption' || key === 'background') continue
    const r = el.getBoundingClientRect()
    if (r.width && r.height) shapes.set(key, r)
  }
  const problems: string[] = []
  const main = shapes.get('main'),
    title = shapes.get('title')
  for (const [key, label] of [
    ['main', '主图'],
    ['title', '标题'],
  ] as const) {
    const rect = shapes.get(key)
    if (rect && intersection(rect, viewport) / (rect.width * rect.height) < 0.72)
      problems.push(label + '的可见面积不足 72%')
  }
  if (main && title && intersection(main, title) > 0.7 * title.width * title.height)
    problems.push('标题与主图大面积重叠')
  for (const [key, label] of [
    ['echo', '副图'],
    ['foreground', '左侧副图'],
  ] as const) {
    const rect = shapes.get(key)
    if (
      main &&
      rect &&
      intersection(rect, viewport) > 0 &&
      intersection(rect, main) > 0.89 * rect.width * rect.height
    )
      problems.push(label + '与主图几乎完全重叠')
  }
  return problems
}
