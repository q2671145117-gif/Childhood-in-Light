import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import type { Photo } from '../../data/types'
import './sticky-opening.css'

gsap.registerPlugin(ScrollTrigger)

interface OpeningProps {
  photos: Photo[]
  title: string
  subtitle?: string
  targetId: string
  economy?: boolean
  onOpen?: (photo: Photo, trigger: HTMLButtonElement) => void
}

// Fill the two facing rows before the outer rows. Each print occupies one real slot.
const sixSlots = [1, 3, 5, 0, 4, 2]
const twelveSlots = [4, 6, 8, 3, 7, 5, 1, 10, 0, 11, 2, 9]

export default function StickyOpening({ photos, title, subtitle, targetId, economy = false, onOpen }: OpeningProps) {
  const opening = useRef<HTMLElement>(null)
  const seen = new Set<string>()
  const prints = photos.filter(photo => {
    if (seen.has(photo.id)) return false
    seen.add(photo.id)
    return true
  }).slice(0, twelveSlots.length)
  const signature = JSON.stringify(prints.map(photo => photo.id))
  const rows = prints.length > sixSlots.length ? 4 : 2
  const slots = rows === 4 ? twelveSlots : sixSlots

  useLayoutEffect(() => {
    const root = opening.current
    if (!root || economy || prints.length < 2 || typeof IntersectionObserver === 'undefined') return
    const stage = root.querySelector<HTMLElement>('.sg-stage')!
    const grid = root.querySelector<HTMLElement>('.sg-grid')!
    const heading = root.querySelector<HTMLElement>('h1')!
    const description = root.querySelector<HTMLElement>('.sg-caption p')
    const frames = Array.from(grid.querySelectorAll<HTMLElement>('.sg-print'))
    const columns = [0, 1, 2].map(col =>
      frames.filter(frame => Number(frame.dataset.column) === col)
        .sort((a, b) => Number(a.dataset.row) - Number(b.dataset.row))
    )
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      root.dataset.motion = 'on'
      gsap.from(root.querySelector('.sg-caption'), { opacity: 0, duration: .65, ease: 'power1.out' })
      // Ported from Theo Plawinski's gridRevealTimeline / gridZoomTimeline.
      // Start part-way through the offscreen travel: this is the first scene of a room.
      const reveal = gsap.timeline()
      columns.forEach((column, index) => {
        if (!column.length) return
        const fromTop = index % 2 === 0
        reveal.from(column, {
          y: () => (stage.offsetHeight + grid.offsetHeight) * .32 * (fromTop ? -1 : 1),
          stagger: { each: .06, from: fromTop ? 'end' : 'start' },
          ease: 'power1.inOut',
          duration: .64,
        }, 0)
      })
      const zoom = gsap.timeline({ defaults: { duration: 1, ease: 'power3.inOut' } })
      zoom.to(grid, { scale: () => stage.clientWidth <= 600 ? 1.62 : 2.05 }, 0)
      if (columns[0].length) zoom.to(columns[0], { xPercent: () => stage.clientWidth <= 600 ? -16 : -40 }, 0)
      if (columns[2].length) zoom.to(columns[2], { xPercent: () => stage.clientWidth <= 600 ? 16 : 40 }, 0)
      if (columns[1].length) zoom.to(columns[1], {
        yPercent: (_: number, element: HTMLElement) => (Number(element.dataset.row) < rows / 2 ? -1 : 1) * 40,
        duration: .5, ease: 'power1.inOut',
      }, .5)

      const sequence = gsap.timeline({
        scrollTrigger: {
          trigger: root, start: 'top top', end: 'bottom bottom',
          scrub: true, invalidateOnRefresh: true,
        },
      })
      sequence.add(reveal).add(zoom, '-=.56')
      // Give the passing photographs the centre; the title returns as the wall opens.
      const centreOffset = () => description
        ? (description.offsetHeight + parseFloat(getComputedStyle(description).marginTop)) / 2 : 0
      sequence.fromTo(heading, { opacity: 1, y: centreOffset }, { opacity: .04, duration: .28, ease: 'power1.inOut' }, .1)
        .to(heading, { opacity: 1, y: 0, duration: .3, ease: 'power1.inOut' }, zoom.startTime() + .59)
      if (description) sequence.fromTo(description,
        { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .25, ease: 'power2.out' }, zoom.startTime() + .73)
      return () => { delete root.dataset.motion }
    })
    // A keyboard user should only tab to prints that can actually be seen.
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      const button = entry.target as HTMLButtonElement
      button.tabIndex = entry.isIntersecting && entry.intersectionRatio >= .1 ? 0 : -1
    }), { threshold: [0, .1] })
    const buttons = grid.querySelectorAll('button')
    buttons.forEach(button => observer.observe(button))
    return () => {
      observer.disconnect()
      buttons.forEach(button => button.removeAttribute('tabindex'))
      media.revert()
    }
  }, [signature, prints.length, rows, economy, subtitle, title, onOpen !== undefined])

  function skip() {
    const target = document.getElementById(targetId)
    if (!target) return
    target.focus({ preventScroll: true })
    target.scrollIntoView({ behavior: 'instant', block: 'start' })
  }

  return <section ref={opening} className="sg-opening" data-count={prints.length}
    style={{ '--sg-rows': rows } as CSSProperties} aria-label={title}>
    <div className="sg-stage">
      {prints.length > 0 && <button type="button" className="sg-skip" onClick={skip}>
        跳过开场<span aria-hidden="true">↓</span>
      </button>}
      <div className="sg-matrix">
        <div className="sg-grid">
          {prints.map((photo, i) => {
            const slot = slots[i]
            const row = Math.floor(slot / 3)
            const col = slot % 3
            const image = <img src={economy ? photo.thumbSrc || photo.src : photo.src}
              srcSet={economy && photo.thumbSrc ? undefined : photo.srcSet}
              sizes="(max-width: 640px) 50vw, 34vw" width={photo.width} height={photo.height}
              alt={photo.alt} data-opening-photo={photo.id} data-photo-transition={photo.id} decoding="async" draggable={false}
              fetchPriority={i === 0 ? 'high' : 'auto'}/>
            return <div key={photo.id} className="sg-print" data-column={col} data-row={row}
              style={{ gridColumn: col + 1, gridRow: row + 1 }}>
              {onOpen ? <button type="button" aria-label={`欣赏精选《${photo.title}》`}
                onClick={event => onOpen(photo, event.currentTarget)}>{image}</button> : image}
            </div>
          })}
        </div>
      </div>
      <div className="sg-caption"><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
    </div>
  </section>
}
