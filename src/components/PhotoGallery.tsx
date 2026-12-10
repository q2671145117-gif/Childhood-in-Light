import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router-dom'
import { useScrollScene } from '../motion/useScrollScene'
import { allowsMotion, changeView, decodePrint, visiblePhoto } from './photoMotion'
import { galleryOptics } from '../motion/journey'
import { projectPrint, supportsPrintFlight } from './printFlight'
import { ArrowLeft, ArrowRight, ArrowUpRight, Expand, Film, Maximize2, Minimize2, X } from 'lucide-react'
import { getChild, photographerName, type Photo } from '../data'
import './gallery.css'

function credit(photo: Photo) {
  return photo.photographerType === 'child'
    ? `小摄影师 · ${photographerName(photo)}`
    : photographerName(photo)
}

let triggerForViewer: { element: HTMLElement; flight: boolean } | null = null

export function openPhotoViewer(opener: HTMLElement, open: () => void, spatial = false) {
  const source = opener.querySelector<HTMLImageElement>('img[data-photo-transition]')
  const hasFlight = Boolean(spatial && source?.naturalWidth && supportsPrintFlight())
  opener.focus({ preventScroll: true })
  const show = () => {
    triggerForViewer = { element: opener, flight: hasFlight }
    try {
      flushSync(open)
      return document.querySelector<HTMLImageElement>('dialog.photo-viewer[open] .photo-stage img')
    } finally {
      triggerForViewer = null
    }
  }
  if (hasFlight) projectPrint(source, 'enter', show)
  else changeView(source, show, 'open-print')
}

type LeavingPrint = {
  src: string
  ratio: number
  soft?: string
  ambient?: string
  direction: 'forward' | 'backward'
  serial: number
}

function plateSize(photo: Photo): CSSProperties {
  return {
    aspectRatio: photo.width / photo.height,
    width: `min(100cqw, calc(100cqh * ${photo.width / photo.height}))`,
  }
}

