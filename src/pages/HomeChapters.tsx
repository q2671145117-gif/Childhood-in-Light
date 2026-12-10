import { useRef, useState, type CSSProperties } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { albums, getChild, getPhoto, homePerspectives, photographerName, photosByChild, photosForAlbum, photosForChild, type Photo, type PhotographerType } from '../data'
import { openPhotoViewer, PhotoViewer } from '../components/PhotoGallery'
import { useScrollScene } from '../motion/useScrollScene'
import { FutureLetter } from './FutureLetter'
import './chapters.css'

const background = (src?: string) => src ? { backgroundImage: `url("${src}")` } : undefined
const aspectRatio = (photo: Photo) => ({ '--work-ratio': photo.width / photo.height } as CSSProperties)
type ScrollRange = { start: number; end: number }

function Print({ photo, sizes, eager = false }: { photo: Photo; sizes: string; eager?: boolean }) {
  return <img data-photo-transition={photo.id} src={photo.src} srcSet={photo.srcSet} sizes={sizes} width={photo.width} height={photo.height}
    alt={photo.alt} loading={eager ? 'eager' : 'lazy'} decoding="async"/>
}

function seek(rail: HTMLElement | null, range: ScrollRange | undefined, progress: number) {
  if (rail?.dataset.scrollProfile && range && range.end > range.start) {
    // A deliberate selection changes the reading point. Scrub settles the scene at the new position.
    window.scrollTo({ top: range.start + (range.end - range.start) * progress, behavior: 'smooth' })
    return true
  }
  return false
}

