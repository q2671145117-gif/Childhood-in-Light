import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Routes, useLocation, useNavigationType, type Location } from 'react-router-dom'
import { allowsMotion, canCaptureView, changeView, visiblePhoto } from './photoMotion'

type ScrollPoint = { left: number; top: number }

export function revealAnchor(id: string) {
  const target = document.getElementById(id)
  if (!target) return false
  if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.tabIndex = -1
  target.scrollIntoView({ behavior: 'instant' })
  target.focus({ preventScroll: true })
  if (target.classList.contains('depth-stop')) {
    // The route mounts before the responsive camera's first ScrollTrigger refresh.
    // Align the focused fragment again after the new scene length has settled.
    const align = () => {
      if (target.isConnected && document.activeElement === target && location.hash === '#' + id &&
          target.closest('.depth-journey[data-scroll-profile]') && Math.abs(target.getBoundingClientRect().top) > 2) {
        target.scrollIntoView({behavior:'instant'})
      }
    }
    requestAnimationFrame(() => requestAnimationFrame(align))
  }
  return true
}

function entryKey({ key, pathname, search, hash }: Location) {
  return key + ':' + pathname + search + hash
}

function routeKey({ pathname, search }: Location) {
  const path = pathname.replace(/\/$/, '')
  const parameter = path === '/albums' ? 'date' : path === '/growth' ? 'child' : path === '/photo' ? 'id' : ''
  return parameter ? `${path}:${new URLSearchParams(search).get(parameter) ?? ''}` : path
}

export function MotionRoutes({ children }: { children: ReactNode }) {
  const location = useLocation()
  const action = useNavigationType()
  const [displayed, setDisplayed] = useState({ location, action })
  const displayedRef = useRef(displayed)
  const mobileExposure = useRef<Animation | undefined>(undefined)
  const previousLocation = useRef<Location | null>(null)
  const positions = useRef(new Map<string, ScrollPoint>())
  const clicked = useRef<{ href: string; image?: HTMLImageElement | null; position: ScrollPoint } | null>(null)
  const lastPair = useRef<{ from: string; to: string; photo: string } | null>(null)

  useLayoutEffect(() => {
    const restoration = window.history.scrollRestoration
    window.history.scrollRestoration = 'manual'
    return () => { window.history.scrollRestoration = restoration }
  }, [])

  useEffect(() => {
    function remember(event: MouseEvent) {
      clicked.current = null
      if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      if (!(event.target instanceof Element)) return
      const link = event.target.closest<HTMLAnchorElement>('a[href]')
      const image = event.target.closest<HTMLImageElement>('img[data-photo-transition]') ??
        link?.querySelector<HTMLImageElement>('img[data-photo-transition]')
      if (link && link.origin === window.location.origin && (!link.target || link.target === '_self')) {
        // Clicking the logo or the current chapter again must be a real trip back to its start.
        if (link.href === window.location.href) {
          requestAnimationFrame(() => {
            if (link.href !== window.location.href) return
            if (!revealAnchor(link.hash.slice(1))) window.scrollTo({ top: 0, left: 0, behavior: allowsMotion() ? 'smooth' : 'instant' })
          })
        }
        clicked.current = { href: link.href, image, position: { left: window.scrollX, top: window.scrollY } }
      }
    }
    document.addEventListener('click', remember, true)
    return () => document.removeEventListener('click', remember, true)
  }, [])

  useLayoutEffect(() => {
    displayedRef.current = displayed
  }, [displayed])

  useLayoutEffect(() => {
    const { location: current, action: arrival } = displayed
    const prior = previousLocation.current
    if (prior === current) return
    previousLocation.current = current

    const pathChanged = prior !== null && routeKey(prior) !== routeKey(current)
    const hashChanged = prior?.hash !== current.hash
    const queryChanged = prior !== null && prior.search !== current.search
    if (pathChanged && !canCaptureView() && allowsMotion() && !document.hidden) {
      const motion = getComputedStyle(document.documentElement)
      mobileExposure.current?.cancel()
      const stage = document.querySelector<HTMLElement>('.exhibit-prologue, [data-memory-opening], .photo-detail-spread, .lookup-inner, .memory-missing, .missing')
      mobileExposure.current = stage?.animate?.([
        { opacity: .65, transform: arrival === 'POP' ? 'translateY(-6px)' : 'translateY(12px)' },
        { opacity: 1, transform: 'none' },
      ], {
        duration: 360,
        easing: motion.getPropertyValue('--motion-ease').trim() || 'ease-out',
      })
    }

    if (pathChanged && arrival !== 'POP' && !current.hash && !document.querySelector('dialog[open]')) {
      document.getElementById('main-content')?.focus({ preventScroll: true })
    }
    const saved = arrival === 'POP' ? positions.current.get(entryKey(current)) : undefined
    if (saved) {
      window.scrollTo({ ...saved, behavior: 'instant' })
    } else if ((!prior || pathChanged || (hashChanged && !queryChanged)) && !revealAnchor(current.hash.slice(1))) {
      window.scrollTo({ left: 0, top: 0, behavior: 'instant' })
    }
  }, [displayed])

  useLayoutEffect(() => {
    const old = displayedRef.current.location
    if (old === location) return
    const intent = clicked.current?.href === window.location.href ? clicked.current : null
    clicked.current = null
    const entry = entryKey(old)
    const saved = positions.current
    // A newly clicked native fragment is reported as POP and can have the same
    // default key as an earlier visit. Follow that link; actual Back uses its saved position.
    if (intent && action === 'POP' && old.pathname === location.pathname && old.hash !== location.hash) {
      saved.delete(entryKey(location))
    }
    saved.delete(entry)
    if (action !== 'REPLACE') {
      const departure = action === 'POP' && intent ? intent.position : { left: window.scrollX, top: window.scrollY }
      saved.set(entry, departure)
      if (saved.size > 100) {
        const oldest = saved.keys().next()
        if (!oldest.done) saved.delete(oldest.value)
      }
    }

    const next = { location, action }
    if (routeKey(old) === routeKey(location) || !canCaptureView()) {
      setDisplayed(next)
      return
    }

    let source: HTMLImageElement | null = null
    if (intent?.image?.isConnected) {
      source = intent.image
      if (source.dataset.photoTransition) {
        lastPair.current = { from: old.key, to: location.key, photo: source.dataset.photoTransition }
      }
    } else {
      const pair = lastPair.current
      if (pair && ((pair.from === location.key && pair.to === old.key) || (pair.to === location.key && pair.from === old.key))) {
        source = visiblePhoto(pair.photo)
      }
    }
    let current = true
    const transition = changeView(source, () => {
      if (!current) return null
      flushSync(() => setDisplayed(next))
      const id = source?.dataset.photoTransition
      return id ? visiblePhoto(id) : null
    }, action === 'POP' ? 'return-room' : 'room')
    return () => {
      current = false
      transition?.skipTransition()
    }
  }, [location, action])

  return <Routes location={displayed.location}>{children}</Routes>
}
