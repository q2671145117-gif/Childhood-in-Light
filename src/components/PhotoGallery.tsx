import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { changeView, visiblePhoto } from './photoMotion'
import { ArrowUpRight, ArrowLeft, ArrowRight, Expand, Maximize2, Minimize2, X } from 'lucide-react'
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
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const [activeId, setActiveId] = useState(initialId)
  const index = Math.max(0, photos.findIndex(photo => photo.id === activeId))
  const photo = photos[index]
  const creator = photo.creatorId ? getChild(photo.creatorId) : undefined
  const subjects = photo.subjectIds.map(id => getChild(id)?.name).filter(Boolean)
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
    setActiveId(photos[(index + photos.length + delta) % photos.length].id)
  }

  return (
    <dialog ref={dialog} className="photo-viewer" aria-label="照片放大浏览"
      onCancel={event => { event.preventDefault(); close() }}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          move(event.key === 'ArrowLeft' ? -1 : 1)
        }
      }}>
      <div ref={surface} className={'photo-viewer-surface' + (immersive ? ' is-immersive' : '')}>
        <div className="photo-viewer-toolbar">
          <span className="photo-position" aria-live="polite">{String(index + 1).padStart(2, '0')} <i>/</i> {String(photos.length).padStart(2, '0')}</span>
          <div className="photo-viewer-actions">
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
            <img key={photo.id} data-photo-transition={photo.id} src={photo.src} alt={photo.alt}
              style={{ aspectRatio: `${photo.width} / ${photo.height}`, width: `min(100cqw, calc(100cqh * ${photo.width / photo.height}))` }}/>
          </div>
          {multiple && <button className="photo-viewer-btn photo-next" type="button" aria-label="下一张" onClick={() => move(1)}><ArrowRight size={22} /></button>}
        </div>
        <div className="photo-viewer-details" aria-live="polite">
          <div>
            <div className="photo-viewer-meta"><time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time><span>{photo.theme}</span></div>
            <h2>{photo.title}</h2>
            <p>{photo.story}</p>
          </div>
          <dl className="photo-byline">
            <div><dt>{photo.photographerType === 'child' ? '小摄影师' : '摄影者'}</dt><dd>{photographerName(photo)}</dd></div>
            {creator && <div><dt>作品创作者</dt><dd>{creator.name}</dd></div>}
            {subjects.length > 0 && <div><dt>镜头里</dt><dd>{subjects.join('、')}</dd></div>}
          </dl>
        </div>
      </div>
    </dialog>
  )
}

export function PhotoGallery({ photos }: { photos: Photo[] }) {
  const [openId, setOpenId] = useState<string | null>(null)
  if (!photos.length) return <p className="photo-empty">这一页还没有照片。</p>
  return (
    <>
      <ul className="photo-wall">
        {photos.map((photo, index) => (
          <li key={photo.id} className="photo-tile">
            <button className="photo-tile-button" aria-label={`放大查看《${photo.title}》`} type="button" onClick={event => openPhotoViewer(event.currentTarget, () => setOpenId(photo.id))}>
              <span className="photo-tile-image">
                <img data-photo-transition={photo.id} src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy" decoding="async" />
                <span className="photo-zoom-mark" aria-hidden="true"><Maximize2 size={17} /></span>
              </span>
              <span className="photo-tile-caption">
                <span className="photo-title-line">
                  <span className="photo-plate" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                  <span className="photo-tile-title">{photo.title}</span>
                  <ArrowUpRight className="photo-caption-arrow" aria-hidden="true" size={16}/>
                </span>
                <span className="photo-caption-meta"><span>{credit(photo)}</span><time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time></span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {openId && photos.some(photo => photo.id === openId) && <PhotoViewer photos={photos} initialId={openId} onClose={() => setOpenId(null)} />}
    </>
  )
}
