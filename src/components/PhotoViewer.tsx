import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ArrowUpRight, Download, Expand, Film, Images, Info, Link2, Minimize2, Pause, Play, X, ZoomIn, ZoomOut } from 'lucide-react'
import { archiveAlbumPath, archiveChildPath, getChild, photographerName, publicPhotoPath, type Photo } from '../data'
import { allowsMotion, changeView, decodePrint, visiblePhoto } from './photoMotion'
import { projectPrint, supportsPrintFlight } from './printFlight'
import { usePhotoGestures } from './usePhotoGestures'
import './viewer.css'

let triggerForViewer: { element: HTMLElement; flight: boolean } | null = null

export function openPhotoViewer(opener: HTMLElement, open: () => void, spatial = false) {
  const source = opener.ownerDocument === document ? opener.querySelector<HTMLImageElement>('img[data-photo-transition]') : null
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
  return { aspectRatio: photo.width / photo.height, width: `min(100cqw, calc(100cqh * ${photo.width / photo.height}))` }
}

const THUMB_BATCH = 12
const SLIDE_INTERVAL = 4200

type ViewerEntry = { id: string; scope?: string; photoId: string; originId?: string }

function viewerEntry(state: unknown) {
  return (state as { photoViewerEntry?: ViewerEntry } | null)?.photoViewerEntry
}

/** Resolve history IDs against the collection that is still available on the current route. */
export function useRestorePhotoViewer(scope: string, onRestore: (id: string) => void) {
  const location = useLocation()
  const action = useNavigationType()
  const restore = useRef(onRestore)
  const restored = useRef<string | null>(null)
  useLayoutEffect(() => { restore.current = onRestore }, [onRestore])
  useEffect(() => {
    const entry = viewerEntry(location.state)
    if (action !== 'POP' || entry?.scope !== scope) {
      restored.current = null
      return
    }
    if (restored.current !== location.key) {
      restored.current = location.key
      restore.current(entry.photoId)
    }
  }, [action, location.key, location.state, scope])
}

type PhotoViewerProps = {
  photos: Photo[]
  initialId: string
  onClose: (currentPhotoId: string) => void
  historyScope?: string
}

export function PhotoViewer(props: PhotoViewerProps) {
  return props.photos.length ? <Viewer {...props} /> : null
}

