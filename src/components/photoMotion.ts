import './photoMotion.css'

export function allowsMotion() {
  return !window.matchMedia('(prefers-reduced-motion: reduce), (update: slow), print').matches
}

export function canCaptureView() {
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  return Boolean(document.startViewTransition) && !document.hidden && !document.fullscreenElement && allowsMotion() &&
    !window.matchMedia('(max-width: 640px), (pointer: coarse), (update: slow)').matches &&
    !device.connection?.saveData && (device.deviceMemory ?? 8) > 2 && (device.hardwareConcurrency || 4) > 2
}

function photoIsVisible(image: HTMLImageElement) {
  if (image.checkVisibility) return image.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  if (getComputedStyle(image).visibility !== 'visible') return false
  for (let element: HTMLElement | null = image; element; element = element.parentElement) {
    if (getComputedStyle(element).opacity === '0') return false
  }
  return true
}

export function visiblePhoto(id: string, scope: ParentNode = document) {
  const candidates = scope.querySelectorAll<HTMLImageElement>(`img[data-photo-transition="${CSS.escape(id)}"]`)
  return Array.from(candidates).find(image => {
    const rect = image.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0 &&
      rect.top < window.innerHeight && rect.bottom > 0 && rect.left < window.innerWidth && rect.right > 0 && photoIsVisible(image)
  }) ?? null
}

export async function decodePrint(src: string, srcSet?: string, sizes?: string) {
  const image = new Image()
  if (sizes) image.sizes = sizes
  if (srcSet) image.srcset = srcSet
  image.src = src
  let timer: number | undefined
  try {
    return await Promise.race([
      image.decode().then(() => Boolean(image.naturalWidth), () => false),
      new Promise<boolean>(resolve => { timer = window.setTimeout(() => resolve(false), 4500) }),
    ])
  } finally {
    window.clearTimeout(timer)
  }
}

type Cut = 'room' | 'return-room' | 'open-print' | 'close-print'

let active: { transition: ViewTransition; clean: () => void } | undefined

// Name just the two involved prints; the same photo can appear several times on an archive page.
export function changeView(source: HTMLImageElement | null, update: () => HTMLImageElement | null, cut: Cut = 'room') {
  active?.transition.skipTransition()
  active?.clean()
  if (!canCaptureView()) {
    update()
    return
  }

  const root = document.documentElement
  delete root.dataset.sharedPhotograph
  root.dataset.viewCut = cut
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

  const exposed = source?.isConnected && source.naturalWidth ? source : null
  mark(exposed)
  const transition = document.startViewTransition(() => {
    clean()
    const target = update()
    if (exposed && active?.transition === transition && target) {
      mark(target)
      if (cut === 'room' || cut === 'return-room') root.dataset.sharedPhotograph = ''
    }
  })
  active = { transition, clean }
  // Skipping an in-flight animation rejects ready even when the DOM update succeeds.
  transition.ready.catch(() => {})
  transition.finished.finally(() => {
    clean()
    if (active?.transition === transition) {
      active = undefined
      delete root.dataset.viewCut
      delete root.dataset.sharedPhotograph
    }
  }).catch(() => {})
  return transition
}
