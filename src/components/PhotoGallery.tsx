import { useRef, useState } from 'react'
import { Maximize2 } from 'lucide-react'
import { getChild, photographerName, type Photo } from '../data'
import { galleryOptics } from '../motion/journey'
import { useScrollScene } from '../motion/useScrollScene'
import { openPhotoViewer, PhotoViewer, useRestorePhotoViewer } from './PhotoViewer'
import './gallery.css'

export { openPhotoViewer, PhotoViewer, useRestorePhotoViewer } from './PhotoViewer'

function credit(photo: Photo) {
  return photo.photographerType === 'child'
    ? `小摄影师 · ${photographerName(photo)}`
    : photographerName(photo)
}

export type GalleryLayout = 'depth' | 'grid' | 'list'
type ExhibitionKind = 'teacher' | 'young'

function imageSizes(layout: GalleryLayout) {
  if (layout === 'list') return '(max-width: 620px) 72px, (max-width: 1450px) 10vw, 150px'
  if (layout === 'grid') return '(max-width: 419px) 45vw, (max-width: 999px) 30vw, (max-width: 1399px) 22vw, 312px'
  return '(max-width: 680px) 90vw, 56vw'
}

export function PhotoGallery({ photos, viewerPhotos = photos, layout = 'depth', kind = 'teacher', economy }: {
  photos: Photo[]; viewerPhotos?: Photo[]; layout?: GalleryLayout; kind?: ExhibitionKind; economy?: boolean
}) {
  const wall = useRef<HTMLUListElement>(null)
  const hanging = photos.map(photo => photo.id).join('/')
  const lowTraffic = economy ?? (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true
  const spatial = layout === 'depth' && !lowTraffic
  useScrollScene(wall, (scope, { gsap, compact }) => {
    if (!spatial) return
    const settle = compact ? galleryOptics.mobileSettle : galleryOptics.desktopSettle
    const focusStart = compact ? galleryOptics.mobileFocus : galleryOptics.desktopFocus
    const speed = gsap.utils.wrap(galleryOptics.speeds)
    const tiles = Array.from(scope.querySelectorAll<HTMLElement>('.photo-tile'))
    const indices = new Map<Element, number>(tiles.map((tile, offset) => [tile, offset]))
    const contexts = new Map<HTMLElement, ReturnType<typeof gsap.context>>()

    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!(target instanceof HTMLElement)) continue
        const active = contexts.get(target)
        if (!isIntersecting) {
          active?.revert()
          contexts.delete(target)
          target.removeAttribute('data-depth-motion')
          continue
        }
        if (active) continue
        const index = indices.get(target) ?? 0
        const plate = target.querySelector('figure')
        const focus = target.querySelector<HTMLElement>('.wall-focus')
        const shift = (direction: number) => {
          const travel = Math.min(compact ? galleryOptics.mobileTravel : galleryOptics.desktopTravel,
            (target.offsetHeight + window.innerHeight) * .15)
          return direction * travel * ((speed(index + (kind === 'young' ? 1 : 0)) - 1) / .28)
        }
        target.setAttribute('data-depth-motion', '')
        contexts.set(target, gsap.context(() => {
          if (plate) gsap.fromTo(plate, { y: () => shift(1) }, {
            y: () => shift(-1), ease: 'none', scrollTrigger: {
              trigger: target, start: 'top 109%', end: 'bottom -10%',
              scrub: settle, invalidateOnRefresh: true,
            },
          })
          if (focus?.dataset.src) {
            gsap.set(focus, { backgroundImage: `url("${focus.dataset.src}")` })
            gsap.fromTo(focus, { opacity: focusStart }, {
              opacity: 0, ease: 'none',
              scrollTrigger: { trigger: target, start: 'top 99%', end: 'clamp(top 69%)', scrub: settle },
            })
          }
        }, target))
      }
    }, { rootMargin: compact ? '360px 0px' : '560px 0px' })
    tiles.forEach(tile => observer.observe(tile))
    return () => {
      observer.disconnect()
      contexts.forEach((context, tile) => {
        context.revert()
        tile.removeAttribute('data-depth-motion')
      })
    }
  }, [hanging, kind, spatial])
  const [openId, setOpenId] = useState<string | null>(null)
  const historyScope = `gallery-${kind}`
  useRestorePhotoViewer(historyScope, id => {
    if (viewerPhotos.some(photo => photo.id === id)) setOpenId(id)
  })
  if (!photos.length) return null
  return (
    <>
      <ul ref={wall} className={'photo-wall wall-' + layout} data-gallery-kind={kind} aria-label="摄影作品">
        {photos.map((photo, index) => {
          const creator = photo.creatorId ? getChild(photo.creatorId) : undefined
          const preview = lowTraffic && photo.thumbSrc ? photo.thumbSrc : photo.src
          const candidates = preview === photo.src ? photo.srcSet : undefined
          return <li key={photo.id} className="photo-tile" data-portrait={photo.height > photo.width || undefined}>
            <figure>
              <button className="photo-tile-button" aria-label={`放大查看《${photo.title}》`} type="button" onClick={event => openPhotoViewer(event.currentTarget, () => setOpenId(photo.id), !lowTraffic)}>
                <img data-photo-transition={photo.id} src={preview} srcSet={candidates} sizes={lowTraffic ? "220px" : imageSizes(layout)} alt={photo.alt} width={photo.width} height={photo.height}
                  loading={index === 0 && !lowTraffic ? 'eager' : 'lazy'} decoding="async" />
                {spatial && photo.focusSrc && <span className="wall-focus" aria-hidden="true" data-src={photo.focusSrc}/>}
                <span className="photo-zoom-mark" aria-hidden="true"><Maximize2 size={16} /></span>
              </button>
              <figcaption className="photo-tile-caption">
                {kind === 'young' && layout === 'depth' && <blockquote>“{photo.story}”</blockquote>}
                <div className="photo-tile-info">
                  <p className="photo-tile-title">{photo.title}</p>
                  <span className="photo-tile-credit">{credit(photo)}{creator && <span>作品创作 · {creator.name}</span>}</span>
                </div>
                <time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time>
              </figcaption>
            </figure>
          </li>
        })}
      </ul>
      {openId && viewerPhotos.some(photo => photo.id === openId) && <PhotoViewer photos={viewerPhotos} initialId={openId}
        historyScope={historyScope} onClose={() => setOpenId(null)} />}
    </>
  )
}
