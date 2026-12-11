import { useRef, type CSSProperties, type ReactNode } from 'react'
import type { Photo } from '../../data/types'
import { useScrollScene } from '../../motion/useScrollScene'
import './teacher-formations.css'

interface FormationsProps {
  photos: Photo[]
  economy: boolean
  onOpen: (photo: Photo, button: HTMLButtonElement) => void
}

const arrangements = [
  { layout: 'fan', count: 3 },
  { layout: 'spread', count: 3 },
  { layout: 'pair', count: 2 },
  { layout: 'contact', count: 4 },
] as const

function ratio(photo: Photo) {
  return photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 1
}

// Adapted from Codrops' second, sixth and seventh grids. See gallery-formations.txt.
// Only the opening three groups have timelines; the archive continues in native flow.
function FormationMotion({ children, layout, photoKey }: {
  children: ReactNode
  layout: typeof arrangements[number]['layout']
  photoKey: string
}) {
  const root = useRef<HTMLDivElement>(null)
  useScrollScene(root, (group, { gsap, compact }) => {
    const plates = Array.from(group.querySelectorAll<HTMLElement>('.tf-mount'))
    const timeline = gsap.timeline({
      scrollTrigger: {
        trigger: group,
        start: 'top 102%',
        end: 'top 30%',
        scrub: compact ? 0.24 : 0.42,
        invalidateOnRefresh: true,
      },
    })
    if (layout === 'fan') {
      const middle = (plates.length - 1) / 2
      timeline.from(plates, {
        y: () => innerHeight * (compact ? 0.12 : 0.3),
        rotation: index => (middle - index) * (compact ? 3 : 7),
        transformOrigin: '50% 0%',
        stagger: { amount: 0.3, from: 'center' }, ease: 'power3.out',
      })
    } else if (layout === 'spread') {
      timeline.from(plates, {
        scale: 0.73, opacity: 0.3, stagger: { amount: 0.15, from: 'edges' }, ease: 'sine.out',
      }).from(group.querySelector('.tf-layout'), {
        scale: 0.86, skewY: compact ? 1.5 : 4, ease: 'sine.out',
      }, 0)
    } else {
      // Two opposing translations keep the photograph still behind a moving aperture.
      const windows = plates.map(plate => plate.querySelector('button'))
      const images = plates.map(plate => plate.querySelector('img'))
      timeline.from(windows, { yPercent: -95, ease: 'power1.out', stagger: 0.09 })
        .from(images, { yPercent: 95, ease: 'power1.out', stagger: 0.09 }, 0)
    }
  }, [photoKey, layout])
  return <div ref={root}>{children}</div>
}

function Formation({
  photos, layout, animated, economy, onOpen,
}: FormationsProps & { layout: typeof arrangements[number]['layout']; animated: boolean }) {
  const fullSpread = layout === 'spread' && photos.length === 3
  // Match the height of the lead print to two companions without cropping any of them.
  const spreadRatio = fullSpread
    ? Math.max(0.75, Math.min(3.3, ratio(photos[0]) * (1 / ratio(photos[1]) + 1 / ratio(photos[2]))))
    : 1
  const placement = photos.length === 1 ? 'solo' : layout
  const frame = <div className="tf-group" data-arrangement={placement} data-count={photos.length}>
    <div className="tf-layout" style={{ '--lead-width': `${spreadRatio}fr` } as CSSProperties}>
      {photos.map((photo, index) => {
        const aspect = ratio(photo)
        const weight = Math.min(2.3, Math.max(0.58, aspect)) * (layout === 'fan' && index === 1 ? 1.38 : 1)
        return <div className="tf-slot" key={photo.id} style={{ '--print-aspect': aspect, '--print-weight': weight } as CSSProperties}>
          <div className="tf-mount">
            <button type="button" aria-label={`放大查看《${photo.title}》`}
              onClick={event => onOpen(photo, event.currentTarget)}>
              <img data-photo-transition={photo.id}
                src={economy ? photo.thumbSrc || photo.src : photo.src}
                srcSet={economy && photo.thumbSrc ? undefined : photo.srcSet}
                sizes={(fullSpread && index === 0) || photos.length === 1 ? '(max-width:640px) 94vw, 63vw' : '(max-width:640px) 84vw, 42vw'}
                alt={photo.alt} width={photo.width} height={photo.height} loading="lazy" decoding="async"/>
            </button>
          </div>
        </div>
      })}
    </div>
  </div>
  return animated && !economy
    ? <FormationMotion layout={layout} photoKey={JSON.stringify(photos.map(photo => photo.id))}>{frame}</FormationMotion>
    : frame
}

export default function TeacherFormations({ photos, economy, onOpen }: FormationsProps) {
  const groups = []
  for (let offset = 0, index = 0; offset < photos.length; index++) {
    const { layout, count } = arrangements[index % arrangements.length]
    const group = photos.slice(offset, offset + count)
    groups.push(<Formation key={group[0].id} photos={group} layout={layout}
      animated={index < 3} economy={economy} onOpen={onOpen}/>)
    offset += count
  }
  return <div className="teacher-formations">{groups}</div>
}
