import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useLocation } from 'react-router-dom'

// MotionRoutes restores scroll positions for the last 100 history entries. Rebuild
// that entry's previously mounted rows before its scroll restoration runs.
const entryLimits = new Map<string, number>()

export function useContinuousGallery<T>(photos: T[], batchSize: number, mode: string) {
  const location = useLocation()
  const collection = `${location.pathname}${location.search}:${mode}`
  const viewer = location.state?.photoViewerEntry?.id
  const entry = `${collection}:${viewer ? `viewer-${viewer}` : location.key}`
  const [batch, setBatch] = useState(() => ({ entry, collection, limit: entryLimits.get(entry) ?? batchSize }))
  let limit = batch.limit
  if (batch.entry !== entry) {
    // Opening/swapping a photo creates modal history entries without leaving the wall.
    limit = entryLimits.get(entry) ?? (viewer && batch.collection === collection ? batch.limit : batchSize)
    setBatch({ entry, collection, limit })
  }

  useLayoutEffect(() => {
    entryLimits.delete(entry)
    entryLimits.set(entry, limit)
    if (entryLimits.size > 100) entryLimits.delete(entryLimits.keys().next().value!)
  }, [entry, limit])

  const total = photos.length
  const visible = useMemo(() => photos.slice(0, limit), [photos, limit])
  const hasMore = limit < total
  const sentinelRef = useRef<HTMLDivElement>(null)
  const keyboardRequest = useRef<{ entry: string; index: number; section: HTMLElement } | null>(null)
  const loadMore = useCallback((event?: MouseEvent<HTMLButtonElement>) => {
    const section = sentinelRef.current?.parentElement
    if (event?.detail === 0 && section) keyboardRequest.current = { entry, index: limit, section }
    setBatch(current => {
      if (current.entry !== entry || current.limit !== limit || current.limit >= total) return current
      return { ...current, limit: Math.min(current.limit + batchSize, total) }
    })
  }, [entry, limit, batchSize, total])

  useLayoutEffect(() => {
    const request = keyboardRequest.current
    if (!request) return
    keyboardRequest.current = null
    if (request.entry === entry && limit > request.index) {
      const image = request.section.querySelectorAll('img[data-photo-transition]')[request.index]
      image?.closest('button')?.focus()
    }
  }, [entry, limit])

  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!hasMore || !sentinel || viewer || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(item => item.isIntersecting)) {
        observer.disconnect()
        loadMore()
      }
    }, { rootMargin: '0px 0px 480px' })
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasMore, limit, loadMore, viewer])

  return { visible, hasMore, sentinelRef, loadMore }
}
