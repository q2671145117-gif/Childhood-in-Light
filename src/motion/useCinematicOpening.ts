import {siteAppearance} from '../data'
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { gsap } from 'gsap'

const seenKey = 'childhood-film-intro-v3'
const escapeKeys = new Set(['Tab', 'Escape', ' ', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'End', 'Home'])

function rememberOpening() {
  if (document.documentElement.dataset.draftPreview) return
  try { sessionStorage.setItem(seenKey, '1') } catch { /* Storage can be disabled. */ }
}

/** Develop the opening exposure once. ScrollTrigger controls the outer framing separately. */
export function useCinematicOpening(reel: RefObject<HTMLElement | null>) {
  const mount = useRef<symbol | null>(null)
  useLayoutEffect(() => {
    const root = document.documentElement
    const element = reel.current
    if (!element || root.dataset.filmOpening !== 'waiting') return
    const stage: HTMLElement = element

    const instance = Symbol()
    mount.current = instance
    const photo = stage.querySelector<HTMLImageElement>('.current-projection .projection-image')
    const focus = stage.querySelector<HTMLImageElement>('.current-projection .intro-soft-focus')
    const ambient = stage.querySelector<HTMLImageElement>('.current-projection .intro-glow')
    const reduced = matchMedia('(prefers-reduced-motion: reduce), (update: slow), print')
    const compact = matchMedia('(pointer: coarse), (max-width: 680px)').matches
    let mediaTimer = 0
    let active = true
    let animation: gsap.Context | undefined

    function release() {
      delete root.dataset.filmOpening
      root.style.removeProperty('--film-brand')
      root.style.removeProperty('--film-menu')
      root.style.removeProperty('--film-other')
    }
    const abort = () => finish()
    const abortKey = (event: KeyboardEvent) => { if (escapeKeys.has(event.key)) finish() }
    const abortAway = () => { if (scrollY > 10) finish() }
    const abortHidden = () => { if (document.hidden) finish() }
    function disconnect() {
      clearTimeout(mediaTimer)
      window.removeEventListener('pointerdown', abort, true)
      window.removeEventListener('touchmove', abort, true)
      window.removeEventListener('wheel', abort, true)
      window.removeEventListener('keydown', abortKey, true)
      window.removeEventListener('scroll', abortAway)
      window.removeEventListener('pagehide', abort)
      window.removeEventListener('popstate', abort)
      window.removeEventListener('hashchange', abort)
      document.removeEventListener('visibilitychange', abortHidden)
      reduced.removeEventListener('change', abort)
    }
    function finish() {
      if (!active) return
      active = false
      disconnect()
      release()
      animation?.revert()
      rememberOpening()
    }

    window.addEventListener('pointerdown', abort, { capture: true, passive: true })
    window.addEventListener('touchmove', abort, { capture: true, passive: true })
    window.addEventListener('wheel', abort, { capture: true, passive: true })
    window.addEventListener('keydown', abortKey, true)
    window.addEventListener('scroll', abortAway, { passive: true })
    window.addEventListener('pagehide', abort)
    window.addEventListener('popstate', abort)
    window.addEventListener('hashchange', abort)
    document.addEventListener('visibilitychange', abortHidden)
    reduced.addEventListener('change', abort)
    mediaTimer = window.setTimeout(finish, 2100)

    async function develop() {
      if (reduced.matches || document.hidden || location.hash || scrollY > 10 || !photo) {
        finish()
        return
      }
      const exposure = await Promise.all([
        photo.decode().then(() => true, () => false),
        focus?.decode().then(() => true, () => false),
        ambient?.decode().catch(() => undefined),
      ])
      if (!active) return
      if (!exposure[0] || root.dataset.filmOpening !== 'waiting') {
        finish()
        return
      }
      clearTimeout(mediaTimer)
      rememberOpening()

      animation = gsap.context(() => {
        gsap.set('.intro-lens', { scale: compact ? 1.12 : 1.155, xPercent: compact ? -1 : -1.4, yPercent: 1.9 })
        gsap.set(photo, { opacity: 0 })
        gsap.set('.intro-glow', { opacity: 0 })
        gsap.set('.intro-soft-focus', { opacity: 0 })
        gsap.set(['.reel-name', '.reel-date', '.reel-byline'], { autoAlpha: 0, filter: 'blur(7px)' })
        gsap.set(['.reel-program', '.reel-descend', '.reel-tools'], { autoAlpha: 0 })
        gsap.set('.depth-air-entrance', { opacity: 0 })
        gsap.set(root, { '--film-brand': 0, '--film-menu': 0, '--film-other': 0 })
        root.dataset.filmOpening = 'playing'

        const light = gsap.timeline({
          defaults: { ease: 'sine.inOut' },
          onComplete: () => queueMicrotask(finish),
        })
        light.timeScale(siteAppearance.motion?.speed ?? 1)
        light.to('.intro-glow', { opacity: .58, duration: .95 }, .14)
          .to('.depth-air-entrance', { opacity: 1, duration: 1.75 }, .20)
          .to(root, { '--film-other': 1, duration: .64 }, 1.50)
          .to('.intro-lens', { scale: 1, xPercent: 0, yPercent: 0, duration: compact ? 2.12 : 2.38, ease: 'power2.out' }, .16)
          .to(photo, { opacity: 1, duration: exposure[1] ? 1.1 : 1.48 }, exposure[1] ? 1.04 : .26)
          .to('.intro-glow', { opacity: 0, duration: .96 }, 1.17)
          .to('.reel-name', { autoAlpha: 1, filter: 'blur(0px)', duration: .78 }, 1.36)
          .to('.reel-date', { autoAlpha: 1, filter: 'blur(0px)', duration: .54 }, 1.68)
          .to('.reel-byline', { autoAlpha: 1, filter: 'blur(0px)', duration: .57 }, 1.92)
          .to(root, { '--film-brand': 1, duration: .55 }, 1.82)
          .to(root, { '--film-menu': 1, duration: .53 }, 2.04)
          .to(['.reel-program', '.reel-descend', '.reel-tools'], { autoAlpha: 1, duration: .54, stagger: .09 }, 2.04)
        if (exposure[1] && focus) {
          light.to(focus, { opacity: .87, duration: 1.02 }, .24)
            .to(focus, { opacity: 0, duration: .88 }, 1.41)
        }
      }, stage)
    }
    void develop()
    return () => {
      active = false
      disconnect()
      animation?.revert()
      // Strict Mode performs a second synchronous mount before the first cleanup's microtask.
      queueMicrotask(() => { if (mount.current === instance) release() })
    }
  }, [reel])
}
