import { useRef, type CSSProperties, type ReactNode } from 'react'
import { getPhoto, type Photo } from '../data'
import { useScrollScene } from '../motion/useScrollScene'
import './interior.css'

type Room = 'portfolio' | 'list' | 'observations' | 'dates' | 'day' | 'library' | 'journal'

// Only these counterpoints move. Dense date and list rows remain immediately scannable.
const counterpoints: Partial<Record<Room, { print?: string; words?: string }>> = {
  portfolio: { print: '.wall-portfolio .photo-tile:nth-child(5n+3) .photo-tile-button', words: '.wall-portfolio .photo-tile:nth-child(5n+2) .photo-tile-caption' },
  observations: { print: '.wall-observations .photo-tile:nth-child(4n+2) .photo-tile-button', words: '.wall-observations .photo-tile:nth-child(4n+1) blockquote' },
  day: { print: '.arc-day-works li:nth-child(odd) .arc-open-photo', words: '.arc-day-works li:nth-child(2) .arc-work-credit' },
  library: { words: '.growth-person:nth-of-type(even) .growth-person-caption' },
  journal: { print: '.growth-moment:nth-of-type(odd) .arc-open-photo', words: '.growth-letter-copy' },
}

function cssImage(src?: string) {
  return src ? `url(${JSON.stringify(src)})` : 'none'
}

export function InteriorScene({ room, lead, echo, className, contentKey, children }: {
  room: Room
  lead?: Photo
  echo?: Photo
  className: string
  contentKey?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const light = {
    '--light-from': cssImage(lead?.ambientSrc),
    '--light-to': cssImage(echo?.ambientSrc ?? lead?.ambientSrc),
  } as CSSProperties

  useScrollScene(ref, (scope, { gsap, compact }) => {
    if (room === 'list' || room === 'dates') return
    const passage = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: scope, start: 'top top', end: () => '+=' + Math.max(1, scope.offsetHeight - innerHeight), scrub: true, invalidateOnRefresh: true },
    })
    // The second exposure travels slowly through the light from the opening work.
    passage.fromTo('.room-late-light', { opacity: .15 }, { opacity: .92 }, 0)
    if (!compact) {
      passage.fromTo('.room-daylight', { yPercent: 0 }, { yPercent: -9 }, 0)
      passage.fromTo('.room-late-light', { yPercent: 6 }, { yPercent: -8 }, 0)
    }

    const stages = counterpoints[room]
    if (stages?.print) {
      const prints = Array.from(scope.querySelectorAll<HTMLElement>(stages.print)).slice(0, 4)
      for (const print of prints) {
        const id = print.querySelector<HTMLImageElement>('img[data-photo-transition]')?.dataset.photoTransition
        const focus = id && getPhoto(id)?.focusSrc
        if (!focus) continue
        gsap.set(print, { '--soft-print-image': cssImage(focus) })
        gsap.fromTo(print, { '--soft-print-opacity': compact ? .4 : .68 }, {
          '--soft-print-opacity': 0, ease: 'none',
          scrollTrigger: { trigger: print, start: 'top 98%', end: 'top 65%', scrub: true },
        })
      }
    }
    if (!compact && stages?.words) {
      for (const words of Array.from(scope.querySelectorAll<HTMLElement>(stages.words)).slice(0, 3)) {
        gsap.fromTo(words, { y: 11 }, { y: 0, ease: 'none', scrollTrigger: { trigger: words.parentElement, start: 'top 97%', end: 'center 60%', scrub: true } })
      }
    }
  }, [room, contentKey])

  return <div ref={ref} className={'interior-scene room-' + room + ' ' + className} style={light}>
    <div className="room-air" aria-hidden="true"><div className="room-air-aperture">
      <div className="room-daylight"/><div className="room-late-light"/>
    </div></div>
    {children}
  </div>
}
