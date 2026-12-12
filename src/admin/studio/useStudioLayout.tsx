import { useEffect, useState, type KeyboardEvent, type PointerEvent } from 'react'

export type StudioPanel = 'left' | 'right' | 'film'
type PanelPreference = { open: boolean; size: number }
type Preferences = Record<StudioPanel, PanelPreference>
const storageKey = 'childhood-studio-layout-v331'
const limits: Record<StudioPanel, [number, number]> = {
  left: [144, 350],
  right: [190, 430],
  film: [130, 410],
}
const defaults: Preferences = {
  left: { open: true, size: 170 },
  right: { open: true, size: 222 },
  film: { open: false, size: 258 },
}
const constrain = (panel: StudioPanel, n: number) =>
  Math.min(limits[panel][1], Math.max(limits[panel][0], Math.round(n)))

function restoreLayout(): Preferences {
  const narrow = matchMedia('(max-width: 760px)').matches
  const baseline = narrow
    ? { ...defaults, left: { ...defaults.left, open: false }, right: { ...defaults.right, open: false } }
    : defaults
  try {
    const previous = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    const read = (key: StudioPanel) => ({
      size:
        typeof previous?.[key]?.size === 'number' && Number.isFinite(previous[key].size)
          ? constrain(key, previous[key].size)
          : baseline[key].size,
      open: typeof previous?.[key]?.open === 'boolean' ? previous[key].open : baseline[key].open,
    })
    const previousLayout = { left: read('left'), right: read('right'), film: read('film') }
    if (narrow && previousLayout.right.open) previousLayout.left.open = false
    return previousLayout
  } catch {
    return baseline
  }
}

export function useStudioLayout() {
  const [panels, setPanels] = useState(restoreLayout)
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 760px)').matches)
  useEffect(() => {
    const query = matchMedia('(max-width: 760px)')
    function resizeViewport() {
      setNarrow(query.matches)
      if (query.matches)
        setPanels((old) => old.left.open && old.right.open
          ? { ...old, left: { ...old.left, open: false } } : old)
    }
    query.addEventListener('change', resizeViewport)
    return () => query.removeEventListener('change', resizeViewport)
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(panels))
    } catch {
      /* Space preferences are optional when storage is disabled. */
    }
  }, [panels])
  const openPanel = (panel: StudioPanel, open?: boolean) =>
    setPanels((old) => {
      const visible = open ?? !old[panel].open
      const next = { ...old, [panel]: { ...old[panel], open: visible } }
      if (visible && matchMedia('(max-width: 760px)').matches) {
        if (panel !== 'left') next.left = { ...old.left, open: false }
        if (panel !== 'right') next.right = { ...old.right, open: false }
      }
      return next
    })
  const resize = (panel: StudioPanel, size: number) =>
    setPanels((old) => {
      const next = constrain(panel, size)
      return old[panel].size === next ? old : { ...old, [panel]: { ...old[panel], size: next } }
    })
  return { panels, openPanel, resize, narrow }
}

export function StudioResize({
  panel,
  size,
  resize,
}: {
  panel: StudioPanel
  size: number
  resize: (size: number) => void
}) {
  const horizontal = panel === 'film'
  const inverse = panel !== 'left' ? -1 : 1
  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return
    const element = event.currentTarget
    const origin = horizontal ? event.clientY : event.clientX
    element.focus({ preventScroll: true })
    element.setPointerCapture(event.pointerId)
    element.dataset.resizing = 'true'
    const move = (event: globalThis.PointerEvent) => {
      const offset = (horizontal ? event.clientY : event.clientX) - origin
      resize(size + offset * inverse)
    }
    const cleanup = () => {
      element.removeEventListener('pointermove', move)
      element.removeEventListener('lostpointercapture', cleanup)
      delete element.dataset.resizing
    }
    element.addEventListener('pointermove', move)
    element.addEventListener('lostpointercapture', cleanup)
  }
  function keyboard(event: KeyboardEvent) {
    const up = horizontal ? 'ArrowUp' : 'ArrowLeft'
    const down = horizontal ? 'ArrowDown' : 'ArrowRight'
    const distance = event.shiftKey ? 30 : 12
    if (event.key === up) resize(size - distance * inverse)
    else if (event.key === down) resize(size + distance * inverse)
    else if (event.key === 'Home') resize(limits[panel][0])
    else if (event.key === 'End') resize(limits[panel][1])
    else return
    event.preventDefault()
  }
  return (
    <div
      role="separator"
      tabIndex={0}
      className={'studio-resize studio-resize-' + panel}
      aria-label={
        horizontal ? '调整摄影胶卷高度' : panel === 'left' ? '调整章节面板宽度' : '调整属性面板宽度'
      }
      aria-controls={'studio-' + panel}
      aria-orientation={horizontal ? 'horizontal' : 'vertical'}
      aria-valuemin={limits[panel][0]}
      aria-valuemax={limits[panel][1]}
      aria-valuenow={size}
      onPointerDown={start}
      onDoubleClick={() => resize(defaults[panel].size)}
      onKeyDown={keyboard}
    />
  )
}
