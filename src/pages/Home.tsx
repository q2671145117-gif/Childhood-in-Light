import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowDown, ArrowUpRight, ChevronLeft, ChevronRight, Maximize2, Pause, Play } from 'lucide-react'
import { Link } from 'react-router-dom'
import { homeExhibits, photographerName, type Photo } from '../data'
import { openPhotoViewer, PhotoViewer } from '../components/PhotoGallery'
import { useScrollScene } from '../motion/useScrollScene'
import { HomeChapters } from './HomeChapters'
import './home.css'

const frameTime = 6800
const twoDigits = (n: number) => String(n).padStart(2, '0')

function sizeFor(photo: Photo) {
  return { '--ratio': photo.width / photo.height, '--native-width': photo.width + 'px' } as CSSProperties
}

function initialProgramme() {
  const works = homeExhibits(4)
  if (!works.length || !matchMedia('(max-width: 600px)').matches || works[0].width / works[0].height < 1.8) return works
  const near = works.findIndex(work => work.width / work.height <= 1.65 && work.width >= work.height)
  if (near <= 0) return works
  return [works[near], ...works.slice(1, near), works[0], ...works.slice(near + 1)]
}

function LightLayer({ src, previous }: { src?: string; previous?: string }) {
  return <>
    {previous && previous !== src && <img key={previous} src={previous} alt="" decoding="async" fetchPriority="low"/>}
    {src && <img key={src} className={previous && previous !== src ? 'incoming-light' : undefined}
      src={src} alt="" decoding="async" fetchPriority="low"/>}
  </>
}

function Atmosphere({ photo, previous }: { photo: Photo; previous: Photo | null }) {
  return <div className="screening-atmosphere" data-opening-canvas aria-hidden="true">
    <div className="screening-far"><LightLayer src={photo.ambientSrc} previous={previous?.ambientSrc}/></div>
    <div className="screening-middle"><LightLayer src={photo.focusSrc} previous={previous?.focusSrc}/></div>
  </div>
}

