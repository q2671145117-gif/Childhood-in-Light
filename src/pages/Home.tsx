import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowDown, ArrowUpRight, ChevronLeft, ChevronRight, Maximize2, Pause, Play } from 'lucide-react'
import { Link } from 'react-router-dom'
import { homeExhibits, photographerName, type Photo } from '../data'
import { openPhotoViewer, PhotoViewer } from '../components/PhotoGallery'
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

// Sample only the displayed local image. Remote archives can use the neutral wall if CORS disallows reading pixels.
function reflectedLight(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const context = canvas.getContext('2d')
  if (!context) return
  try {
    context.drawImage(image, 0, 0, 1, 1)
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data
    return 'rgb(' + [r, g, b].join(' ') + ')'
  } catch { return }
}

function Screening({ works }: { works: Photo[] }) {
  const [index, setIndex] = useState(0)
  const [previous, setPrevious] = useState<Photo | null>(null)
  const [loadedId, setLoadedId] = useState('')
  const [light, setLight] = useState<string>()
  const [playing, setPlaying] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [returning, setReturning] = useState(false)
  const room = useRef<HTMLElement>(null)
  const photo = works[index]
  const multiple = works.length > 1

  useEffect(() => {
    if (!room.current) return
    const stop = () => { if (document.hidden) setPlaying(false) }
    const observer = 'IntersectionObserver' in window
      ? new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) setPlaying(false) })
      : null
    observer?.observe(room.current)
    document.addEventListener('visibilitychange', stop)
    return () => { observer?.disconnect(); document.removeEventListener('visibilitychange', stop) }
  }, [])
  useEffect(() => {
    if (!playing || openId || loadedId !== photo.id) return
    const timer = window.setTimeout(() => {
      setPrevious(photo)
      setIndex((index + 1) % works.length)
      setReturning(false)
    }, frameTime)
    return () => clearTimeout(timer)
  }, [photo, index, works.length, playing, openId, loadedId])

  function select(next: number) {
    setPlaying(false)
    if (next === index) return
    setPrevious(photo)
    setReturning(false)
    setIndex(next)
  }
  function closeViewer(id: string) {
    setIndex(works.findIndex(work => work.id === id))
    setPrevious(null)
    setLoadedId(id)
    setReturning(true)
    setOpenId(null)
  }

  return <section ref={room} className="screening" aria-label="封面摄影作品">
    <h1 className="screening-title">童年有光</h1>
    <p className="screening-mobile-line">把今天，寄给长大的你。</p>
    <div className="screening-layout">
      <div className="screening-wall" data-opening-canvas aria-hidden="true"><div style={{ '--reflection': light } as CSSProperties}/></div>
      <div className="screening-projection">
        {previous && <div className="screening-previous" aria-hidden="true" data-releasing={loadedId === photo.id} style={sizeFor(previous)}>
          <img src={previous.src} alt="" width={previous.width} height={previous.height}/>
        </div>}
        <button type="button" key={photo.id} className="screening-frame" aria-label={'放大查看《' + photo.title + '》'}
          style={sizeFor(photo)} data-show={previous === null || loadedId === photo.id} data-returning={returning}
          onClick={event => { setPlaying(false); openPhotoViewer(event.currentTarget, () => setOpenId(photo.id)) }}
          onAnimationEnd={() => setPrevious(null)}>
          <img data-cover-photo data-photo-transition={photo.id} src={photo.src} srcSet={photo.srcSet} sizes="(max-width: 600px) 100vw, 74vw"
            width={photo.width} height={photo.height} alt={photo.alt} fetchPriority="high"
            onLoad={event => { setLoadedId(photo.id); setLight(reflectedLight(event.currentTarget)) }}/>
          <span className="screening-expand" aria-hidden="true"><Maximize2 size={16} strokeWidth={1.6}/></span>
        </button>
      </div>
      <div className="screening-index" role="group" aria-label="放映目录">
        <p className="screening-dedication">把今天，<br/>寄给长大的你。</p>
        <div className="screening-index-heading"><span>放映目录</span><span>{twoDigits(index+1)} / {twoDigits(works.length)}</span></div>
        <div className="screening-selections">
          {works.map((work, i) => <button type="button" key={work.id} aria-pressed={i === index}
            aria-label={twoDigits(i+1) + ' ' + work.title} data-select-photo={work.id} onClick={() => select(i)}>
            <span className="screening-number">{twoDigits(i+1)}</span>
            <span>{work.title}</span>
          </button>)}
        </div>
        {multiple && <button className="screening-play" type="button" data-playing={playing} onClick={() => setPlaying(p => !p)}>
          {playing ? <Pause size={13} fill="currentColor"/> : <Play size={13} fill="currentColor"/>}
          <span>{playing ? '暂停放映' : '连续放映'}</span>
        </button>}
      </div>
      <div className="screening-label" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
        <div>
          <span className="screening-credit">{photographerName(photo)}<time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time></span>
          <h2><Link to={'/albums/' + photo.albumId} aria-label={'翻开日期相册：' + photo.title}>{photo.title}<ArrowUpRight size={18} aria-hidden="true"/></Link></h2>
        </div>
        <p>{photo.story}</p>
      </div>
      <div className="screening-next">
        {multiple && <div className="screening-pager">
          <button type="button" onClick={() => select((index + works.length - 1) % works.length)} aria-label="上一张封面"><ChevronLeft size={18}/></button>
          <button type="button" onClick={() => select((index + 1) % works.length)} aria-label="下一张封面"><ChevronRight size={18}/></button>
        </div>}
        <a href="#perspectives" className="screening-enter">走进展览<ArrowDown size={15} aria-hidden="true"/></a>
      </div>
    </div>
    {openId && <PhotoViewer photos={works} initialId={openId} onClose={closeViewer}/>}
  </section>
}

export function HomePage() {
  const [works] = useState(initialProgramme)
  const home = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!home.current || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(entries => {
      for (const { isIntersecting, target } of entries) {
        if (isIntersecting) {
          target.classList.remove('awaiting-light')
          observer.unobserve(target)
        }
      }
    }, { rootMargin: '0px 0px 32px', threshold: 0.01 })
    for (const block of home.current.querySelectorAll('[data-reveal]')) {
      if (block.getBoundingClientRect().top > innerHeight) {
        block.classList.add('awaiting-light')
        observer.observe(block)
      }
    }
    return () => observer.disconnect()
  }, [])
  return <div ref={home} className="light-exhibition">
    {works.length > 0 ? <Screening works={works}/> : <h1 className="empty-exhibition">童年有光</h1>}
    <HomeChapters/>
  </div>
}
