import { useLayoutEffect, useRef, type DependencyList, type RefObject } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

interface SceneTools {
  gsap: typeof gsap
  ScrollTrigger: typeof ScrollTrigger
  compact: boolean
}

type SceneSetup<T extends HTMLElement> = (scope: T, tools: SceneTools) => void | (() => void)
let registered = false
let refreshFrame = 0

// Several independently mounted rooms can change geometry in one React commit.
function refreshAfterLayout() {
  if (refreshFrame) return
  refreshFrame = requestAnimationFrame(() => {
    refreshFrame = 0
    ScrollTrigger.refresh()
  })
}

export function useScrollScene<T extends HTMLElement>(
  ref: RefObject<T | null>, setup: SceneSetup<T>, dependencies: DependencyList = [],
) {
  const currentSetup = useRef(setup)
  useLayoutEffect(() => { currentSetup.current = setup })
  useLayoutEffect(() => {
    const scope = ref.current
    if (!scope) return
    const device = navigator as Navigator & { deviceMemory?: number; connection?: EventTarget & { saveData?: boolean } }
    const reduced = matchMedia('(prefers-reduced-motion: reduce), (update: slow), print')
    const small = matchMedia('(max-width: 850px), (pointer: coarse), (max-height: 560px)')
    let context: gsap.Context | undefined
    let dispose: void | (() => void)

    function sync() {
      dispose?.()
      dispose = undefined
      context?.revert()
      context = undefined
      if (!scope) return
      delete scope.dataset.scrollProfile
      const stillEditor = Boolean(document.documentElement.dataset.draftPreview && document.documentElement.dataset.studioChapter)
      if (!stillEditor && (reduced.matches || device.connection?.saveData || (device.deviceMemory ?? 8) <= 2 ||
          (device.hardwareConcurrency || 4) <= 2)) return
      if (!registered) {
        gsap.registerPlugin(ScrollTrigger)
        // Route history owns reading positions, including while ScrollTrigger refreshes.
        ScrollTrigger.clearScrollMemory('manual')
        ScrollTrigger.config({ ignoreMobileResize: true })
        registered = true
      }
      scope.dataset.scrollProfile = small.matches ? 'compact' : 'full'
      context = gsap.context(() => {
        dispose = currentSetup.current(scope, { gsap, ScrollTrigger, compact: small.matches })
      }, scope)
      refreshAfterLayout()
    }
    const syncStillEditor = () => {
      const reducedDevice = reduced.matches || device.connection?.saveData || (device.deviceMemory ?? 8) <= 2 ||
        (device.hardwareConcurrency || 4) <= 2
      if (document.documentElement.dataset.draftPreview && reducedDevice &&
          Boolean(document.documentElement.dataset.studioChapter) !== Boolean(scope.dataset.scrollProfile)) sync()
    }
    sync()
    window.addEventListener('studio:position',syncStillEditor)
    reduced.addEventListener('change', sync)
    small.addEventListener('change', sync)
    device.connection?.addEventListener('change', sync)
    return () => {
      window.removeEventListener('studio:position',syncStillEditor)
      reduced.removeEventListener('change', sync)
      small.removeEventListener('change', sync)
      device.connection?.removeEventListener('change', sync)
      dispose?.()
      context?.revert()
      delete scope.dataset.scrollProfile
    }
  }, [ref, ...dependencies])
}