function Screening({ works }: { works: Photo[] }) {
  const [index, setIndex] = useState(0)
  const [previous, setPrevious] = useState<Photo | null>(null)
  const [loadedId, setLoadedId] = useState('')
  const [playing, setPlaying] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const room = useRef<HTMLElement>(null)
  const photo = works[index]
  const multiple = works.length > 1

  useScrollScene(room, (scope, { gsap, compact }) => {
    const reveal = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: scope, start: 'top top', end: 'bottom top', scrub: true, invalidateOnRefresh: true },
    })
    reveal.to('.screening-far', { yPercent: compact ? 5 : 15, duration: 1 }, 0)
    if (!compact) reveal.to('.screening-middle', { xPercent: 3.8, yPercent: 9, opacity: .29, duration: 1 }, 0)
    reveal.to('.screening-negative', { y: compact ? 8 : 34, scale: compact ? .988 : .948, duration: 1 }, 0)
    // Only the receding edges lose focus. The original print remains sharp underneath.
    reveal.to('.screening-rack', { opacity: compact ? .37 : .78, duration: .65 }, .35)
  })

  useEffect(() => {
    const stop = () => { if (document.hidden) setPlaying(false) }
    const observer = 'IntersectionObserver' in window
      ? new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) setPlaying(false) })
      : null
    if (room.current) observer?.observe(room.current)
    document.addEventListener('visibilitychange', stop)
    return () => { observer?.disconnect(); document.removeEventListener('visibilitychange', stop) }
  }, [])

  useEffect(() => {
    if (!playing || openId || loadedId !== photo.id) return
    const timer = window.setTimeout(() => {
      setPrevious(photo)
      setIndex((index + 1) % works.length)
    }, frameTime)
    return () => clearTimeout(timer)
  }, [photo, index, works.length, playing, openId, loadedId])

  useEffect(() => {
    if (!previous || loadedId !== photo.id) return
    const timer = window.setTimeout(() => setPrevious(null), 620)
    return () => clearTimeout(timer)
  }, [previous, loadedId, photo.id])

  function select(next: number) {
    setPlaying(false)
    if (next === index) return
    if (loadedId === photo.id) setPrevious(photo)
    setIndex(next)
  }

  function closeViewer(id: string) {
    setIndex(works.findIndex(work => work.id === id))
    setPrevious(null)
    setLoadedId(id)
    setOpenId(null)
  }

  return <section ref={room} className="screening" aria-label="封面摄影作品">
    <h1 className="screening-title">童年有光</h1>
    <div className="screening-chamber">
      <Atmosphere photo={photo} previous={previous}/>
      <div className="screening-inscription">
        <p>把今天，寄给长大的你。</p>
        <span aria-label={`第 ${index + 1} 幅，共 ${works.length} 幅`}><b>{twoDigits(index + 1)}</b> / {twoDigits(works.length)}</span>
      </div>
      <div className="screening-negative">
        {previous && <div className="screening-previous" aria-hidden="true" data-leaving={loadedId === photo.id} style={sizeFor(previous)}>
          <img src={previous.src} srcSet={previous.srcSet} sizes="(max-width: 600px) 91vw, 72vw" alt="" width={previous.width} height={previous.height}/>
        </div>}
        <button type="button" key={photo.id} className="screening-frame" aria-label={'放大查看《' + photo.title + '》'}
          style={sizeFor(photo)} data-waiting={Boolean(previous && loadedId !== photo.id)} data-developing={Boolean(previous && loadedId === photo.id)}
          onClick={event => { setPlaying(false); openPhotoViewer(event.currentTarget, () => setOpenId(photo.id)) }}>
          <img data-cover-photo data-photo-transition={photo.id} src={photo.src} srcSet={photo.srcSet}
            sizes="(max-width: 600px) 91vw, 72vw" width={photo.width} height={photo.height} alt={photo.alt} fetchPriority="high"
            onLoad={() => setLoadedId(photo.id)}/>
          {previous && photo.focusSrc && <span className="screening-incoming-focus" aria-hidden="true"
            style={{ backgroundImage: 'url("' + photo.focusSrc + '")' }}/>}
          <span className="screening-expand" aria-hidden="true"><Maximize2 size={16}/></span>
        </button>
        <span className="screening-rack" aria-hidden="true" style={{
          ...sizeFor(photo), backgroundImage: photo.focusSrc ? 'url("' + photo.focusSrc + '")' : undefined,
        }}/>
      </div>
    </div>

    <div className="screening-foot">
      <div className="screening-label" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
        <div className="screening-credit"><span>{photographerName(photo)} 摄</span><time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time></div>
        <h2><Link to={'/albums/' + photo.albumId} aria-label={'翻开日期相册：' + photo.title}>{photo.title}<ArrowUpRight size={17} aria-hidden="true"/></Link></h2>
        <p>{photo.story}</p>
      </div>
      <div className="screening-index" role="group" aria-label="放映目录">
        <div className="screening-selections">
          {works.map((work, i) => <button type="button" key={work.id} aria-pressed={i === index} title={work.title}
            aria-label={twoDigits(i + 1) + ' ' + work.title} data-select-photo={work.id} onClick={() => select(i)}>
            {work.srcSet || work.focusSrc
              ? <img src={work.focusSrc || work.src} srcSet={work.srcSet} sizes="50px" alt="" width={work.width} height={work.height} loading="lazy"/>
              : <span>{twoDigits(i + 1)}</span>}
          </button>)}
        </div>
        {multiple && <div className="screening-controls">
          <button type="button" className="screening-play" data-playing={playing} onClick={() => setPlaying(value => !value)}>
            {playing ? <Pause size={13} aria-hidden="true"/> : <Play size={13} aria-hidden="true"/>}{playing ? '暂停放映' : '连续放映'}
          </button>
          <div className="screening-pager">
            <button type="button" onClick={() => select((index + works.length - 1) % works.length)} aria-label="上一张封面"><ChevronLeft size={17}/></button>
            <button type="button" onClick={() => select((index + 1) % works.length)} aria-label="下一张封面"><ChevronRight size={17}/></button>
          </div>
        </div>}
      </div>
      <a href="#perspectives" className="screening-enter">走进展览<ArrowDown size={14} aria-hidden="true"/></a>
    </div>
    {openId && <PhotoViewer photos={works} initialId={openId} onClose={closeViewer}/>}
  </section>
}

export function HomePage() {
  const [works] = useState(initialProgramme)
  return <div className="light-exhibition">
    {works.length > 0 ? <Screening works={works}/> : <h1 className="empty-exhibition">童年有光</h1>}
    <HomeChapters/>
  </div>
}
