import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowDown, ArrowUpRight, ChevronLeft, ChevronRight, Expand, Pause, Play } from 'lucide-react'
import { Link } from 'react-router-dom'
import { homeExhibits, photographerName, type Photo } from '../data'
import { openPhotoViewer, PhotoViewer } from '../components/PhotoGallery'
import { useCinematicOpening } from '../motion/useCinematicOpening'
import { useScrollScene } from '../motion/useScrollScene'
import { Cinema } from './Cinema'
import { HomeChapters } from './HomeChapters'
import './home.css'

const number = (value: number) => String(value).padStart(2, '0')

function Projection({ photo, active, high, opening, onReady }: {
  photo: Photo; active: boolean; high: boolean; opening?: boolean; onReady?: () => void
}) {
  const [unavailable, setUnavailable] = useState(false)
  const crop = photo.openingCrop
  const format = { '--work-ratio': photo.width / photo.height,
    '--subject-position': crop ? crop.x + '% ' + crop.y + '%' : undefined } as CSSProperties
  return <div className="projection" data-composed={Boolean(crop)} data-photo-unavailable={unavailable || undefined} style={format}>
    {photo.ambientSrc && (!crop || opening) && <img className={crop ? 'intro-glow' : 'projection-air'} src={photo.ambientSrc} alt="" aria-hidden="true"/>}
    <img className="projection-image" src={photo.src} srcSet={photo.srcSet}
      sizes={crop ? 'max(100vw, ' + (100 * photo.width / photo.height).toFixed(2) + 'svh)' : '(max-width: 700px) 91vw, 60vw'}
      width={photo.width} height={photo.height} alt={active ? photo.alt : ''}
      data-cover-photo={active || undefined} data-photo-transition={active ? photo.id : undefined}
      fetchPriority={high ? 'high' : 'auto'} onLoad={onReady}
      onError={() => { setUnavailable(true); onReady?.() }}/>
    {(opening || unavailable) && photo.focusSrc && <img className="intro-soft-focus" src={photo.focusSrc}
      width={photo.width} height={photo.height} alt="" aria-hidden="true"/>}
    {active && photo.focusSrc && <img className="reel-outgoing-focus" src={photo.focusSrc}
      width={photo.width} height={photo.height} alt="" aria-hidden="true"/>}
  </div>
}

function ReelStory({shot, className}: {shot: Photo; className: string}) {
  return <div className={className}><p>{shot.story}</p>
    <Link to={'/albums/' + shot.albumId}>翻开这一天<ArrowUpRight size={13} aria-hidden="true"/></Link>
  </div>
}