function WaterRoom() {
  const room = useRef<HTMLElement>(null)
  const range = useRef<ScrollRange | undefined>(undefined)
  const eye = useRef<PhotographerType>('teacher')
  const [gaze, setGaze] = useState<PhotographerType>('teacher')
  const [openId, setOpenId] = useState<string | null>(null)
  const pair = homePerspectives()
  const details = pair ? photosByChild(pair.child.photographerId).filter(photo => photo.id !== pair.child.id && photo.theme !== '天空').slice(0, 2) : []

  function changeGaze(next: PhotographerType) {
    if (eye.current !== next) {
      eye.current = next
      setGaze(next)
    }
  }

  useScrollScene(room, (scope, { gsap, compact }) => {
    if (!pair) return
    const movement = gsap.timeline({
      defaults: { ease: 'sine.inOut' },
      scrollTrigger: { trigger: scope, start: 'top top', end: 'bottom bottom', scrub: compact ? .26 : .64,
        invalidateOnRefresh: true, onRefresh: trigger => { range.current = trigger } },
    })
    const stage = scope.querySelector<HTMLElement>('.water-stage')
    if (!stage) return
    const ascent = () => -stage.offsetHeight * (compact ? .23 : .25)
    const drift = () => stage.clientWidth * (compact ? -.03 : -.025)
    movement
      .fromTo('.water-teacher-shot', { scale: 1, yPercent: 0, xPercent: 0 },
        { scale: .35, yPercent: compact ? -18 : 3, xPercent: compact ? 7 : 1, duration: .53 }, .14)
      .fromTo('.water-child-shot', { scale: compact ? .35 : .39, y: 0, x: 0 },
        { scale: compact ? 1 : 1.04, y: ascent, x: drift, duration: .60 }, .17)
      .fromTo('.water-teacher-words', { autoAlpha: 1, x: 0 }, { autoAlpha: 0, x: compact ? -6 : -32, duration: .30 }, .13)
      .fromTo('.water-child-words', { autoAlpha: 0, x: compact ? 9 : 46, filter: 'blur(3px)' },
        { autoAlpha: 1, x: 0, filter: 'blur(0px)', duration: .41 }, .48)
    const teacherFocus = scope.querySelector('.water-teacher-shot .water-soft')
    if (teacherFocus) {
      gsap.fromTo(teacherFocus, { opacity: .82 }, { opacity: 0, ease: 'none',
        scrollTrigger: { trigger: scope, start: 'top 94%', end: 'top 17%', scrub: compact ? .22 : .50 } })
      movement.to('.water-soft-depart', { opacity: .42, duration: .32 }, .31)
    }
    const boatFocus = scope.querySelector('.water-child-shot .water-soft')
    if (boatFocus) movement.fromTo(boatFocus, { opacity: .83 }, { opacity: 0, duration: .47 }, .22)

    details.forEach((_, index) => {
      const plate = scope.querySelector('.water-detail-' + (index ? 'b' : 'a'))
      const soft = plate?.querySelector('.water-soft')
      const start = .55 + index * .09
      if (!plate) return
      movement.fromTo(plate, { autoAlpha: 0, x: compact ? 17 : 90 - index * 25, y: compact ? 16 : 70 + index * 24, scale: .76 },
        { autoAlpha: 1, x: 0, y: 0, scale: 1, duration: .33 }, start)
      if (soft) movement.fromTo(soft, { opacity: .78 }, { opacity: 0, duration: .24 }, start + .08)
    })
    // Update the caption when the actual eased composition crosses the midpoint.
    movement.eventCallback('onUpdate', () => changeGaze(movement.progress() < .49 ? 'teacher' : 'child'))
  }, [pair?.album.id])

  if (!pair) return <section id="perspectives" className="water-fallback" tabIndex={-1}><h2>两种目光</h2><Link to="/teacher">周老师的镜头</Link><Link to="/young-photographers">小小摄影师</Link></section>
  const captures = [pair.teacher, pair.child, ...details]
  const active = gaze === 'teacher' ? pair.teacher : pair.child
  const childPath = '/young-photographers?photographer=' + pair.child.photographerId

  function showGaze(next: PhotographerType) {
    if (!seek(room.current, range.current, next === 'teacher' ? .04 : .98)) changeGaze(next)
  }

  return <section id="perspectives" ref={room} className="water-room" aria-labelledby="water-title"
    data-gaze-active={gaze} data-active-photo={active.id} data-ambient={active.ambientSrc} tabIndex={-1}>
    <div className="water-stage">
      <h2 id="water-title" className="sr-only">春水上的两种目光</h2>
      <header className="water-heading">
        <Link to={'/albums/' + pair.album.id}><time dateTime={pair.album.date}>{pair.album.date.replaceAll('-', '.')}</time><ArrowUpRight size={13}/></Link>
        <div className="water-titles">
          <div className="water-teacher-words"><p>{pair.teacher.title}</p><small>{photographerName(pair.teacher)} 摄</small></div>
          <div className="water-child-words"><p>{pair.child.title}</p><small>{photographerName(pair.child)} 摄</small></div>
        </div>
      </header>
      {captures.map((photo, index) => <figure className={'water-shot ' + (index < 2 ? `water-${photo.photographerType}-shot` : `water-detail water-detail-${index === 2 ? 'a' : 'b'}`)}
        key={photo.id} style={aspectRatio(photo)}>
        <button type="button" aria-label={'放大查看《' + photo.title + '》'} onClick={event => openPhotoViewer(event.currentTarget, () => setOpenId(photo.id))}>
          <Print photo={photo} sizes={index < 2 ? '(max-width:850px) 85vw, 54vw' : '(max-width:850px) 38vw, 22vw'}/>
          {photo.focusSrc && <span className="water-soft" aria-hidden="true" style={background(photo.focusSrc)}/>}
          {index === 0 && photo.focusSrc && <span className="water-soft-depart" aria-hidden="true" style={background(photo.focusSrc)}/>}
        </button>
      </figure>)}
      <div className="water-console">
        <div className="water-cut" role="group" aria-label="切换拍摄视角">
          <button type="button" data-gaze="teacher" aria-pressed={gaze === 'teacher'} onClick={() => showGaze('teacher')}>老师看见的</button>
          <button type="button" data-gaze="child" aria-pressed={gaze === 'child'} onClick={() => showGaze('child')}>孩子看见的</button>
        </div>
        <Link className="water-gallery" to={gaze === 'teacher' ? '/teacher' : childPath}
          aria-label={gaze === 'teacher' ? '浏览周老师的镜头' : '浏览小小摄影师'}>{gaze === 'teacher' ? '周老师的镜头' : '小小摄影师'}<ArrowUpRight size={14}/></Link>
      </div>
    </div>
    {openId && <PhotoViewer photos={captures} initialId={openId} onClose={() => setOpenId(null)}/>}
  </section>
}

function dailyMemory(id: string) {
  const entries = photosForAlbum(id)
  return entries.find(photo => photo.subjectIds.length > 1) ??
    entries.find(photo => photo.subjectIds.length && photo.theme === '日常生活') ??
    getPhoto(albums.find(album => album.id === id)?.coverId ?? '') ?? entries[0]
}

const memories = albums.slice(0, 4).reverse().flatMap(day => {
  const work = dailyMemory(day.id)
  return work ? [{ day, work }] : []
})

