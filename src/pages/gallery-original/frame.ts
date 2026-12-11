import Lenis from 'lenis'
import GalleryLenis from 'lenis-gallery'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { renderSticky } from './sticky'
import { formationCapacity, mountFormations } from './formations'
import { staggerCapacity, mountStagger } from './stagger'
import type { RoomInput, RoomWindow } from './bridge'

gsap.registerPlugin(ScrollTrigger)
ScrollTrigger.clearScrollMemory('manual')

// The scroll controller lives in this document. Each original runs against its own
// window scroll position; a single ticker drives the active upstream Lenis version.
function mountOriginalGallery(input: RoomInput) {
  document.title = input.title
  const opening = document.getElementById('opening')!
  const works = document.getElementById('works')!
  const sentinel = document.getElementById('next-edition')!
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const still = input.economy || reduce.matches
  const abort = new AbortController()
  const { signal } = abort
  const options = { signal }
  for (const node of [opening, works]) {
    for (const key of ['--original-background', '--formations-room', '--stagger-room']) {
      if (input.background) node.style.setProperty(key, input.background)
      else node.style.removeProperty(key)
    }
    if (input.ink) node.style.setProperty('--original-ink', input.ink)
    else node.style.removeProperty('--original-ink')
  }
  const intro = renderSticky(opening, { title: input.title, subtitle: input.subtitle,
    photos: input.opening, cover: input.cover, still, economy:input.economy, onOpen: (photo, trigger) => input.open(photo, trigger, true) })
  const capacity = input.kind === 'teacher' ? formationCapacity : staggerCapacity
  const first = Math.min(input.works.length, Math.max(capacity, input.position?.loaded ?? 0))
  const mount = input.kind === 'teacher' ? mountFormations : mountStagger
  const wall = mount(works, { title: input.title, photos: input.works.slice(0, first), still, economy:input.economy,
    onOpen: (photo, trigger) => input.open(photo, trigger, false) })
  let loaded = first
  let controller: Lenis | GalleryLenis | undefined
  let inWorks: boolean | undefined
  let observer: IntersectionObserver | undefined
  let pendingRefresh = 0

  function syncOpeningBoundary() {
    // Fixed elements in the first demo belong only to its own viewport sequence.
    const past = works.getBoundingClientRect().top <= 0.5
    opening.toggleAttribute('data-past', past)
    opening.inert = past
  }
  window.addEventListener('scroll', syncOpeningBoundary, { passive:true, signal })
  window.addEventListener('resize', syncOpeningBoundary, options)
  function selectScroller() {
    const next = window.scrollY >= works.offsetTop - 1
    if (inWorks === next) return
    inWorks = next
    if (still) return
    controller?.destroy()
    controller = next
      ? new GalleryLenis({ lerp: input.kind === 'teacher' ? 0.15 : 0.12 })
      : new Lenis({ lerp: 0.08, wheelMultiplier: 1.4 })
    controller.on('scroll', ScrollTrigger.update)
  }
  const tick = (time: number) => controller?.raf(time * 1000)
  if (!still) {
    selectScroller()
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)
    // Change editions before the next gesture, preserving the tail of the last wheel input.
    window.addEventListener('wheel', selectScroller, {capture:true, passive:true, signal})
    window.addEventListener('touchstart', selectScroller, {capture:true, passive:true, signal})
  }
  function updateLayout() {
    cancelAnimationFrame(pendingRefresh)
    pendingRefresh = requestAnimationFrame(() => {
      if (signal.aborted) return
      ScrollTrigger.refresh()
      controller?.resize()
    })
  }
  // Fast wheel events and history restoration can jump directly from the end of
  // one edition to the end of the next without crossing an observer threshold.
  let checkFrame = 0
  function queueCheck() {
    if (checkFrame || loaded >= input.works.length || signal.aborted) return
    checkFrame = requestAnimationFrame(() => {
      checkFrame = 0
      if (sentinel.getBoundingClientRect().top > innerHeight * 2 + 1) return
      const end = Math.min(loaded + capacity, input.works.length)
      wall.append(input.works.slice(loaded, end))
      loaded = end
      setLinks(works.lastElementChild ?? works)
      updateLayout()
      if (loaded === input.works.length) observer?.disconnect()
      else queueCheck()
    })
  }
  function setLinks(container: Element) {
    const base = new URL(import.meta.env.BASE_URL, window.location.origin)
    const room = new URL(input.kind === 'teacher' ? 'teacher/' : 'young-photographers/', base)
    for (const link of container.querySelectorAll<HTMLAnchorElement>('a[data-action]')) {
      const action = link.dataset.action
      if (action === 'skip') continue
      link.href = action === 'home' ? base.href : room.href + '?view=' + action
      link.target = '_top'
    }
  }
  setLinks(document.body)
  if (loaded < input.works.length) {
    window.addEventListener('scroll', queueCheck, { passive:true, signal })
    window.addEventListener('resize', queueCheck, options)
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) queueCheck()
      }, { rootMargin: '100% 0px' })
      observer.observe(sentinel)
    }
  }
  document.addEventListener('click', event => {
    const link = (event.target as Element).closest<HTMLElement>('[data-action]')
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const action = link.dataset.action
    if (action === 'skip') {
      event.preventDefault()
      controller?.scrollTo(works, { immediate:true })
      works.scrollIntoView({ behavior:'instant' })
      works.focus({ preventScroll:true })
    } else if (action === 'home' || action === 'grid' || action === 'list') {
      event.preventDefault()
      input.navigate(action)
    }
  }, options)
  const restore = () => {
    if (signal.aborted) return
    ScrollTrigger.refresh()
    controller?.resize()
    if (input.position?.top) {
      controller?.scrollTo(input.position.top, { immediate:true })
      window.scrollTo({ top:input.position.top, behavior:'instant' })
    }
  }
  restore()
  syncOpeningBoundary()
  // Decoding only adds timelines to the opening. Never rewind a visitor who has already scrolled.
  void intro.ready.then(() => { if (!signal.aborted) updateLayout() })
  return {
    position: () => ({ top: window.scrollY, loaded }),
    destroy() {
      abort.abort()
      observer?.disconnect()
      cancelAnimationFrame(checkFrame)
      cancelAnimationFrame(pendingRefresh)
      gsap.ticker.remove(tick)
      controller?.destroy()
      wall.destroy()
      intro.destroy()
      opening.removeAttribute('data-past')
      opening.inert = false
    },
  }
}

;(window as unknown as RoomWindow).mountOriginalGallery = mountOriginalGallery