function OpeningReel({ works }: { works: Photo[] }) {
  const [index, setIndex] = useState(0)
  const [last, setLast] = useState<Photo | null>(null)
  const [ready, setReady] = useState('')
  const [playing, setPlaying] = useState(false)
  const [opened, setOpened] = useState<string | null>(null)
  const [firstVisit] = useState(() => document.documentElement.dataset.filmOpening === 'waiting')
  const reel = useRef<HTMLElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const shot = works[index]
  const onCover = Boolean(shot.openingCrop)

  useCinematicOpening(reel)

  useScrollScene(reel, (stage, { gsap, compact }) => {
    const exit = gsap.timeline({ defaults: { ease: 'none' },
      scrollTrigger: { trigger: stage, start: 'top top', end: 'bottom bottom', scrub: true, invalidateOnRefresh: true } })
    exit.to('.film-carrier', { scale: onCover ? (compact ? .69 : .57) : (compact ? .87 : .82),
      xPercent: compact ? (onCover ? 10 : 0) : (onCover ? 18 : 7), yPercent: compact ? -6 : -1, ease: 'sine.inOut', duration: 1 }, 0)
      .to('.reel-titling', { y: compact ? -14 : -38, autoAlpha: 0, duration: .34 }, .02)
      .fromTo('.reel-story',{autoAlpha:0, y:compact ? 4 : 9},{autoAlpha:1, y:0, duration:.38}, .36)
    gsap.to('.reel-controls', { autoAlpha:0, ease:'none',
      scrollTrigger:{ trigger:stage, start:'bottom 30%', end:'bottom 12%', scrub:true } })
    // Uncover the edges that were outside the portrait opening. The two images use the same source.
    const wide = stage.querySelector('.reel-wide-memory')
    if (compact && wide) {
      exit.to('.film-carrier', { autoAlpha: 0, duration: .4 }, .3)
        .fromTo(wide, { autoAlpha: 0, y: 13 }, { autoAlpha: 1, y: 0, duration: .43 }, .36)
    }

    // The last trace of this exposure stays visible while light from the next room arrives.
    const haze = stage.querySelectorAll('.reel-outgoing-focus')
    if (haze.length) {
      gsap.to(haze, { opacity: compact ? .56 : .74, ease: 'sine.inOut',
        scrollTrigger: { trigger: stage, start: 'bottom 100%', end: 'bottom 22%', scrub: compact ? .22 : .42, invalidateOnRefresh: true } })
    }
  }, [shot.id])

  useEffect(() => {
    const stop = () => { if (document.hidden) setPlaying(false) }
    const observer = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) setPlaying(false) })
    if (reel.current) observer.observe(reel.current)
    document.addEventListener('visibilitychange', stop)
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', stop) }
  }, [])
  useEffect(() => {
    if (!last || ready !== shot.id) return
    const id = window.setTimeout(() => setLast(null), 480)
    return () => clearTimeout(id)
  }, [last, ready, shot.id])
  useEffect(() => {
    if (!playing || opened || ready !== shot.id) return
    const id = window.setTimeout(() => { setLast(shot); setIndex((index + 1) % works.length) }, 6500)
    return () => clearTimeout(id)
  }, [playing, opened, index, works, shot, ready])

  function select(next: number) {
    setPlaying(false)
    if (next === index) return
    if (ready === shot.id) setLast(shot)
    setIndex(next)
  }
  function open(source: HTMLButtonElement | null = opener.current) {
    if (!source) return
    setPlaying(false)
    openPhotoViewer(source, () => setOpened(shot.id))
  }

  return <section className="opening-reel" ref={reel} aria-label="封面摄影作品">
    <h1 className="sr-only">童年有光</h1>
    <div className="reel-screen" data-composed={onCover}>
      <div className="film-carrier">
        <button ref={opener} className="reel-enlarge" type="button" onClick={() => open()} aria-label={'放大查看《' + shot.title + '》'}>
          <div className="intro-lens">
            {last && <div className="former-projection" aria-hidden="true"><Projection photo={last} active={false} high={false}/></div>}
            <div key={shot.id} className="current-projection" data-appearing={Boolean(last)} data-ready={ready === shot.id}>
              <Projection photo={shot} active high={index === 0} opening={firstVisit && index === 0} onReady={() => setReady(shot.id)}/>
            </div>
          </div>
        </button>
      </div>
      {onCover && <button className="reel-wide-memory" type="button" aria-label="观看开场全幅" onClick={event => open(event.currentTarget)}>
        <img data-photo-transition={shot.id} alt={shot.alt} src={shot.src} srcSet={shot.srcSet}
          sizes="90vw" width={shot.width} height={shot.height}/>
        {shot.focusSrc && <img className="reel-outgoing-focus" src={shot.focusSrc} width={shot.width} height={shot.height} alt="" aria-hidden="true"/>}
      </button>}
      <header className="reel-titling" key={shot.id} aria-live={playing ? 'off' : 'polite'}>
        <p className="reel-date"><i aria-hidden="true"/><time dateTime={shot.takenAt}>{shot.takenAt.replaceAll('-', '.')}</time></p>
        <h2 className="reel-name">{shot.id === 'pinwheel' ? <><span>追风</span><span>的下午</span></> : shot.title}</h2>
        <Link className="reel-byline" to={'/albums/' + shot.albumId} aria-label={'翻开日期相册：' + shot.title}>
          {photographerName(shot)} 摄<ArrowUpRight size={13} aria-hidden="true"/>
        </Link>
      </header>
      <ReelStory shot={shot} className="reel-story"/>
      <div className="reel-controls">
        <div className="reel-program" role="group" aria-label="放映目录">
          <div className="reel-counter" aria-label={'第 ' + (index + 1) + ' 幅，共 ' + works.length + ' 幅'}>{number(index + 1)}<i>/</i>{number(works.length)}</div>
          <div className="reel-cues">{works.map((work, i) => <button type="button" key={work.id} data-select-photo={work.id}
            aria-label={'选片：' + work.title} title={work.title} aria-pressed={i === index} onClick={() => select(i)}><i/></button>)}</div>
          {works.length > 1 && <button type="button" className="reel-play" aria-label={playing ? '暂停放映' : '连续放映'} title={playing ? '暂停放映' : '连续放映'}
            aria-pressed={playing} onClick={() => setPlaying(p => !p)}>{playing ? <Pause size={14}/> : <Play size={14}/>}</button>}
        </div>
        <a className="reel-descend" href="#perspectives">沿着风走<ArrowDown size={14} aria-hidden="true"/></a>
        <div className="reel-tools">
          <button className="see-whole" type="button" onClick={event => open(event.currentTarget)} aria-label="欣赏原幅照片"><Expand size={15}/><span>原幅</span></button>
          {works.length > 1 && <><button type="button" onClick={() => select((index - 1 + works.length) % works.length)} aria-label="上一张封面"><ChevronLeft size={19}/></button>
            <button type="button" onClick={() => select((index + 1) % works.length)} aria-label="下一张封面"><ChevronRight size={19}/></button></>}
        </div>
      </div>
    </div>
    <ReelStory shot={shot} className="static-reel-note"/>
    {opened && <PhotoViewer photos={works} initialId={opened} onClose={id => {
      const next = works.findIndex(work => work.id === id)
      if (next >= 0) setIndex(next)
      setLast(null); setOpened(null)
    }}/>}
  </section>
}

export function HomePage() {
  const [works] = useState(() => homeExhibits(5))
  return <Cinema>
    {works.length ? <OpeningReel works={works}/> : <h1>童年有光</h1>}
    <HomeChapters/>
  </Cinema>
}
