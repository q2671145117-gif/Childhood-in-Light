import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { setPublicArchive, type ArchiveData } from '../data'
import { chapterNames, type ChapterId } from '../data/chapters'
import { isSlot, photoFields, textNames, type ElementKey } from './studio/model'
import { inspectComposition } from './studio/compositionAudit'
import '../style.css'

type Preview = {
  chapter: ChapterId
  paused: boolean
  readOnly: boolean
  selected?: ElementKey
  initialRoute: string
  auditId?: string
}
const editable = (event: PointerEvent, chapter: ChapterId) => {
  const el = (event.target as Element)?.closest<HTMLElement>('[data-curation-text],[data-curation-layer]')
  if (!el || el.closest<HTMLElement>('[data-curation-chapter]')?.dataset.curationChapter !== chapter) return
  const key = el.dataset.curationText || el.dataset.curationLayer
  if (!key || !(key in photoFields || key in textNames)) return
  return { el, key: key as ElementKey }
}
export default function DraftPreview() {
  const [view, setView] = useState<Preview | null>(null)
  const state = useRef(view)
  state.current = view
  const lastArchive = useRef<ArchiveData | null>(null)
  useEffect(() => {
    const token = new URLSearchParams(location.search).get('draftPreview')
    if (!token || window.parent === window) return
    const root = document.documentElement
    root.dataset.draftPreview = 'true'
    const send = (type: string, fields: Record<string, unknown> = {}) =>
      window.parent.postMessage({ type, token, ...fields }, location.origin)
    function receive(event: MessageEvent) {
      const m = event.data
      if (
        event.source !== parent ||
        event.origin !== location.origin ||
        m?.type !== 'cms:draft' ||
        m.token !== token ||
        !Object.hasOwn(chapterNames, m.chapter)
      )
        return
      if (m.archive) {
        const archive: ArchiveData = m.archive
        if (
          !Array.isArray(archive.photos) ||
          !Array.isArray(archive.albums) ||
          !Array.isArray(archive.children)
        )
          return
        lastArchive.current = archive
        setPublicArchive(archive)
      } else {
        if (!lastArchive.current) return
        if (Array.isArray(m.chapters)) {
          lastArchive.current = { ...lastArchive.current, chapters: m.chapters }
          setPublicArchive(lastArchive.current)
        }
      }
      if (m.paused) {
        root.dataset.studioChapter = m.chapter
        root.dataset.curationPaused = m.chapter
        delete root.dataset.filmOpening
      } else {
        delete root.dataset.studioChapter
        delete root.dataset.curationPaused
      }
      setView({
        chapter: m.chapter,
        paused: !!m.paused,
        readOnly: !!m.readOnly,
        selected: m.selected,
        initialRoute: m.initialRoute || '/',
        auditId: m.auditId,
      })
      clearInterval(heartbeat)
    }
    let drag:
      | {
          el: HTMLElement
          key: ElementKey
          startX: number
          startY: number
          id: number
          chapter: ChapterId
          oldTranslate: string
        }
      | undefined
    function down(e: PointerEvent) {
      const v = state.current
      if (!v?.paused || v.readOnly || e.button !== 0) return
      const hit = editable(e, v.chapter)
      if (!hit) return
      e.preventDefault()
      e.stopPropagation()
      drag = {
        ...hit,
        startX: e.clientX,
        startY: e.clientY,
        id: e.pointerId,
        chapter: v.chapter,
        oldTranslate: hit.el.style.translate,
      }
      hit.el.setPointerCapture(e.pointerId)
      send('cms:select', { key: hit.key, chapter: v.chapter })
    }
    function move(e: PointerEvent) {
      if (!drag || drag.id !== e.pointerId) return
      drag.el.style.translate = e.clientX - drag.startX + 'px ' + (e.clientY - drag.startY) + 'px'
    }
    function finish(e: PointerEvent) {
      if (!drag || e.pointerId !== drag.id) return
      const { el, oldTranslate, chapter, key, startX, startY } = drag
      drag = undefined
      el.style.translate = oldTranslate
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      if (e.type === 'pointerup' && Math.hypot(e.clientX - startX, e.clientY - startY) > 2)
        send('cms:move', {
          key,
          chapter,
          x: (100 * (e.clientX - startX)) / innerWidth,
          y: (100 * (e.clientY - startY)) / innerHeight,
        })
    }
    const block = (e: Event) => {
      if (state.current?.paused) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    const hello = () => send('cms:preview-ready')
    const heartbeat = setInterval(hello, 550)
    window.addEventListener('message', receive)
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('pointermove', move, true)
    document.addEventListener('pointerup', finish, true)
    document.addEventListener('pointercancel', finish, true)
    document.addEventListener('click', block, true)
    hello()
    return () => {
      clearInterval(heartbeat)
      window.removeEventListener('message', receive)
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('pointermove', move, true)
      document.removeEventListener('pointerup', finish, true)
      document.removeEventListener('pointercancel', finish, true)
      document.removeEventListener('click', block, true)
      delete root.dataset.draftPreview
      delete root.dataset.studioChapter
      delete root.dataset.curationPaused
      setPublicArchive({ photos: [], albums: [], children: [] })
    }
  }, [])
  useLayoutEffect(() => {
    if (!view) return
    const sync = () => {
      window.dispatchEvent(
        new CustomEvent('studio:position', { detail: { id: view.chapter, paused: view.paused } }),
      )
      window.dispatchEvent(
        new CustomEvent('curation:camera', { detail: { id: view.chapter, paused: view.paused } }),
      )
      document
        .querySelectorAll('[data-studio-selected]')
        .forEach((el) => el.removeAttribute('data-studio-selected'))
      if (!view.paused || view.readOnly || !view.selected) return
      const attr = isSlot(view.selected) ? 'data-curation-layer' : 'data-curation-text'
      const select = '[' + attr + '="' + view.selected + '"]'
      const chapter = '[data-curation-chapter="' + view.chapter + '"]'
      document
        .querySelectorAll(chapter + select + ',' + chapter + ' ' + select)
        .forEach((el) => el.setAttribute('data-studio-selected', 'true'))
    }
    sync()
    const handle = requestAnimationFrame(sync)
    const token = new URLSearchParams(location.search).get('draftPreview')
    let timer = 0
    if (view.auditId) {
      let attempt = 0
      const check = () => {
        const result = inspectComposition(view.chapter)
        if (result || ++attempt >= 8) {
          parent.postMessage(
            {
              type: 'cms:inspection',
              token,
              chapter: view.chapter,
              auditId: view.auditId,
              notes: result ?? ['此浏览模式未显示三维画面，请在画布内人工核对'],
            },
            location.origin,
          )
        } else timer = window.setTimeout(check, 120)
      }
      timer = window.setTimeout(check, 180)
    }
    return () => {
      cancelAnimationFrame(handle)
      clearTimeout(timer)
    }
  }, [view])
  return view ? (
    <>
      <style>
        {
          'html[data-studio-chapter] {overflow:hidden!important} html[data-studio-chapter] [data-curation-layer], html[data-studio-chapter] [data-curation-text]{cursor:move;touch-action:none} [data-studio-selected]{outline:2px solid #d4df96!important;outline-offset:3px}'
        }
      </style>
      <MemoryRouter key={view.initialRoute} initialEntries={[view.initialRoute]}>
        <App />
      </MemoryRouter>
    </>
  ) : (
    <p>正在连接策展画布…</p>
  )
}
