import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Hand, Maximize2, Minus, Plus, ScanLine } from 'lucide-react'
import type { ArchiveData } from '../data'
import { chapterNames, type ChapterId } from '../data/chapters'
import { isSlot, type Device, type ElementKey, type Slot } from './studio/model'
import './canvas.css'

const screens = { desktop: [1440, 900], tablet: [820, 1024], mobile: [390, 844] } as const
const zoomLevels = [0.1, 0.15, 0.2, 0.25, 0.33, 0.4, 0.5, 0.6, 0.67, 0.75, 0.85, 1, 1.25, 1.5, 2]
const expandedMargin = 20

type Props = {
  archive: ArchiveData
  chapter?: ChapterId
  device: Device
  paused?: boolean
  readOnly?: boolean
  initialRoute?: string
  title?: string
  selected?: ElementKey
  auditId?: string
  bare?: boolean
  locked?: readonly ElementKey[]
  onInspection?: (notes: string[], auditId: string) => void
  onSelect?: (key: ElementKey) => void
  onClearSelection?: () => void
  onPreviewChapter?: (chapter: ChapterId) => void
  onDoubleClick?: (key: ElementKey) => void
  onDrag?: (key: ElementKey, x: number, y: number) => void
  onResize?: (key: Slot, factor: number) => void
  onFocusExit?: () => void
  onKeyCommand?: (name: 'undo' | 'redo' | 'focus') => void
}