function Viewer({ photos, initialId, onClose, historyScope }: PhotoViewerProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const localEntryId = useId()
  const historyState = location.state as Record<string, unknown> | null
  const existingEntry = viewerEntry(historyState)
  const restoredEntry = useRef(historyScope && existingEntry?.scope === historyScope && existingEntry.photoId === initialId ? existingEntry : null)
  const viewerEntryId = restoredEntry.current?.id ?? localEntryId
  const ownsEntry = useRef(false)
  const entryPushed = useRef(Boolean(restoredEntry.current))
  const originId = useRef(restoredEntry.current?.originId)
  const backClose = useRef<() => void>(() => {})
  const dialog = useRef<HTMLDialogElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const shareField = useRef<HTMLInputElement>(null)
  const thumbList = useRef<HTMLUListElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const hasFlight = useRef(false)
  const isClosing = useRef(false)
  const request = useRef(0)
  const requested = useRef(initialId)
  const [activeId, setActiveId] = useState(initialId)
  const [leaving, setLeaving] = useState<LeavingPrint | null>(null)
  const [notice, setNotice] = useState('')
  const [immersive, setImmersive] = useState(false)
  const [videoId, setVideoId] = useState<string | null>(null)
  const [info, setInfo] = useState(false)
  const [showThumbs, setShowThumbs] = useState(false)
  const [thumbPage, setThumbPage] = useState(0)
  const [jump, setJump] = useState('')
  const [playing, setPlaying] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const index = Math.max(0, photos.findIndex(photo => photo.id === activeId))
  const photo = photos[index]
  const archived = !photo.exhibitionAsset && !photo.homeOnly
  const creator = photo.creatorId ? getChild(photo.creatorId) : undefined
  const subjects = photo.subjectIds.map(getChild).filter(child => child !== undefined)
  const multiple = photos.length > 1
  const thumbStart = thumbPage * THUMB_BATCH
  const thumbEnd = Math.min(thumbStart + THUMB_BATCH, photos.length)
  const videoPlaying = videoId === photo.id
  const shareUrl = new URL(publicPhotoPath(photo.id).slice(1), new URL(import.meta.env.BASE_URL, window.location.origin))
  const standalone = location.pathname.replace(/\/$/, '') === '/photo'
  const ownsCurrentEntry = existingEntry?.id === viewerEntryId

  useLayoutEffect(() => {
    ownsEntry.current = ownsCurrentEntry
    backClose.current = () => close(false)
  })

  useEffect(() => {
    if (standalone) return
    function handlePop(event: PopStateEvent) {
      if (entryPushed.current && viewerEntry(event.state?.usr)?.id !== viewerEntryId) queueMicrotask(() => {
        if (!isClosing.current && dialog.current?.open) backClose.current()
      })
    }
    window.addEventListener('popstate', handlePop)
    return () => window.removeEventListener('popstate', handlePop)
  }, [standalone, viewerEntryId])

  useEffect(() => {
    if (standalone) return
    // The routed view can trail an already-completed browser Back by one frame.
    // Never let an older viewer render replace the history entry the browser just reached.
    if ((window.history.state?.key ?? 'default') !== location.key) return
    if (!entryPushed.current || ownsCurrentEntry && existingEntry.photoId !== photo.id) {
      entryPushed.current = true
      const { pathname, search, hash } = location
      navigate({ pathname, search, hash }, {
        state: { ...historyState, photoViewerEntry: { id: viewerEntryId, scope: historyScope, photoId: photo.id, originId: originId.current } satisfies ViewerEntry },
        replace: Boolean(existingEntry),
        preventScrollReset: true,
      })
    }
  }, [location, navigate, historyState, standalone, ownsCurrentEntry, viewerEntryId, historyScope, existingEntry, photo.id])

  useLayoutEffect(() => {
    const modal = dialog.current
    const previous = originId.current ? visiblePhoto(originId.current)?.closest<HTMLElement>('button') : null
    const before = triggerForViewer?.element ?? previous ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    hasFlight.current = Boolean(triggerForViewer?.flight)
    opener.current = before
    originId.current ??= before?.querySelector<HTMLImageElement>('img[data-photo-transition]')?.dataset.photoTransition ?? initialId
    const previousOverflow = document.body.style.overflow
    if (modal) {
      modal.dataset.aperture = hasFlight.current ? 'flip' : document.documentElement.dataset.viewCut === 'open-print' ? 'shared' : 'local'
      modal.showModal()
    }
    closeButton.current?.focus({ preventScroll: true })
    document.body.style.overflow = 'hidden'
    return () => {
      request.current += 1
      modal?.close()
      document.body.style.overflow = previousOverflow
      if (!isClosing.current) before?.focus({ preventScroll: true })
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

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    setThumbPage(Math.floor(index / THUMB_BATCH))
    setJump(String(index + 1))
    setShowShare(false)
  }, [index, photo.id])

  useLayoutEffect(() => {
    const list = thumbList.current
    const selected = list?.querySelector('button[aria-current="true"]')
    if (!list || !selected) return
    const outer = list.getBoundingClientRect()
    const inner = selected.getBoundingClientRect()
    if (inner.left < outer.left) list.scrollLeft += inner.left - outer.left - 3
    else if (inner.right > outer.right) list.scrollLeft += inner.right - outer.right + 3
  }, [showThumbs, thumbPage, index])

  useEffect(() => {
    if (!showShare) return
    shareField.current?.focus()
    shareField.current?.select()
  }, [showShare])

  function jumpTo(target: number, direction: number) {
    if (isClosing.current || !photos[target]) return
    const next = photos[target]
    const serial = ++request.current
    requested.current = next.id
    setNotice('')
    if (!allowsMotion()) {
      setLeaving(null)
      setVideoId(null)
      setActiveId(next.id)
      return
    }
    if (photo.id === next.id && !videoPlaying) return
    void decodePrint(next.originalSrc ?? next.src, next.originalSrc ? undefined : next.srcSet, '100vw').then(decoded => {
      if (serial !== request.current) return
      if (!decoded) {
        requested.current = photo.id
        setPlaying(false)
        setNotice('照片暂时无法载入，仍可继续浏览。')
        return
      }
      const outgoing = gestures.image.current
      setLeaving(outgoing?.naturalWidth ? {
        src: outgoing.currentSrc || outgoing.src,
        soft: next.focusSrc,
        ambient: photo.ambientSrc,
        ratio: photo.width / photo.height,
        direction: direction >= 0 ? 'forward' : 'backward',
        serial,
      } : null)
      setVideoId(null)
      setActiveId(next.id)
    })
  }

  function move(delta: number) {
    if (!multiple) return
    const from = photos.findIndex(work => work.id === requested.current)
    const next = ((from < 0 ? index : from) + photos.length + delta) % photos.length
    jumpTo(next, delta)
  }

  function step(delta: number) {
    setPlaying(false)
    move(delta)
  }

  const gestures = usePhotoGestures(videoPlaying ? null : photo.id, step, () => setPlaying(false))
  const zoomed = gestures.view.scale > 1

  // Start only on an explicit Play action and reset the delay once the next print has settled.
  const slide = useRef(() => {})
  useLayoutEffect(() => { slide.current = () => move(1) })
  useEffect(() => {
    if (!playing || !multiple) return
    const timer = window.setTimeout(() => { if (!document.hidden) slide.current() }, SLIDE_INTERVAL)
    function pauseWhenHidden() { if (document.hidden) setPlaying(false) }
    document.addEventListener('visibilitychange', pauseWhenHidden)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', pauseWhenHidden)
    }
  }, [playing, multiple, photo.id])

  async function toggleImmersive() {
    if (document.fullscreenElement === surface.current) await document.exitFullscreen().catch(() => setImmersive(false))
    else if (immersive) setImmersive(false)
    else {
      setImmersive(true)
      // Embedded browsers can deny native fullscreen; the photo still fills the dialog.
      const node = surface.current
      if (node?.requestFullscreen) await node.requestFullscreen().catch(() => {})
    }
  }

  function close(leaveEntry = true) {
    if (isClosing.current) return
    isClosing.current = true
    setPlaying(false)
    const print = gestures.image.current
    request.current += 1
    const finish = () => {
      const previousOpener = opener.current
      flushSync(() => onClose(photo.id))
      const alternate = previousOpener?.querySelector<HTMLImageElement>('img[data-photo-transition]')
      const target = (previousOpener?.isConnected && visiblePhoto(photo.id, previousOpener)) || visiblePhoto(photo.id)
      const returnButton = target?.closest('button') ?? (previousOpener?.isConnected ? previousOpener : null)
      // Mobile fullscreen may restore focus after the close click's default action.
      const restoreFocus = () => {
        if (returnButton?.isConnected && !document.querySelector('dialog[open]')) returnButton.focus({ preventScroll: true })
      }
      restoreFocus()
      requestAnimationFrame(restoreFocus)
      if (leaveEntry && ownsEntry.current) navigate(-1)
      return target ?? (hasFlight.current && alternate?.isConnected ? alternate : null)
    }
    if (hasFlight.current) projectPrint(print, 'return', finish)
    else changeView(print, finish, 'close-print')
  }

  function toggleVideo() {
    request.current += 1
    requested.current = photo.id
    setPlaying(false)
    setLeaving(null)
    setVideoId(videoPlaying ? null : photo.id)
  }

  async function copyShare() {
    setPlaying(false)
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard is unavailable')
      await navigator.clipboard.writeText(shareUrl.href)
      setNotice('照片链接已复制。')
    } catch {
      setShowShare(true)
    }
  }

  function changeThumbPage(page: number) {
    setThumbPage(page)
    if (thumbList.current) thumbList.current.scrollLeft = 0
  }

  function toggleThumbs() {
    setPlaying(false)
    setShowThumbs(!showThumbs)
    if (!showThumbs) setThumbPage(Math.floor(index / THUMB_BATCH))
  }

  function closeForLink(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
    isClosing.current = true
    onClose(photo.id)
  }

  return <dialog ref={dialog} className="photo-viewer" aria-label="照片放大浏览"
    onCancel={event => { event.preventDefault(); close() }}
    onKeyDown={event => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, video')) || event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      event.preventDefault()
      step(event.key === 'ArrowLeft' ? -1 : 1)
    }}>
    <div ref={surface} className={'photo-viewer-surface' + (immersive ? ' is-immersive' : '')}>
      <div className="photo-viewer-light" aria-hidden="true">
        {leaving?.ambient && <span style={{ backgroundImage: `url("${leaving.ambient}")` }}/>}
        {photo.ambientSrc && <span key={photo.id} data-entering={Boolean(leaving) || undefined} style={{ backgroundImage: `url("${photo.ambientSrc}")` }}/>}
      </div>
      <div className="photo-viewer-toolbar">
        <span className="photo-position" aria-live="polite" aria-atomic="true">{index + 1} <i>/</i> {photos.length}</span>
        <div className="photo-viewer-actions">
          {!videoPlaying && <button type="button" className="photo-viewer-btn" onClick={() => gestures.toggleZoom()}
            aria-pressed={zoomed} aria-label={zoomed ? '恢复原幅大小' : '放大照片细节'} title={zoomed ? '恢复原幅大小' : '放大照片细节'}>
            {zoomed ? <ZoomOut size={18} aria-hidden="true"/> : <ZoomIn size={18} aria-hidden="true"/>}
          </button>}
          <button type="button" className="photo-viewer-btn" onClick={toggleImmersive} aria-pressed={immersive}
            aria-label={immersive ? '退出全屏欣赏' : '全屏欣赏'} title={immersive ? '退出全屏欣赏' : '全屏欣赏'}>
            {immersive ? <Minimize2 size={19} aria-hidden="true"/> : <Expand size={19} aria-hidden="true"/>}
          </button>
          <button ref={closeButton} type="button" className="photo-viewer-btn" onClick={() => close()} aria-label="关闭照片" title="关闭照片"><X size={22} aria-hidden="true"/></button>
        </div>
      </div>
      {notice && <span className="photo-status" role="status">{notice}</span>}
      <div className="photo-stage">
        {multiple && <button className="photo-viewer-btn photo-prev" type="button" aria-label="上一张" title="上一张" onClick={() => step(-1)}><ArrowLeft size={20} aria-hidden="true"/></button>}
        <div className="photo-stage-frame" ref={gestures.viewport} {...gestures.interaction}
          data-print-direction={leaving?.direction} data-interaction={videoPlaying ? 'video' : zoomed ? 'zoomed' : 'photo'}
          onDoubleClick={event => { if (!videoPlaying) gestures.toggleZoom({ x: event.clientX, y: event.clientY }) }}>
          {photo.video && videoPlaying
            ? <video key={photo.video.src} controls playsInline preload="metadata" src={photo.video.src} poster={photo.video.poster || photo.src} aria-label={photo.video.label}>
              {photo.video.captions && <track kind="captions" src={photo.video.captions.src} srcLang={photo.video.captions.srcLang} label={photo.video.captions.label} default />}
            </video>
            : <>
              {leaving && <span key={'leaving-' + leaving.serial} className="photo-film-outgoing" aria-hidden="true" style={{
                aspectRatio: leaving.ratio, width: `min(100cqw, calc(100cqh * ${leaving.ratio}))`, backgroundImage: `url("${leaving.src}")`,
              }}/>}
              <span className="photo-film-plate" key={photo.id} style={{ ...plateSize(photo), backgroundImage: photo.focusSrc ? `url("${photo.focusSrc}")` : undefined }} data-changing={leaving ? true : undefined}>
                <img ref={gestures.image} data-photo-transition={photo.id} src={photo.originalSrc || photo.src}
                  srcSet={photo.originalSrc ? undefined : photo.srcSet} sizes="100vw" alt={photo.alt} width={photo.width} height={photo.height}
                  draggable={false} style={zoomed ? { transform: `translate3d(${gestures.view.x}px, ${gestures.view.y}px, 0) scale(${gestures.view.scale})` } : undefined}/>
                {leaving?.soft && <span className="photo-film-soft" aria-hidden="true" style={{ backgroundImage: `url("${leaving.soft}")` }}/>}
              </span>
            </>}
        </div>
        {multiple && <button className="photo-viewer-btn photo-next" type="button" aria-label="下一张" title="下一张" onClick={() => step(1)}><ArrowRight size={20} aria-hidden="true"/></button>}
      </div>
      {showThumbs && multiple && <section className="photo-thumbs" id="photo-viewer-thumbs" aria-label="缩略图导航">
        <ul ref={thumbList} aria-label={`第 ${thumbStart + 1} 至 ${thumbEnd} 张照片`}>
          {photos.slice(thumbStart, thumbEnd).map((item, offset) => {
            const target = thumbStart + offset
            return <li key={item.id}><button type="button" onClick={() => jumpTo(target, target - index)} aria-current={target === index ? 'true' : undefined}
              aria-label={`第 ${target + 1} 张 ${item.title}`} title={item.title}>
              <img src={item.thumbSrc || item.src} srcSet={item.thumbSrc ? undefined : item.srcSet} sizes="72px" alt="" loading="lazy" decoding="async"/>
            </button></li>
          })}
        </ul>
        <div className="photo-thumb-controls">
          <div className="photo-thumb-paging">
            <button type="button" className="photo-viewer-btn" aria-label="上一组缩略图" disabled={thumbStart === 0} onClick={() => changeThumbPage(thumbPage - 1)}><ArrowLeft size={17} aria-hidden="true"/></button>
            <span>{thumbStart + 1}–{thumbEnd} / {photos.length}</span>
            <button type="button" className="photo-viewer-btn" aria-label="下一组缩略图" disabled={thumbEnd >= photos.length} onClick={() => changeThumbPage(thumbPage + 1)}><ArrowRight size={17} aria-hidden="true"/></button>
          </div>
          <form onSubmit={event => { event.preventDefault(); const target = Number(jump) - 1; if (Number.isInteger(target) && target >= 0 && target < photos.length) jumpTo(target, target - index) }}>
            <input type="number" min="1" max={photos.length} inputMode="numeric" aria-label="照片序号" required value={jump} onChange={event => setJump(event.target.value)}/>
            <button type="submit">跳转</button>
          </form>
        </div>
      </section>}
      <div className="photo-viewer-footer">
        <h2 title={photo.title}>{photo.title}</h2>
        <div className="photo-viewer-actions">
          {photo.video && <button type="button" className="photo-viewer-btn" aria-label={videoPlaying ? '查看照片' : '查看短片'} title={videoPlaying ? '查看照片' : '查看短片'} aria-pressed={videoPlaying} onClick={toggleVideo}><Film size={18} aria-hidden="true"/></button>}
          {multiple && <button type="button" className="photo-viewer-btn" aria-label={playing ? '暂停幻灯片' : '播放幻灯片'} title={playing ? '暂停幻灯片' : '播放幻灯片'}
            aria-pressed={playing} onClick={() => { if (!playing && videoPlaying) toggleVideo(); setPlaying(!playing) }}>
            {playing ? <Pause size={18} aria-hidden="true"/> : <Play size={18} aria-hidden="true"/>}
          </button>}
          {multiple && <button type="button" className="photo-viewer-btn" aria-label={showThumbs ? '隐藏缩略图' : '显示缩略图'} title={showThumbs ? '隐藏缩略图' : '显示缩略图'}
            aria-controls="photo-viewer-thumbs" aria-expanded={showThumbs} onClick={toggleThumbs}><Images size={18} aria-hidden="true"/></button>}
          <button type="button" className="photo-viewer-btn" aria-label={info ? '收起照片信息' : '展开照片信息'} title={info ? '收起照片信息' : '展开照片信息'}
            aria-controls="photo-viewer-info" aria-expanded={info} onClick={() => { setPlaying(false); setInfo(!info) }}><Info size={18} aria-hidden="true"/></button>
        </div>
      </div>
      {info && <aside className="photo-viewer-details" id="photo-viewer-info" aria-label="照片信息" aria-live="polite">
        {archived ? <div className="photo-viewer-meta"><Link to={archiveAlbumPath(photo.albumId)} replace={ownsCurrentEntry} onClick={closeForLink} aria-label={'查看 ' + photo.takenAt + ' 当天相册'}><time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time><ArrowUpRight size={12} aria-hidden="true"/></Link><span>{photo.theme}</span></div> :
          <div className="photo-viewer-meta">{photo.homeOnly ? '首页展览素材' : '展览素材 · 合成影像'}</div>}
        <h3>{photo.title}</h3>
        {photo.story && <p>{photo.story}</p>}
        {archived && <dl className="photo-byline">
          <div><dt>{photo.photographerType === 'child' ? '小摄影师' : '摄影者'}</dt><dd><Link to={photo.photographerType === 'child' ? '/young-photographers?photographer=' + encodeURIComponent(photo.photographerId) : '/teacher'} replace={ownsCurrentEntry} onClick={closeForLink}>{photographerName(photo)}</Link></dd></div>
          {photo.activity && <div><dt>拍摄活动</dt><dd>{photo.activity}</dd></div>}
          {creator && <div><dt>作品创作者</dt><dd>{creator.name}</dd></div>}
          {subjects.length > 0 && <div><dt>镜头里</dt><dd>{subjects.map((child, position) => <span key={child.id}>{position > 0 && '、'}<Link to={archiveChildPath(child.id)} replace={ownsCurrentEntry} onClick={closeForLink}>{child.name}</Link></span>)}</dd></div>}
        </dl>}
        {archived && <div className="photo-info-actions">
          <button type="button" onClick={copyShare}><Link2 size={15} aria-hidden="true"/>复制作品链接</button>
          {photo.downloadAllowed === true && <a href={photo.downloadSrc || photo.originalSrc || photo.src} download><Download size={15} aria-hidden="true"/>下载照片</a>}
        </div>}
        {archived && showShare && <label className="photo-share-field">作品链接<input ref={shareField} type="url" readOnly value={shareUrl.href}/></label>}
      </aside>}
    </div>
  </dialog>
}
