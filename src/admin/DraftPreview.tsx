import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { setPublicArchive, type ArchiveData } from '../data'
import { chapterNames, type ChapterId } from '../data/chapters'
import { isSlot, photoFields, textNames, type ElementKey, type Slot } from './studio/model'
import { inspectComposition } from './studio/compositionAudit'
import '../style.css'
import './draft-preview.css'

type Preview = {
  chapter: ChapterId
  editSession: number
  paused: boolean
  readOnly: boolean
  selected?: ElementKey
  initialRoute: string
  auditId?: string
  locked: ElementKey[]
  shortcuts: boolean
}
function targetLayer(event: Event, view: Preview) {
  if (!(event.target instanceof Element)) return
  const el = event.target.closest<HTMLElement>('[data-curation-text],[data-curation-layer]')
  if (
    !el ||
    el.closest<HTMLElement>('[data-curation-chapter]')?.dataset.curationChapter !== view.chapter
  )
    return
  const key = el.dataset.curationText || el.dataset.curationLayer
  if (!key || !(Object.hasOwn(photoFields, key) || Object.hasOwn(textNames, key))) return
  if (key === 'background' && view.selected !== key) return
  return { el, key: key as ElementKey }
}

function selectedElements(view: Preview) {
  if (!view.selected) return []
  const attr = isSlot(view.selected) ? 'data-curation-layer' : 'data-curation-text'
  const selector = '[' + attr + '="' + view.selected + '"]'
  const chapter = '[data-curation-chapter="' + view.chapter + '"]'
  return [...document.querySelectorAll<HTMLElement>(chapter + selector + ',' + chapter + ' ' + selector)]
}

function resizeTarget(view: Preview) {
  return selectedElements(view).find((el) => {
    const paint = el.closest('[data-exposure]')
    const frame = el.getBoundingClientRect()
    return (
      paint?.getAttribute('data-exposure') !== 'off' &&
      frame.width > 12 &&
      frame.height > 12 &&
      frame.right > 2 &&
      frame.bottom > 2 &&
      frame.left < innerWidth &&
      frame.top < innerHeight &&
      getComputedStyle(el).visibility === 'visible'
    )
  })
}

function scaleFactor(e: PointerEvent, resize: ResizeAction) {
  const directionX = resize.startX - resize.centerX
  const directionY = resize.startY - resize.centerY
  const lengthSquared = Math.max(1, directionX * directionX + directionY * directionY)
  const travel = (e.clientX - resize.startX) * directionX + (e.clientY - resize.startY) * directionY
  return Math.min(2, Math.max(0.4, 1 + travel / lengthSquared))
}

type Gesture = {
  el: HTMLElement
  control: HTMLElement
  key: ElementKey
  chapter: ChapterId
  id: number
  startX: number
  startY: number
}
type ResizeAction = Gesture & {
  kind: 'resize'
  key: Slot
  centerX: number
  centerY: number
  oldScale: string
}
type MoveAction = Gesture & { kind: 'move'; oldTranslate: string }