export default function StudioCanvas({
  archive,
  chapter = 'opening',
  device,
  paused = false,
  readOnly = true,
  initialRoute = '/',
  title = '首页实时预览',
  selected,
  onSelect,
  onClearSelection,
  onPreviewChapter,
  onDoubleClick,
  onDrag,
  onResize,
  locked,
  auditId,
  onInspection,
  onFocusExit,
  onKeyCommand,
  bare = false,
}: Props) {
  const canvas = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const openFull = useRef<HTMLButtonElement>(null)
  const exitFull = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  const [token] = useState(() => crypto.randomUUID())
  const [ready, setReady] = useState(0)
  const [fit, setFit] = useState(0.4)
  const [fixedZoom, setFixedZoom] = useState<number>()
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [hand, setHand] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [fullscreen, setFullscreen] = useState<'native' | 'overlay' | null>(null)
  const full = Boolean(fullscreen)
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const sent = useRef<ArchiveData | null>(null)
  const [width, height] = screens[device]
  const centered = full || bare
  const zoom = centered ? fit : (fixedZoom ?? fit)
  const isAudit = !!auditId
  const chrome = !bare && !isAudit && !full
  const edit = paused && !full
  const lockedKeys = locked?.join(',') ?? ''
  const shortcuts = Boolean(onFocusExit || onKeyCommand || fullscreen === 'overlay')

  useEffect(() => {
    const box = viewport.current!
    function resize() {
      const margin = isAudit ? 0 : expandedMargin
      setFit(
        Math.min(
          Math.max(1, box.clientWidth - margin) / width,
          Math.max(1, box.clientHeight - margin) / height,
          2,
        ),
      )
    }
    const observer = new ResizeObserver(resize)
    observer.observe(box)
    resize()
    return () => observer.disconnect()
  }, [width, height, isAudit])

  useEffect(() => {
    const sync = () =>
      setFullscreen((previous) =>
        previous === 'overlay'
          ? previous
          : document.fullscreenElement === canvas.current
            ? 'native'
            : null,
      )
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  useEffect(() => {
    if (full) {
      restoreFocus.current = true
      exitFull.current?.focus({ preventScroll: true })
    } else if (restoreFocus.current) {
      restoreFocus.current = false
      openFull.current?.focus({ preventScroll: true })
    }
  }, [full])

  useEffect(() => {
    if (fullscreen !== 'overlay') return
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation()
        setFullscreen(null)
      } else if (event.key === 'Tab' && event.target === exitFull.current) {
        event.preventDefault()
        frame.current?.focus({ preventScroll: true })
      }
    }
    window.addEventListener('keydown', close, true)
    return () => window.removeEventListener('keydown', close, true)
  }, [fullscreen])

  useEffect(() => {
    function receive(e: MessageEvent) {
      if (
        e.origin !== location.origin ||
        e.source !== frame.current?.contentWindow ||
        e.data?.token !== token
      )
        return
      const { type, key, command } = e.data
      if (type === 'cms:preview-ready') {
        sent.current = null
        setReady((v) => v + 1)
        return
      }
      if (
        type === 'cms:inspection' &&
        auditId &&
        e.data.auditId === auditId &&
        Array.isArray(e.data.notes)
      )
        onInspection?.(e.data.notes, auditId)
      if (full) {
        if (fullscreen === 'overlay' && type === 'cms:shortcut' && command === 'escape')
          setFullscreen(null)
        return
      }
      if (!edit && type === 'cms:preview-chapter' && Object.hasOwn(chapterNames, e.data.chapter))
        onPreviewChapter?.(e.data.chapter)
      if (type === 'cms:shortcut' && command === 'escape') onFocusExit?.()
      if (type === 'cms:shortcut' && ['undo', 'redo', 'focus'].includes(command)) onKeyCommand?.(command)
      if (!edit || readOnly || e.data.chapter !== chapter) return
      if (type === 'cms:select') onSelect?.(key)
      if (type === 'cms:deselect') onClearSelection?.()
      if (type === 'cms:activate') onDoubleClick?.(key)
      if (type === 'cms:move' && Number.isFinite(e.data.x) && Number.isFinite(e.data.y))
        onDrag?.(key, e.data.x, e.data.y)
      if (type === 'cms:resize' && isSlot(key) && Number.isFinite(e.data.factor))
        onResize?.(key, e.data.factor)
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [
    token,
    onSelect,
    onClearSelection,
    onPreviewChapter,
    onDoubleClick,
    onDrag,
    onResize,
    edit,
    readOnly,
    chapter,
    onInspection,
    auditId,
    full,
    fullscreen,
    onFocusExit,
    onKeyCommand,
  ])

  useEffect(() => {
    if (!ready) return
    const previous = sent.current
    const sameMedia =
      previous &&
      Object.keys(archive).every(
        (key) =>
          key === 'chapters' || previous[key as keyof ArchiveData] === archive[key as keyof ArchiveData],
      ) &&
      Object.keys(previous).every((key) => key === 'chapters' || key in archive)
    const payload = sameMedia
      ? previous.chapters === archive.chapters
        ? {}
        : { chapters: archive.chapters ?? [] }
      : { archive }
    sent.current = archive
    frame.current?.contentWindow?.postMessage(
      {
        type: 'cms:draft',
        token,
        ...payload,
        chapter,
        paused: edit,
        readOnly: readOnly || full,
        selected,
        initialRoute,
        auditId,
        locked: lockedKeys ? lockedKeys.split(',') : [],
        shortcuts,
      },
      location.origin,
    )
  }, [
    archive,
    chapter,
    edit,
    readOnly,
    selected,
    ready,
    token,
    initialRoute,
    auditId,
    full,
    lockedKeys,
    shortcuts,
  ])

  function chooseZoom(value?: number) {
    setFixedZoom(value)
    setPan({ x: 0, y: 0 })
  }
  function step(direction: 'in' | 'out') {
    const choices = direction === 'in' ? zoomLevels : [...zoomLevels].reverse()
    chooseZoom(
      choices.find((level) => (direction === 'in' ? level > zoom + 0.005 : level < zoom - 0.005)),
    )
  }
  function startPan(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.button !== 1) return
    const box = e.currentTarget
    drag.current = { id: e.pointerId, x: e.clientX - pan.x, y: e.clientY - pan.y }
    box.setPointerCapture(e.pointerId)
    setDragging(true)
  }
  function constrainPan(x: number, y: number) {
    const bounds = viewport.current
    if (!bounds) return
    const maxX = Math.max(0, (bounds.clientWidth + width * zoom) / 2 - 24)
    const maxY = Math.max(0, (bounds.clientHeight + height * zoom) / 2 - 24)
    setPan({
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    })
  }
  function movePan(e: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (start?.id === e.pointerId) constrainPan(e.clientX - start.x, e.clientY - start.y)
  }
  function stopPan() {
    drag.current = null
    setDragging(false)
  }
  async function enterFullscreen() {
    if (!document.fullscreenEnabled || !canvas.current?.requestFullscreen) {
      setFullscreen('overlay')
      return
    }
    try {
      await canvas.current.requestFullscreen()
    } catch {
      setFullscreen('overlay')
    }
  }
  function exitFullscreen() {
    if (fullscreen === 'overlay') setFullscreen(null)
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  }

  return (
    <div
      className="studio-canvas"
      data-device={device}
      data-fullscreen={fullscreen || undefined}
      ref={canvas}
    >
      <div
        className="studio-viewport"
        ref={viewport}
        onClick={(event) => {
          if (event.target === event.currentTarget && edit && !readOnly) onClearSelection?.()
        }}
      >
        <div
          className="studio-screen"
          style={{
            width: width * zoom,
            height: height * zoom,
            transform:
              'translate(-50%, -50%) translate(' +
              (centered ? 0 : pan.x) +
              'px,' +
              (centered ? 0 : pan.y) +
              'px)',
          }}
        >
          <iframe
            title={title}
            ref={frame}
            referrerPolicy="no-referrer"
            src={import.meta.env.BASE_URL + 'admin/?draftPreview=' + token}
            style={{ width, height, transform: 'scale(' + zoom + ')' }}
          />
        </div>
        {hand && chrome && (
          <div
            className="studio-pan-surface"
            data-dragging={dragging}
            tabIndex={0}
            role="group"
            aria-label="拖动工作区，或用方向键平移"
            onKeyDown={(e) => {
              if (
                e.altKey ||
                e.metaKey ||
                e.ctrlKey ||
                !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
              )
                return
              e.preventDefault()
              constrainPan(
                pan.x + (e.key === 'ArrowLeft' ? -32 : e.key === 'ArrowRight' ? 32 : 0),
                pan.y + (e.key === 'ArrowUp' ? -32 : e.key === 'ArrowDown' ? 32 : 0),
              )
            }}
            onPointerDown={startPan}
            onPointerMove={movePan}
            onPointerUp={stopPan}
            onLostPointerCapture={stopPan}
            onPointerCancel={stopPan}
          />
        )}
      </div>
      {chrome && (
        <div className="studio-canvas-tools" role="group" aria-label="画布缩放与预览">
          <button
            type="button"
            title="适应工作区"
            aria-label="适应工作区"
            aria-pressed={!fixedZoom}
            onClick={() => chooseZoom()}
          >
            <ScanLine size={15} />
            <span>适应</span>
          </button>
          <button
            type="button"
            title="100% 实际尺寸"
            aria-label="100% 实际尺寸"
            aria-pressed={fixedZoom === 1}
            onClick={() => chooseZoom(1)}
          >
            100%
          </button>
          <button
            type="button"
            title="缩小画布"
            aria-label="缩小画布"
            disabled={zoom <= 0.1}
            onClick={() => step('out')}
          >
            <Minus size={16} />
          </button>
          <output aria-label="画布缩放比例">{Math.round(zoom * 100)}%</output>
          <button
            type="button"
            title="放大画布"
            aria-label="放大画布"
            disabled={zoom >= 2}
            onClick={() => step('in')}
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            title="手形工具 · 拖动画布"
            aria-label="拖动画布"
            aria-pressed={hand}
            onClick={() => setHand((value) => !value)}
          >
            <Hand size={15} />
          </button>
          <button
            type="button"
            ref={openFull}
            title="全屏预览"
            aria-label="全屏预览"
            onClick={() => void enterFullscreen()}
          >
            <Maximize2 size={15} />
          </button>
        </div>
      )}
      {full && (
        <button className="studio-exit-fullscreen" ref={exitFull} type="button" onClick={exitFullscreen}>
          退出全屏
        </button>
      )}
    </div>
  )
}
