import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

type Point = { x: number; y: number }
type Lens = Point & { scale: number }
type Pinch = { center: Point; distance: number; lens: Lens }

const FIT: Lens = { x: 0, y: 0, scale: 1 }
const MAX_ZOOM = 4
const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value))

function measure(points: Map<number, Point>) {
  if (points.size !== 2) return null
  const [a, b] = points.values()
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  }
}

export function usePhotoGestures(active: string | null, onSwipe: (direction: number) => void, onGesture: () => void) {
  const viewport = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const points = useRef(new Map<number, Point>())
  const start = useRef<Point | null>(null)
  const pinch = useRef<Pinch | null>(null)
  const lens = useRef(FIT)
  const [view, setView] = useState(FIT)

  function setLens(next: Lens) {
    const box = viewport.current
    const photo = image.current
    if (!box || !photo || next.scale < 1.01) {
      if (lens.current !== FIT) {
        lens.current = FIT
        setView(FIT)
      }
      return
    }
    const scale = Math.min(MAX_ZOOM, next.scale)
    const maxX = Math.max(0, (photo.offsetWidth * scale - box.clientWidth) / 2)
    const maxY = Math.max(0, (photo.offsetHeight * scale - box.clientHeight) / 2)
    const bounded = { scale, x: clamp(next.x, maxX), y: clamp(next.y, maxY) }
    const previous = lens.current
    if (previous.scale === bounded.scale && previous.x === bounded.x && previous.y === bounded.y) return
    lens.current = bounded
    setView(bounded)
  }

  useLayoutEffect(() => {
    lens.current = FIT
    setView(FIT)
    points.current.clear()
    start.current = null
    pinch.current = null
    const box = viewport.current
    if (!box || !active || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setLens(lens.current))
    observer.observe(box)
    return () => observer.disconnect()
  }, [active])

  function zoomAround(value: number, focus?: Point, target = focus, origin = lens.current) {
    const bounds = viewport.current?.getBoundingClientRect()
    const scale = Math.min(MAX_ZOOM, Math.max(1, value))
    if (!bounds || !focus || !target) {
      setLens({ ...FIT, scale })
      return
    }
    const center = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 }
    const ratio = scale / origin.scale
    setLens({
      scale,
      x: target.x - center.x - (focus.x - center.x - origin.x) * ratio,
      y: target.y - center.y - (focus.y - center.y - origin.y) * ratio,
    })
  }

  function toggleZoom(point?: Point) {
    onGesture()
    if (lens.current.scale > 1) setLens(FIT)
    else zoomAround(2.25, point)
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!active || event.button !== 0 || (event.pointerType === 'mouse' && lens.current.scale === 1) || points.current.size >= 2) return
    const point = { x: event.clientX, y: event.clientY }
    points.current.set(event.pointerId, point)
    event.currentTarget.setPointerCapture(event.pointerId)
    if (points.current.size === 1) start.current = event.pointerType !== 'mouse' && lens.current.scale === 1 ? point : null
    const pair = measure(points.current)
    if (pair) {
      start.current = null
      pinch.current = { ...pair, lens: lens.current }
      onGesture()
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const previous = points.current.get(event.pointerId)
    if (!previous) return
    points.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const baseline = pinch.current
    const pair = measure(points.current)
    if (baseline && pair) {
      zoomAround(baseline.lens.scale * pair.distance / baseline.distance, baseline.center, pair.center, baseline.lens)
      return
    }
    if (lens.current.scale > 1) {
      setLens({ scale: lens.current.scale, x: lens.current.x + event.clientX - previous.x, y: lens.current.y + event.clientY - previous.y })
    }
  }

  function endPointer(event: ReactPointerEvent<HTMLDivElement>) {
    if (!points.current.delete(event.pointerId)) return
    pinch.current = null
    const began = start.current
    start.current = null
    if (!began || event.type !== 'pointerup' || points.current.size) return
    const dx = event.clientX - began.x
    const dy = event.clientY - began.y
    if (Math.abs(dx) > 56 && Math.abs(dx) > 1.5 * Math.abs(dy)) onSwipe(dx < 0 ? 1 : -1)
  }

  return {
    image, viewport, view, toggleZoom,
    interaction: {
      onPointerDown, onPointerMove, onPointerUp: endPointer, onPointerCancel: endPointer,
      onLostPointerCapture: endPointer,
    },
  }
}
