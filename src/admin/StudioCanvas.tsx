import { useEffect, useRef, useState } from 'react'
import type { ArchiveData } from '../data'
import type { ChapterId } from '../data/chapters'
import type { Device, ElementKey } from './studio/model'
import './home-editor.css'

const screens = { desktop: [1440, 900], tablet: [820, 1024], mobile: [390, 844] } as const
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
  onInspection?: (notes: string[], auditId: string) => void
  onSelect?: (key: ElementKey) => void
  onDrag?: (key: ElementKey, x: number, y: number) => void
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
  onDrag,
  auditId,
  onInspection,
}: Props) {
  const area = useRef<HTMLDivElement>(null),
    frame = useRef<HTMLIFrameElement>(null)
  const [token] = useState(() => crypto.randomUUID()),
    [ready, setReady] = useState(0),
    [zoom, setZoom] = useState(0.4)
  const sent = useRef<ArchiveData | null>(null)
  const [width, height] = screens[device]
  useEffect(() => {
    const box = area.current!
    const resize = () => setZoom(Math.min(box.clientWidth / width, box.clientHeight / height, 1))
    const observer = new ResizeObserver(resize)
    observer.observe(box)
    resize()
    return () => observer.disconnect()
  }, [width, height])
  useEffect(() => {
    function receive(e: MessageEvent) {
      if (
        e.origin !== location.origin ||
        e.source !== frame.current?.contentWindow ||
        e.data?.token !== token
      )
        return
      if (e.data.type === 'cms:preview-ready') {
        sent.current = null
        setReady((v) => v + 1)
      }
      if (
        e.data.type === 'cms:inspection' &&
        auditId &&
        e.data.auditId === auditId &&
        Array.isArray(e.data.notes)
      )
        onInspection?.(e.data.notes, auditId)
      if (!paused || readOnly || e.data.chapter !== chapter) return
      if (e.data.type === 'cms:select') onSelect?.(e.data.key)
      if (e.data.type === 'cms:move' && Number.isFinite(e.data.x) && Number.isFinite(e.data.y))
        onDrag?.(e.data.key, e.data.x, e.data.y)
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [token, onSelect, onDrag, readOnly, paused, chapter, onInspection, auditId])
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
      { type: 'cms:draft', token, ...payload, chapter, paused, readOnly, selected, initialRoute, auditId },
      location.origin,
    )
  }, [archive, chapter, paused, readOnly, selected, ready, token, initialRoute, auditId])
  return (
    <div className="studio-canvas" data-device={device} ref={area}>
      <div className="studio-screen" style={{ width: width * zoom, height: height * zoom }}>
        <iframe
          title={title}
          ref={frame}
          referrerPolicy="no-referrer"
          src={import.meta.env.BASE_URL + 'admin/?draftPreview=' + token}
          style={{ width, height, transform: 'scale(' + zoom + ')' }}
        />
      </div>
    </div>
  )
}