function MemoryProjection() {
  const room = useRef<HTMLElement>(null)
  const range = useRef<ScrollRange | undefined>(undefined)
  const cursor = useRef(0)
  const [selected, select] = useState(0)
  const active = memories[selected]

  function selectDay(index: number) {
    if (index !== cursor.current) {
      cursor.current = index
      select(index)
    }
  }

  useScrollScene(room, (scope, { gsap, compact }) => {
    const frames = scope.querySelectorAll<HTMLElement>('.dayframe-frame')
    if (!frames.length) return
    const marks = scope.querySelectorAll<HTMLElement>('.dayframe-voice')
    const timeline = gsap.timeline({
      defaults: { ease: 'sine.inOut' },
      scrollTrigger: { trigger: scope, start: 'top top', end: 'bottom bottom', scrub: compact ? .24 : .55,
        onRefresh: trigger => { range.current = trigger } },
    })
    const last = frames.length - 1
    const span = Math.max(last, 1)
    timeline.set('.dayframe-needle', { scaleX: 0 }, 0)
      .to('.dayframe-needle', { scaleX: 1, duration: span, ease: 'none' }, 0)
    frames.forEach((frame, index) => {
      const focus = frame.querySelector('.dayframe-soft')
      if (index) {
        timeline.fromTo(frame, { opacity:0, xPercent:compact ? 12 : 14, scale:.88 },
          { opacity:1, xPercent:0, scale:1, duration:.74 }, index - .87)
        timeline.fromTo(marks[index], { opacity:.62, y:compact ? 9 : 15 },
          { opacity:1, y:0, duration:.45 }, index - .55)
        if (focus) timeline.fromTo(focus, { opacity:.99 }, { opacity:0, duration:.50 }, index - .68)
      }
      if (index < last) {
        timeline.to(frame, { opacity:0, xPercent:compact ? -8 : -13, scale:.81, duration:.57 }, index + .43)
          .to(marks[index], { opacity:.72, y:compact ? -8 : -14, duration:.36 }, index + .39)
      }
    })
    timeline.eventCallback('onUpdate', () => selectDay(Math.min(last, Math.floor(timeline.progress() * span + .51))))
  }, [])

  if (!active) return null
  return <section ref={room} id="memories" className="dayframe-room" aria-labelledby="dayframe-title"
    data-active-photo={active.work.id} data-ambient={active.work.ambientSrc} tabIndex={-1}>
    <div className="dayframe-stage">
      <div className="dayframe-light" aria-hidden="true">
        {memories.map(({work}, index) => work.focusSrc && <div key={work.id} data-lit={index === selected} style={background(work.focusSrc)}/>)}
      </div>
      <div className="dayframe-spread">
        <header className="dayframe-header"><h2 id="dayframe-title">留在这一天</h2><Link to="/albums">时光相册<ArrowUpRight size={14}/></Link></header>
        <div className="dayframe-projector">
          <div className="dayframe-screen">
            {memories.map(({ day, work }, index) => <figure className="dayframe-frame" data-selected={index === selected} key={day.id} style={aspectRatio(work)} aria-hidden={index !== selected}>
              <Link className={index === selected ? 'dayframe-album' : 'dayframe-album-shadow'} to={'/albums/' + day.id}
                tabIndex={index === selected ? undefined : -1} aria-label={'浏览' + day.date + '的完整相册'}>
                <Print photo={work} sizes="(max-width:850px) 88vw, 51vw"/>
                {work.focusSrc && <span className="dayframe-soft" aria-hidden="true" style={background(work.focusSrc)}/>}
              </Link>
              <figcaption><span>{work.title}</span><span>{photographerName(work)} 摄</span></figcaption>
            </figure>)}
          </div>
          <div className="dayframe-index">
            {memories.map(({day, work}, index) => {
              const subjects = work.subjectIds.map(getChild).filter(item => item !== undefined)
              const entry = subjects[0]?.entries.find(item => item.date === day.date)
              return <div className="dayframe-voice" data-selected={index === selected} aria-hidden={index !== selected} key={day.id}>
                <time dateTime={day.date}>{day.date.slice(0, 4)}<b>{day.date.slice(5).replace('-', '.')}</b></time>
                <p>{entry?.text ?? day.story}</p>
                <div className="dayframe-people">
                  {subjects.map(child => <Link className="dayframe-growth" key={child.id} tabIndex={index === selected ? undefined : -1} to={'/growth/' + child.id}>{child.name}的手记<ArrowUpRight size={13}/></Link>)}
                  <Link className="dayframe-growth" tabIndex={index === selected ? undefined : -1} to={'/albums/' + day.id}>打开这一天<ArrowUpRight size={13}/></Link>
                </div>
              </div>
            })}
          </div>
        </div>
        <div className="dayframe-dates" role="group" aria-label="选择拍摄日期">
          <span className="dayframe-needle" aria-hidden="true"/>
          {memories.map(({day}, index) => <button type="button" key={day.id} data-memory-date={day.date} aria-pressed={index === selected}
            aria-label={'放映' + day.date} onClick={() => {
              if (!seek(room.current, range.current, index / Math.max(memories.length - 1, 1))) selectDay(index)
            }}><time dateTime={day.date}>{day.date.replaceAll('-', '.')}</time></button>)}
        </div>
      </div>
    </div>
  </section>
}

