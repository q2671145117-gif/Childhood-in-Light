import { useRef, type CSSProperties } from 'react'
import type { Photo } from '../../data/types'
import { useScrollScene } from '../../motion/useScrollScene'
import './child-depth-wall.css'

interface WallProps {
  photos: Photo[]
  economy: boolean
  onOpen: (photo: Photo, trigger: HTMLButtonElement) => void
}

const passageSize = 12

// Adapted from Codrops' animateScrollGrid and center-out animateGridFull.
// Source and MIT notice are in public/licenses/gallery-stagger.txt.
function WallPassage({ photos, economy, onOpen, opening }: WallProps & { opening: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const count = photos.length
  const columns = Math.min(count, count > 8 ? 4 : 3)
  useScrollScene(ref, (passage, { gsap, compact }) => {
    if (economy || typeof IntersectionObserver === 'undefined' || typeof ResizeObserver === 'undefined') return
    let context: ReturnType<typeof gsap.context> | undefined
    let near = false
    let width = 0
    let resizeFrame = 0
    function compose() {
      context?.revert()
      context = undefined
      if (!near) return
      width = passage.clientWidth
      context = gsap.context(() => {
        const slots = passage.querySelectorAll<HTMLElement>('.child-wall__slot')
        for (const slot of slots) {
          const plane = slot.querySelector<HTMLButtonElement>('button')!
          const image = plane.querySelector('img')!
          const wing = 2 * (slot.offsetLeft + slot.offsetWidth / 2) / width - 1
          const edge = Math.abs(wing)
          const side = Math.sign(wing)
          const strength = (opening ? 1 : 0.52) * (compact ? 0.64 : 1)
          const restingY = -wing * (compact ? 20 : 32)
          const restingZ = -edge * edge * (compact ? 34 : 90)
          const delay = edge * 0.19 * strength
          const entry = 0.42 - delay
          const exit = 0.63 - delay / 2

          // Keep the trigger stationary as the picture moves through the viewing plane.
          const timeline = gsap.timeline({
            scrollTrigger: { trigger: slot, start: 'top bottom+=10%', end: 'bottom top-=25%', scrub: true },
          })
          timeline.fromTo(plane, {
            z: 225 * strength, rotationX: 68 * strength, rotationY: restingY + wing * 17,
            rotationZ: -side * 5 * strength, xPercent: wing * 42 * strength,
            skewX: wing * 18 * strength, yPercent: (52 + edge * 34) * strength, opacity: 0.38,
          }, {
            z: restingZ, rotationX: 0, rotationY: restingY, rotationZ: 0, xPercent: 0,
            skewX: 0, yPercent: edge * edge * 10, opacity: 1, duration: entry, ease: 'sine.out',
          }, delay)
          .to(plane, {
            z: 205 * strength, rotationX: -50 * strength, rotationY: restingY + wing * 10,
            rotationZ: side * strength, xPercent: wing * 24 * strength, yPercent: -17 * strength,
            skewX: -wing * 9 * strength, opacity: 0.45, duration: 1 - exit, ease: 'sine.in',
          }, exit)
          // An even lens scale preserves the photograph's original aspect ratio.
          timeline.fromTo(image, { scale: 1 + 0.13 * strength }, {
            scale: 1, duration: entry, ease: 'sine.out',
          }, delay).to(image, { scale: 1 + 0.08 * strength, duration: 1 - exit, ease: 'sine.in' }, exit)
        }
      }, passage)
    }

    // Completed passages retain their native positions; only nearby photographs own timelines.
    const observer = new IntersectionObserver(([entry]) => {
      if (near === entry.isIntersecting) return
      near = entry.isIntersecting
      compose()
    }, { rootMargin: '100% 0px' })
    observer.observe(passage)
    const resize = new ResizeObserver(() => {
      if (!near || width === passage.clientWidth) return
      cancelAnimationFrame(resizeFrame)
      resizeFrame = requestAnimationFrame(compose)
    })
    resize.observe(passage)
    return () => {
      observer.disconnect()
      resize.disconnect()
      cancelAnimationFrame(resizeFrame)
      context?.revert()
    }
  }, [photos.map(photo => photo.id).join('|'), economy, opening])
  return <div className="child-wall__passage" ref={ref} data-solo={count === 1 || undefined}
    style={{ '--wall-columns': columns } as CSSProperties}>
    {photos.map(photo => <div className="child-wall__slot" key={photo.id}>
      <button type="button" className="child-wall__print" aria-label={`放大查看《${photo.title}》`}
        onClick={event => onOpen(photo, event.currentTarget)}
        style={{ '--print-ratio': photo.width / photo.height } as CSSProperties}>
        <img data-photo-transition={photo.id} alt={photo.alt} width={photo.width} height={photo.height}
          src={economy && photo.thumbSrc ? photo.thumbSrc : photo.src}
          srcSet={economy && photo.thumbSrc ? undefined : photo.srcSet}
          sizes={economy ? '240px' : count === 1 ? '(max-width: 640px) 86vw, 55vw' : '(max-width: 640px) 45vw, 32vw'}
          loading="lazy" decoding="async"/>
      </button>
    </div>)}
  </div>
}

export default function ChildDepthWall({ photos, economy, onOpen }: WallProps) {
  const passages = []
  for (let first = 0; first < photos.length; first += passageSize) {
    const batch = photos.slice(first, first + passageSize)
    passages.push(<WallPassage key={batch[0].id} photos={batch} opening={first === 0}
      economy={economy} onOpen={onOpen}/>)
  }
  return <div className="child-wall">{passages}</div>
}
