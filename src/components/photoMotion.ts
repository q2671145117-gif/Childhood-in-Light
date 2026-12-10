import './photoMotion.css'

export function allowsMotion() {
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function visiblePhoto(id: string, scope: ParentNode = document) {
  const candidates = scope.querySelectorAll<HTMLImageElement>(`img[data-photo-transition="${CSS.escape(id)}"]`)
  return Array.from(candidates).find(image => {
    const rect = image.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0 &&
      rect.top < window.innerHeight && rect.bottom > 0 && rect.left < window.innerWidth && rect.right > 0
  }) ?? null
}

let active: { transition: ViewTransition; clean: () => void } | undefined

// Name just the two involved prints; the same photo can appear several times on an archive page.
export function changeView(source: HTMLImageElement | null, update: () => HTMLImageElement | null) {
  active?.transition.skipTransition()
  active?.clean()
  if (!allowsMotion() || !document.startViewTransition || document.hidden) {
    update()
    return
  }

  const named = new Set<HTMLImageElement>()
  function mark(element: HTMLImageElement | null) {
    if (!element) return
    element.style.viewTransitionName = 'selected-print'
    named.add(element)
  }
  function clean() {
    named.forEach(element => element.style.removeProperty('view-transition-name'))
    named.clear()
  }

  mark(source)
  const transition = document.startViewTransition(() => {
    clean()
    const target = update()
    if (source && active?.transition === transition) mark(target)
  })
  active = { transition, clean }
  // Skipping an in-flight animation rejects ready even when the DOM update succeeds.
  transition.ready.catch(() => {})
  transition.finished.finally(() => {
    clean()
    if (active?.transition === transition) active = undefined
  }).catch(() => {})
  return transition
}
