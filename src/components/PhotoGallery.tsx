import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router-dom'
import { useScrollScene } from '../motion/useScrollScene'
import { changeView, visiblePhoto } from './photoMotion'
import { ArrowLeft, ArrowRight, ArrowUpRight, Expand, Film, Maximize2, Minimize2, X } from 'lucide-react'
import { getChild, photographerName, type Photo } from '../data'
import './gallery.css'

function credit(photo: Photo) {
  return photo.photographerType === 'child'
    ? `小摄影师 · ${photographerName(photo)}`
    : photographerName(photo)
}

export function openPhotoViewer(opener: HTMLElement, open: () => void) {
  const source = opener.querySelector<HTMLImageElement>('img[data-photo-transition]')
  opener.focus({ preventScroll: true })
  changeView(source, () => {
    flushSync(open)
    return document.querySelector<HTMLImageElement>('dialog.photo-viewer[open] .photo-stage img')
  })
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
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    opener.current = before
    const previousOverflow = document.body.style.overflow
    modal?.showModal()
    closeButton.current?.focus({ preventScroll: true })
    document.body.style.overflow = 'hidden'
    return () => {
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
    changeView(print, () => {
      const previousOpener = opener.current
      flushSync(() => onClose(photo.id))
      const target = (previousOpener?.isConnected && visiblePhoto(photo.id, previousOpener)) || visiblePhoto(photo.id)
      if (!previousOpener?.isConnected) target?.closest('button')?.focus({ preventScroll: true })
      return target
    })
  }

  function move(delta: number) {
    setVideoId(null)
    setActiveId(photos[(index + photos.length + delta) % photos.length].id)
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
        <div className="photo-viewer-toolbar">
          <span className="photo-position" aria-live="polite">{String(index + 1).padStart(2, '0')} <i>/</i> {String(photos.length).padStart(2, '0')}</span>
          <div className="photo-viewer-actions">
            {photo.video && <button type="button" className="photo-video-toggle" onClick={() => setVideoId(videoId === photo.id ? null : photo.id)}>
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
            swipeStart.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null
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
          <div className="photo-stage-frame">
            {photo.video && videoId === photo.id
              ? <video key={photo.video.src} controls playsInline preload="metadata" src={photo.video.src} poster={photo.video.poster || photo.src} aria-label={photo.video.label}>
                {photo.video.captions && <track kind="captions" src={photo.video.captions.src} srcLang={photo.video.captions.srcLang} label={photo.video.captions.label} default />}
              </video>
              : <img key={photo.id} data-photo-transition={photo.id} src={photo.originalSrc || photo.src} srcSet={photo.originalSrc ? undefined : photo.srcSet} sizes="100vw" alt={photo.alt}
                style={{ aspectRatio: `${photo.width} / ${photo.height}`, width: `min(100cqw, calc(100cqh * ${photo.width / photo.height}))` }}/>}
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

type GalleryLayout = 'collection' | 'portfolio' | 'list' | 'observations'

function imageSizes(layout: GalleryLayout, index: number) {
  if (layout === 'list') return '(max-width: 640px) 78px, 130px'
  if (layout === 'observations') return '(max-width: 640px) 94vw, 55vw'
  if (layout === 'portfolio' && index === 0) return '(max-width: 850px) 94vw, 72vw'
  return '(max-width: 640px) 94vw, 50vw'
}

export function PhotoGallery({ photos, viewerPhotos = photos, layout = 'collection' }: {
  photos: Photo[]; viewerPhotos?: Photo[]; layout?: GalleryLayout
}) {
  const wall = useRef<HTMLUListElement>(null)
  const hanging = photos.map(photo => photo.id).join('/')
  useScrollScene(wall, (scope, { gsap, compact }) => {
    if (layout === 'list') return
    for (const frame of scope.querySelectorAll<HTMLElement>('.wall-focus')) {
      gsap.fromTo(frame, {opacity: compact ? .52 : .69}, {
        opacity: 0, ease: 'none',
        scrollTrigger: {trigger: frame.parentElement, start: 'top 94%', end: 'top 59%', scrub: true},
      })
    }
  }, [hanging, layout])
  const [openId, setOpenId] = useState<string | null>(null)
  if (!photos.length) return null
  return (
    <>
      <ul ref={wall} className={'photo-wall wall-' + layout} aria-label="摄影作品">
        {photos.map((photo, index) => {
          const creator = photo.creatorId ? getChild(photo.creatorId) : undefined
          return <li key={photo.id} className="photo-tile" data-portrait={photo.height > photo.width || undefined}>
            <figure>
              <button className="photo-tile-button" aria-label={`放大查看《${photo.title}》`} type="button" onClick={event => openPhotoViewer(event.currentTarget, () => setOpenId(photo.id))}>
                <img data-photo-transition={photo.id} src={photo.src} srcSet={photo.srcSet} sizes={imageSizes(layout, index)} alt={photo.alt} width={photo.width} height={photo.height}
                  loading={index === 0 ? 'eager' : 'lazy'} decoding="async" />
                {layout !== 'list' && index < 9 && index % 3 !== 1 && photo.focusSrc && <span className="wall-focus" aria-hidden="true" style={{backgroundImage: `url("${photo.focusSrc}")`}}/>}
                <span className="photo-zoom-mark" aria-hidden="true"><Maximize2 size={16} /></span>
              </button>
              <figcaption className="photo-tile-caption">
                {layout === 'observations' && <blockquote>“{photo.story}”</blockquote>}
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