function GrowthSequence() {
  const child = getChild('xiaoman')
  const work = getPhoto('window') ?? (child ? photosForChild(child.id)[0] : undefined)
  const companion = getPhoto('meadow') ?? (child ? photosForChild(child.id).find(photo => photo.id !== work?.id) : undefined)
  const room = useRef<HTMLElement>(null)
  const [near, setNear] = useState(false)

  useScrollScene(room, (scope, { gsap, compact }) => {
    const plates = scope.querySelectorAll('.growth-shot')
    if (plates.length < 2) return
    let changed = false
    const shift = gsap.timeline({ defaults: { ease:'sine.inOut' }, scrollTrigger: {
      trigger:scope, start:'top 75%', end:'center 38%', scrub:compact ? .29 : .62, invalidateOnRefresh:true,
    } })
    shift.fromTo(plates[0], { xPercent:0, scale:1.06, opacity:1 },
      { xPercent:compact ? -9 : -14, scale:compact ? .90 : .85, opacity:.66, duration:.84 }, 0)
      .fromTo(plates[1], { xPercent:compact ? 12 : 21, yPercent:compact ? 22 : 31, scale:.78, opacity:.18 },
        { xPercent:0, yPercent:0, scale:1, opacity:1, duration:.93 }, .12)
      .fromTo('.growth-copy', { x:compact ? 7 : 28, opacity:.45 }, { x:0, opacity:1, duration:.56 }, .37)
    const soft = scope.querySelector('.growth-after .growth-soft')
    if (soft) shift.fromTo(soft, { opacity:.85 }, { opacity:0, duration:.58 }, .30)
    shift.eventCallback('onUpdate', () => {
      const next = shift.progress() > .58
      if (changed !== next) {
        changed = next
        setNear(next)
      }
    })
  }, [work?.id, companion?.id])

  if (!work) return null
  const current = near && companion ? companion : work
  return <section ref={room} className="growth-sequence" id="growth-moments" aria-labelledby="growth-moments-title"
    data-active-photo={current.id} data-ambient={current.ambientSrc} tabIndex={-1}>
    <div className="growth-light" aria-hidden="true">
      {[work, companion].filter(photo => photo !== undefined).map(photo =>
        photo.focusSrc && <div key={photo.id} data-lit={photo.id === current.id} style={background(photo.focusSrc)}/>)}
    </div>
    <div className="growth-inner">
      <header><h2 id="growth-moments-title">慢慢长大</h2><Link to="/growth">成长小册<ArrowUpRight size={14}/></Link></header>
      <div className="growth-screen">
        {[work, companion].filter(photo => photo !== undefined).map((photo, index) =>
          <figure key={photo.id} className={'growth-shot growth-' + (index ? 'after' : 'before')} style={aspectRatio(photo)}>
            <Link to={'/albums/' + photo.albumId} aria-label={'打开《' + photo.title + '》所在的相册'}>
              <Print photo={photo} sizes={index ? '(max-width:850px) 57vw, 40vw' : '(max-width:850px) 86vw, 55vw'}/>
              {photo.focusSrc && <span className="growth-soft" aria-hidden="true" style={background(photo.focusSrc)}/>}
            </Link>
            <figcaption><time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time><span>{photo.title}</span></figcaption>
          </figure>
        )}
        {child && <div className="growth-copy"><p>“{child.wish}”</p><Link to={'/growth/' + child.id}>{child.name}的成长小册<ArrowUpRight size={14}/></Link></div>}
      </div>
    </div>
  </section>
}

export function HomeChapters() {
  return <div className="film-chapters"><WaterRoom/><MemoryProjection/><GrowthSequence/><FutureLetter/></div>
}