export default function DraftPreview() {
  const [view, setView] = useState<Preview | null>(null)
  const state = useRef(view)
  state.current = view
  const grip = useRef<HTMLButtonElement>(null)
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
        // A preview may have navigated away from home, or left a modal open.
        // Start the next edit session on the home route, keeping the same draft.
        editSession: (state.current?.editSession ?? 0) + (m.paused && state.current?.paused === false ? 1 : 0),
        paused: !!m.paused,
        readOnly: !!m.readOnly,
        selected: m.selected,
        initialRoute: m.initialRoute || '/',
        auditId: m.auditId,
        locked: Array.isArray(m.locked) ? m.locked : [],
        shortcuts: m.shortcuts === true,
      })
      clearInterval(heartbeat)
    }
    let drag: MoveAction | ResizeAction | undefined
    function down(e: PointerEvent) {
      const view = state.current
      if (!view?.paused || view.readOnly || e.button !== 0) return
      if (
        e.target === grip.current &&
        view.selected &&
        isSlot(view.selected) &&
        !view.locked.includes(view.selected)
      ) {
        const el = resizeTarget(view)
        if (!el) return
        e.preventDefault()
        const box = el.getBoundingClientRect()
        drag = {
          el,
          control: grip.current!,
          key: view.selected,
          chapter: view.chapter,
          id: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          kind: 'resize',
          centerX: box.x + box.width / 2,
          centerY: box.y + box.height / 2,
          oldScale: el.style.scale,
        }
        drag.control.setPointerCapture(e.pointerId)
        return
      }
      const hit = targetLayer(e, view)
      if (!hit) {
        if (
          e.target instanceof Element &&
          !e.target.closest('a,button,label,input,[contenteditable],dialog')
        )
          send('cms:deselect', { chapter: view.chapter })
        return
      }
      e.preventDefault()
      e.stopPropagation()
      send('cms:select', { key: hit.key, chapter: view.chapter })
      if (view.locked.includes(hit.key)) return
      drag = {
        ...hit,
        control: hit.el,
        startX: e.clientX,
        startY: e.clientY,
        id: e.pointerId,
        chapter: view.chapter,
        kind: 'move',
        oldTranslate: hit.el.style.translate,
      }
      drag.control.setPointerCapture(e.pointerId)
    }
    function move(e: PointerEvent) {
      if (!drag || drag.id !== e.pointerId) return
      if (drag.kind === 'resize') drag.el.style.scale = String(scaleFactor(e, drag))
      else drag.el.style.translate = e.clientX - drag.startX + 'px ' + (e.clientY - drag.startY) + 'px'
      updateGrip()
    }
    function finish(e: PointerEvent) {
      if (!drag || e.pointerId !== drag.id) return
      const action = drag
      drag = undefined
      const { el, control, chapter, key, startX, startY } = action
      if (action.kind === 'resize') el.style.scale = action.oldScale
      else el.style.translate = action.oldTranslate
      if (control.hasPointerCapture(e.pointerId)) control.releasePointerCapture(e.pointerId)
      const dx = e.clientX - startX,
        dy = e.clientY - startY
      if (e.type === 'pointerup' && Math.hypot(dx, dy) > 2) {
        if (action.kind === 'resize')
          send('cms:resize', { key, chapter, factor: scaleFactor(e, action) })
        else send('cms:move', { key, chapter, x: (100 * dx) / innerWidth, y: (100 * dy) / innerHeight })
      }
      updateGrip()
    }
    function activate(e: MouseEvent) {
      const view = state.current
      if (!view?.paused || view.readOnly) return
      const hit = targetLayer(e, view)
      if (!hit || view.locked.includes(hit.key)) return
      e.preventDefault()
      e.stopPropagation()
      send('cms:activate', { key: hit.key, chapter: view.chapter })
    }
    function keyboard(e: KeyboardEvent) {
      const view = state.current
      if (e.defaultPrevented || !view || !view.shortcuts || document.querySelector('dialog[open]'))
        return
      const target = e.target as HTMLElement
      if (target.isContentEditable || target.closest('input,select,textarea')) return
      if (
        target === grip.current &&
        view.selected &&
        isSlot(view.selected) &&
        !view.locked.includes(view.selected) &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        e.preventDefault()
        send('cms:resize', {
          key: view.selected,
          chapter: view.chapter,
          factor: ['ArrowLeft', 'ArrowUp'].includes(e.key) ? 0.95 : 1.05,
        })
        return
      }
      const key = e.key.toLowerCase()
      if (e.altKey) return
      if (key === 'escape') send('cms:shortcut', { command: 'escape' })
      else if (!e.ctrlKey && !e.metaKey && !e.shiftKey && key === 'f' && !target.closest('a,button')) {
        e.preventDefault()
        send('cms:shortcut', { command: 'focus' })
      } else if (
        view.paused &&
        !view.readOnly &&
        (e.ctrlKey || e.metaKey) &&
        (key === 'z' || key === 'y')
      ) {
        e.preventDefault()
        send('cms:shortcut', { command: key === 'y' || e.shiftKey ? 'redo' : 'undo' })
      }
    }
    function updateGrip() {
      placeGrip(grip.current, state.current)
    }
    function block(e: Event) {
      if (!state.current?.paused || e.target === grip.current) return
      e.preventDefault()
      e.stopPropagation()
    }
    const hello = () => send('cms:preview-ready')
    const heartbeat = setInterval(hello, 550)
    window.addEventListener('message', receive)
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('pointermove', move, true)
    document.addEventListener('pointerup', finish, true)
    document.addEventListener('pointercancel', finish, true)
    document.addEventListener('click', block, true)
    document.addEventListener('dblclick', activate, true)
    document.addEventListener('keydown', keyboard)
    window.addEventListener('resize', updateGrip)
    hello()
    return () => {
      clearInterval(heartbeat)
      window.removeEventListener('message', receive)
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('pointermove', move, true)
      document.removeEventListener('pointerup', finish, true)
      document.removeEventListener('pointercancel', finish, true)
      document.removeEventListener('click', block, true)
      document.removeEventListener('dblclick', activate, true)
      document.removeEventListener('keydown', keyboard)
      window.removeEventListener('resize', updateGrip)
      delete root.dataset.draftPreview
      delete root.dataset.studioChapter
      delete root.dataset.curationPaused
      setPublicArchive({ photos: [], albums: [], children: [] })
    }
  }, [])
  useLayoutEffect(() => {
    if (!view?.paused || view.initialRoute !== '/' || !view.shortcuts) return
    // Move the native scroll position while the camera is frozen, so pressing
    // Preview doesn't briefly sweep through the chapters preceding this one.
    document.getElementById(view.chapter)?.scrollIntoView({ behavior: 'instant' })
  }, [view?.chapter, view?.paused, view?.initialRoute, view?.shortcuts])
  useEffect(() => {
    if (!view || view.paused || view.initialRoute !== '/' || !view.shortcuts) return
    const scene = document.querySelector<HTMLElement>('.depth-journey')
    if (!scene) return
    const token = new URLSearchParams(location.search).get('draftPreview')
    const observer = new MutationObserver(() => {
      if (!scene.isConnected || state.current?.paused) return
      const chapter = scene.dataset.activeBeat
      if (chapter)
        parent.postMessage({ type: 'cms:preview-chapter', token, chapter }, location.origin)
    })
    observer.observe(scene, { attributes: true, attributeFilter: ['data-active-beat'] })
    // Align once on entering preview. Further chapter changes come from native scrolling.
    document.getElementById(view.chapter)?.scrollIntoView({ behavior: 'instant' })
    return () => observer.disconnect()
  }, [view?.paused, view?.initialRoute, view?.shortcuts])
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
      if (view.paused && !view.readOnly) {
        for (const el of selectedElements(view)) {
          el.dataset.studioSelected =
            view.selected && view.locked.includes(view.selected) ? 'locked' : 'true'
        }
      }
      placeGrip(grip.current, view)
    }
    sync()
    const handle = requestAnimationFrame(sync)
    const settled = window.setTimeout(() => placeGrip(grip.current, view), 120)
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
      clearTimeout(settled)
      clearTimeout(timer)
    }
  }, [view])
  return view ? (
    <>
      <button
        type="button"
        className="studio-size-handle"
        ref={grip}
        title="拖动或用方向键调整大小"
        aria-label="调整图层大小"
        hidden
      />
      <MemoryRouter key={view.initialRoute + ':' + view.editSession} initialEntries={[view.initialRoute]}>
        <App />
      </MemoryRouter>
    </>
  ) : (
    <p>正在连接策展画布…</p>
  )
}

function placeGrip(grip: HTMLButtonElement | null, view: Preview | null) {
  if (!grip) return
  const target =
    view?.paused &&
    !view.readOnly &&
    view.selected &&
    isSlot(view.selected) &&
    !view.locked.includes(view.selected)
      ? resizeTarget(view)
      : undefined
  grip.hidden = !target
  if (target) {
    const { right, bottom } = target.getBoundingClientRect()
    grip.style.left = Math.max(10, Math.min(innerWidth - 10, right)) + 'px'
    grip.style.top = Math.max(10, Math.min(innerHeight - 10, bottom)) + 'px'
  }
}