export function PhotoViewer({ photos, initialId, onClose }: {
  photos: Photo[]
  initialId: string
  onClose: (currentPhotoId: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const hasFlight = useRef(false)
  const displayImage = useRef<HTMLImageElement>(null)
  const request = useRef(0)
  const requested = useRef(initialId)
  const [leaving, setLeaving] = useState<LeavingPrint | null>(null)
  const [failed, setFailed] = useState(false)
  const [immersive, setImmersive] = useState(false)
  const [videoId, setVideoId] = useState<string | null>(null)
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const [activeId, setActiveId] = useState(initialId)
  const index = Math.max(0, photos.findIndex(photo => photo.id === activeId))
  const photo = photos[index]
  const creator = photo.creatorId ? getChild(photo.creatorId) : undefined
  const subjects = photo.subjectIds.map(getChild).filter(child => child !== undefined)
  const multiple = photos.length > 1

  useLayoutEffect(() => {
    const modal = dialog.current
    const before = triggerForViewer?.element ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    hasFlight.current = Boolean(triggerForViewer?.flight)
    opener.current = before
    const previousOverflow = document.body.style.overflow
    if (modal) {
      modal.dataset.aperture = hasFlight.current ? 'flip' :
        document.documentElement.dataset.viewCut === 'open-print' ? 'shared' : 'local'
      modal.showModal()
    }
    closeButton.current?.focus({ preventScroll: true })
    document.body.style.overflow = 'hidden'
    return () => {
      request.current += 1
      modal?.close()
      document.body.style.overflow = previousOverflow
      before?.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    function syncFullscreen() { setImmersive(document.fullscreenElement === surface.current) }
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => document.removeEventListener('fullscreenchange', syncFullscreen)
  }, [])

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => setLeaving(null), 525)
    return () => window.clearTimeout(timer)
  }, [leaving])

  async function toggleImmersive() {
    if (document.fullscreenElement === surface.current) {
      await document.exitFullscreen()
    } else if (immersive) {
      setImmersive(false)
    } else {
      setImmersive(true)
      // Embedded browsers can deny native fullscreen; the photo still fills the dialog.
      if (surface.current?.requestFullscreen) await surface.current.requestFullscreen().catch(() => {})
    }
  }

  function close() {
    const print = dialog.current?.querySelector<HTMLImageElement>('.photo-stage img') ?? null
    request.current += 1
    const finish = () => {
      const previousOpener = opener.current
      flushSync(() => onClose(photo.id))
      const alternate = previousOpener?.querySelector<HTMLImageElement>('img[data-photo-transition]')
      const target = (previousOpener?.isConnected && visiblePhoto(photo.id, previousOpener)) || visiblePhoto(photo.id)
      const returnButton = previousOpener?.isConnected ? previousOpener : target?.closest('button')
      // Mobile fullscreen may restore focus after the close click's default action.
      const restoreFocus = () => {
        if (returnButton?.isConnected && !document.querySelector('dialog[open]')) returnButton.focus({ preventScroll: true })
      }
      restoreFocus()
      requestAnimationFrame(restoreFocus)
      return target ?? (hasFlight.current && alternate?.isConnected ? alternate : null)
    }
    if (hasFlight.current) projectPrint(print, 'return', finish)
    else changeView(print, finish, 'close-print')
  }

  async function move(delta: number) {
    if (!multiple) return
    const current = Math.max(0, photos.findIndex(work => work.id === requested.current))
    const next = photos[(current + photos.length + delta) % photos.length]
    const serial = ++request.current
    requested.current = next.id
    setFailed(false)
    if (!allowsMotion()) {
      setLeaving(null)
      setVideoId(null)
      setActiveId(next.id)
      return
    }
    if (photo.id === next.id && !videoId) return
    const src = next.originalSrc ?? next.src
    const decoded = await decodePrint(src, next.originalSrc ? undefined : next.srcSet, '100vw')
    if (serial !== request.current) return
    if (!decoded) {
      requested.current = photo.id
      setFailed(true)
      return
    }

    const outgoing = displayImage.current
    if (outgoing?.naturalWidth) {
      setLeaving({
        src: outgoing.currentSrc || outgoing.src,
        soft: next.focusSrc,
        ambient: photo.ambientSrc,
        ratio: photo.width / photo.height,
        direction: delta > 0 ? 'forward' : 'backward',
        serial,
      })
    } else {
      setLeaving(null)
    }
    setVideoId(null)
    setActiveId(next.id)
  }

  function toggleVideo() {
    request.current += 1
    requested.current = photo.id
    setLeaving(null)
    setVideoId(videoId === photo.id ? null : photo.id)
  }

  return (
    <dialog ref={dialog} className="photo-viewer" aria-label="照片放大浏览"
      onCancel={event => { event.preventDefault(); close() }}
      onKeyDown={event => {
        if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !(event.target instanceof HTMLVideoElement)) {
          event.preventDefault()
          move(event.key === 'ArrowLeft' ? -1 : 1)
        }
      }}>
      <div ref={surface} className={'photo-viewer-surface' + (immersive ? ' is-immersive' : '')}>
        <div className="photo-viewer-light" aria-hidden="true">
          {leaving?.ambient && <span style={{ backgroundImage: `url("${leaving.ambient}")` }}/>}
          {photo.ambientSrc && <span key={photo.id} data-entering={Boolean(leaving) || undefined}
            style={{ backgroundImage: `url("${photo.ambientSrc}")` }}/>}
        </div>
        <div className="photo-viewer-toolbar">
          {failed && <span className="photo-status" role="status">照片暂时无法载入，仍可继续浏览。</span>}
          <span className="photo-position" aria-live="polite">{String(index + 1).padStart(2, '0')} <i>/</i> {String(photos.length).padStart(2, '0')}</span>
          <div className="photo-viewer-actions">
            {photo.video && <button type="button" className="photo-video-toggle" onClick={toggleVideo}>
              <Film size={17} aria-hidden="true" />{videoId === photo.id ? '查看照片' : '查看短片'}
            </button>}
            <button type="button" className="photo-viewer-btn" onClick={toggleImmersive} aria-pressed={immersive} aria-label={immersive ? '退出全屏欣赏' : '全屏欣赏'}>
              {immersive ? <Minimize2 size={20}/> : <Expand size={20}/>}
            </button>
            <button ref={closeButton} type="button" className="photo-viewer-btn" onClick={close} aria-label="关闭照片"><X size={22} /></button>
          </div>
        </div>
        <div className="photo-stage"
          onTouchStart={event => {
            const point = event.touches[0]
            swipeStart.current = event.touches.length === 1 && !(event.target instanceof HTMLVideoElement)
              ? { x: point.clientX, y: point.clientY }
              : null
          }}
          onTouchEnd={event => {
            const start = swipeStart.current
            swipeStart.current = null
            if (!start || !multiple || event.touches.length > 0) return
            const dx = event.changedTouches[0].clientX - start.x
            const dy = event.changedTouches[0].clientY - start.y
            if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) move(dx < 0 ? 1 : -1)
          }}
          onTouchCancel={() => { swipeStart.current = null }}>
          {multiple && <button className="photo-viewer-btn photo-prev" type="button" aria-label="上一张" onClick={() => move(-1)}><ArrowLeft size={22} /></button>}
          <div className="photo-stage-frame" data-print-direction={leaving?.direction}>
            {photo.video && videoId === photo.id
              ? <video key={photo.video.src} controls playsInline preload="metadata" src={photo.video.src} poster={photo.video.poster || photo.src} aria-label={photo.video.label}>
                {photo.video.captions && <track kind="captions" src={photo.video.captions.src} srcLang={photo.video.captions.srcLang} label={photo.video.captions.label} default />}
              </video>
              : <>
                {leaving && <span key={'leaving-' + leaving.serial} className="photo-film-outgoing" aria-hidden="true" style={{
                  aspectRatio: leaving.ratio, width: `min(100cqw, calc(100cqh * ${leaving.ratio}))`, backgroundImage: `url("${leaving.src}")`,
                }}/>}
                <span className="photo-film-plate" key={photo.id} style={{ ...plateSize(photo), backgroundImage: photo.focusSrc ? `url("${photo.focusSrc}")` : undefined }} data-changing={leaving ? true : undefined}>
                  <img ref={displayImage} data-photo-transition={photo.id} src={photo.originalSrc || photo.src}
                    srcSet={photo.originalSrc ? undefined : photo.srcSet} sizes="100vw" alt={photo.alt}
                    width={photo.width} height={photo.height}/>
                  {leaving?.soft && <span className="photo-film-soft" aria-hidden="true"
                    style={{ backgroundImage: `url("${leaving.soft}")` }}/>}
                </span>
              </>}
          </div>
          {multiple && <button className="photo-viewer-btn photo-next" type="button" aria-label="下一张" onClick={() => move(1)}><ArrowRight size={22} /></button>}
        </div>
        <div className="photo-viewer-details" aria-live="polite">
          <div>
            <div className="photo-viewer-meta"><Link to={'/albums/' + photo.albumId} onClick={() => onClose(photo.id)} aria-label={'查看 ' + photo.takenAt + ' 当天相册'}><time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time><ArrowUpRight size={12} aria-hidden="true"/></Link><span>{photo.theme}</span></div>
            <h2>{photo.title}</h2>
            <p>{photo.story}</p>
          </div>
          <dl className="photo-byline">
            <div><dt>{photo.photographerType === 'child' ? '小摄影师' : '摄影者'}</dt><dd><Link to={photo.photographerType === 'child' ? '/young-photographers?photographer=' + photo.photographerId : '/teacher'} onClick={() => onClose(photo.id)}>{photographerName(photo)}</Link></dd></div>
            {creator && <div><dt>作品创作者</dt><dd>{creator.name}</dd></div>}
            {subjects.length > 0 && <div><dt>镜头里</dt><dd>{subjects.map((child, index) => <span key={child.id}>{index > 0 && '、'}<Link to={'/growth/' + child.id} onClick={() => onClose(photo.id)}>{child.name}</Link></span>)}</dd></div>}
          </dl>
        </div>
      </div>
    </dialog>
  )
}

