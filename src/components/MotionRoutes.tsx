import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Routes, useLocation } from 'react-router-dom'
import { allowsMotion, changeView, visiblePhoto } from './photoMotion'

export function MotionRoutes({ children }: { children: ReactNode }) {
  const location = useLocation()
  const [displayed, setDisplayed] = useState(location)
  const displayedRef = useRef(displayed)
  const previousPath = useRef(displayed.pathname)
  const clicked = useRef<{ href: string; image: HTMLImageElement } | null>(null)
  const lastPair = useRef<{ from: string; to: string; photo: string } | null>(null)

  useEffect(() => {
    function remember(event: MouseEvent) {
      clicked.current = null
      if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      if (!(event.target instanceof Element)) return
      const link = event.target.closest<HTMLAnchorElement>('a[href]')
      const image = event.target.closest<HTMLImageElement>('img[data-photo-transition]') ??
        link?.querySelector<HTMLImageElement>('img[data-photo-transition]')
      if (link && image && link.origin === window.location.origin && (!link.target || link.target === '_self')) {
        clicked.current = { href: link.href, image }
      }
    }
    document.addEventListener('click', remember, true)
    return () => document.removeEventListener('click', remember, true)
  }, [])

  useLayoutEffect(() => {
    displayedRef.current = displayed
  }, [displayed])

  useLayoutEffect(() => {
    const pathChanged = previousPath.current !== displayed.pathname
    previousPath.current = displayed.pathname
    if (pathChanged && !document.startViewTransition && allowsMotion()) {
      document.getElementById('main-content')?.animate?.([{ opacity: .72 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' })
    }
    const hashTarget = document.getElementById(displayed.hash.slice(1))
    if (hashTarget) hashTarget.scrollIntoView({ behavior: 'instant' })
    else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [displayed.pathname, displayed.hash])

  useLayoutEffect(() => {
    const old = displayedRef.current
    if (old === location) return
    const intent = clicked.current
    clicked.current = null
    if (old.pathname === location.pathname || !allowsMotion() || !document.startViewTransition || document.hidden) {
      setDisplayed(location)
      return
    }

    let source: HTMLImageElement | null = null
    if (intent?.href === window.location.href && intent.image.isConnected) {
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
      flushSync(() => setDisplayed(location))
      const id = source?.dataset.photoTransition
      return id ? visiblePhoto(id) : null
    })
    return () => {
      current = false
      transition?.skipTransition()
    }
  }, [location])

  return <Routes location={displayed}>{children}</Routes>
}
