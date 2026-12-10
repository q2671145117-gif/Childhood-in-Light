import { gsap } from 'gsap'
import { Flip } from 'gsap/Flip'
import { galleryOptics } from '../motion/journey'
import { allowsMotion } from './photoMotion'

type Direction = 'enter' | 'return'
type Flight = { photo: HTMLImageElement; record: string | undefined; cancel: () => void }

let showing: Flight | undefined
gsap.registerPlugin(Flip)

export function supportsPrintFlight() {
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  return !document.hidden && allowsMotion() &&
    !device.connection?.saveData && (device.deviceMemory ?? 8) > 2 && (device.hardwareConcurrency || 4) > 2
}

function setBounds(image: HTMLImageElement, bounds: DOMRect) {
  Object.assign(image.style, {
    top: bounds.top + 'px',
    left: bounds.left + 'px',
    width: bounds.width + 'px',
    height: bounds.height + 'px',
  })
}

function paintedBounds(image: HTMLImageElement) {
  const bounds = image.getBoundingClientRect()
  if (!image.naturalWidth || getComputedStyle(image).objectFit !== 'contain') return bounds
  const scale = Math.min(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight)
  const width = image.naturalWidth * scale
  const height = image.naturalHeight * scale
  return new DOMRect(bounds.left + (bounds.width - width) / 2, bounds.top + (bounds.height - height) / 2, width, height)
}

/** FLIP a photo proxy in the correct top layer while the actual dialog owns focus. */
export function projectPrint(source: HTMLImageElement | null, direction: Direction, render: () => HTMLImageElement | null) {
  const record = source?.dataset.photoTransition
  const from = showing && record && showing.record === record ? showing.photo : source
  const origin = from && paintedBounds(from)
  const url = from?.currentSrc || from?.src
  showing?.cancel()
  const nextImage = render()
  if (!origin?.width || !origin.height || !url || !nextImage || !supportsPrintFlight()) return
  const target: HTMLImageElement = nextImage
  const destination = paintedBounds(target)
  if (!destination.width || !destination.height || destination.bottom <= 0 || destination.top >= window.innerHeight) return

  const modal = direction === 'enter' ? target.closest('dialog') : null
  const parent = modal ?? document.body
  const ghost = new Image()
  ghost.className = 'photo-flight'
  ghost.dataset.direction = direction
  ghost.src = url
  ghost.alt = ''
  ghost.setAttribute('aria-hidden', 'true')
  setBounds(ghost, origin)
  parent.append(ghost)
  const start = Flip.getState(ghost)
  setBounds(ghost, destination)

  const arrivalMatches = target.dataset.photoTransition === record
  if (arrivalMatches) target.dataset.flightTarget = 'true'
  const shade = direction === 'return' ? document.createElement('span') : null
  if (shade) {
    shade.className = 'photo-flight-shade'
    shade.setAttribute('aria-hidden', 'true')
    parent.insertBefore(shade, ghost)
  }
  const compact = matchMedia('(pointer: coarse), (max-width: 680px)').matches
  const duration = galleryOptics.flipTime * (compact ? galleryOptics.mobileFlightRatio : 1) * (direction === 'return' ? galleryOptics.returnFlightRatio : 1)
  const motion = gsap.timeline({ onComplete: finish })
  const cancellation = new AbortController()
  function finish() {
    cancellation.abort()
    ghost.remove()
    shade?.remove()
    delete target.dataset.flightTarget
    if (showing?.photo === ghost) showing = undefined
  }
  function cancel() {
    motion.kill()
    finish()
  }
  showing = { photo: ghost, record, cancel }
  // The single fixed proxy keeps the live print out of the layout animation.
  motion.add(Flip.from(start, { targets: ghost, duration, absolute: false, scale: true, ease: galleryOptics.flipEase }), 0)
  if (shade) motion.fromTo(shade, { opacity: .71 }, { opacity: 0, duration, ease: 'power2.out' }, 0)
  if (!arrivalMatches) motion.to(ghost, { opacity: 0, duration: duration * .3 }, duration * .7)
  const width = window.innerWidth
  const height = window.innerHeight
  window.addEventListener('resize', () => {
    if (window.innerWidth !== width || window.innerHeight !== height) cancel()
  }, { signal: cancellation.signal })
  window.addEventListener('popstate', cancel, { once: true, signal: cancellation.signal })
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', cancel, { once: true, signal: cancellation.signal })
}