export type GalleryLayout = 'depth' | 'grid' | 'list'
type ExhibitionKind = 'teacher' | 'young'

function imageSizes(layout: GalleryLayout) {
  if (layout === 'list') return '(max-width: 640px) 78px, 150px'
  if (layout === 'grid') return '(max-width: 600px) 82vw, (max-width: 920px) 46vw, 31vw'
  return '(max-width: 680px) 90vw, 56vw'
}

export function PhotoGallery({ photos, viewerPhotos = photos, layout = 'depth', kind = 'teacher' }: {
  photos: Photo[]; viewerPhotos?: Photo[]; layout?: GalleryLayout; kind?: ExhibitionKind
}) {
  const wall = useRef<HTMLUListElement>(null)
  const hanging = photos.map(photo => photo.id).join('/')
  useScrollScene(wall, (scope, { gsap, compact }) => {
    if (layout !== 'depth') return
    const settle = compact ? galleryOptics.mobileSettle : galleryOptics.desktopSettle
    const focusStart = compact ? galleryOptics.mobileFocus : galleryOptics.desktopFocus
    const speed = gsap.utils.wrap(galleryOptics.speeds)
    Array.from(scope.querySelectorAll<HTMLElement>('.photo-tile')).forEach((tile, index) => {
      const plate = tile.querySelector('figure')
      const focus = tile.querySelector('.wall-focus')
      const shift = (direction: number) => {
        const travel = Math.min(compact ? galleryOptics.mobileTravel : galleryOptics.desktopTravel,
          (tile.offsetHeight + window.innerHeight) * .15)
        return direction * travel * ((speed(index + (kind === 'young' ? 1 : 0)) - 1) / .28)
      }
      if (plate) gsap.fromTo(plate, { y: () => shift(1) }, {
        y: () => shift(-1), ease: 'none', scrollTrigger: {
          trigger: tile, start: 'top 109%', end: 'bottom -10%',
          scrub: settle, invalidateOnRefresh: true,
        },
      })
      if (focus) gsap.fromTo(focus, {opacity: focusStart}, {
        opacity: 0, ease: 'none',
        scrollTrigger: {trigger: tile, start: 'top 99%', end: 'clamp(top 69%)', scrub: settle},
      })
    })
  }, [hanging, kind, layout])
  const [openId, setOpenId] = useState<string | null>(null)
  if (!photos.length) return null
  return (
    <>
      <ul ref={wall} className={'photo-wall wall-' + layout} data-gallery-kind={kind} aria-label="摄影作品">
        {photos.map((photo, index) => {
          const creator = photo.creatorId ? getChild(photo.creatorId) : undefined
          return <li key={photo.id} className="photo-tile" data-portrait={photo.height > photo.width || undefined}>
            <figure>
              <button className="photo-tile-button" aria-label={`放大查看《${photo.title}》`} type="button" onClick={event => openPhotoViewer(event.currentTarget, () => setOpenId(photo.id), true)}>
                <img data-photo-transition={photo.id} src={photo.src} srcSet={photo.srcSet} sizes={imageSizes(layout)} alt={photo.alt} width={photo.width} height={photo.height}
                  loading={index === 0 ? 'eager' : 'lazy'} decoding="async" />
                {layout === 'depth' && photo.focusSrc && <span className="wall-focus" aria-hidden="true" style={{backgroundImage: `url("${photo.focusSrc}")`}}/>}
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
      {openId && photos.some(photo => photo.id === openId) && <PhotoViewer photos={viewerPhotos} initialId={openId} onClose={() => setOpenId(null)} />}
    </>
  )
}
