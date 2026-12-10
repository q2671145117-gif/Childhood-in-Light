import { useRef, useState, type CSSProperties } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { albums, getChild, getPhoto, homePerspectives, photographerName, photosForAlbum, type Photo, type PhotographerType } from '../data'
import { openPhotoViewer, PhotoViewer } from '../components/PhotoGallery'
import { useScrollScene } from '../motion/useScrollScene'
import { FutureLetter } from './FutureLetter'
import './chapters.css'

const background = (src?: string) => src ? { backgroundImage: `url("${src}")` } : undefined

function Print({ photo, sizes }: { photo: Photo; sizes: string }) {
  return <img data-photo-transition={photo.id} src={photo.src} srcSet={photo.srcSet} sizes={sizes} width={photo.width} height={photo.height}
    alt={photo.alt} loading="lazy" decoding="async"/>
}

function WaterRoom() {
  const room = useRef<HTMLElement>(null)
  const range = useRef<{ start: number; end: number } | undefined>(undefined)
  const eye = useRef<PhotographerType>('teacher')
  const [gaze, setGaze] = useState<PhotographerType>('teacher')
  const [openId, setOpenId] = useState<string | null>(null)
  const pair = homePerspectives()

  function changeGaze(next: PhotographerType) {
    if (eye.current === next) return
    eye.current = next
    setGaze(next)
  }

  useScrollScene(room, (scope, { gsap, compact }) => {
    if (!pair) return
    const publish = (progress: number) => changeGaze(progress < .47 ? 'teacher' : 'child')
    const movement = gsap.timeline({
      defaults: { ease: 'sine.inOut' },
      scrollTrigger: { trigger: scope, start: 'top top', end: 'bottom bottom', scrub: true, invalidateOnRefresh: true,
        onRefresh: trigger => { range.current = trigger; publish(trigger.progress) },
        onUpdate: trigger => publish(trigger.progress) },
    })
    const distance = () => compact ? -scope.clientWidth * .025 : scope.clientWidth * .045
    const ascent = () => -scope.querySelector<HTMLElement>('.water-stage')!.offsetHeight * (compact ? .19 : .235)
    movement.fromTo('.water-teacher-shot', { scale: 1, yPercent: 0, xPercent: 0 },
      { scale: compact ? .49 : .46, yPercent: compact ? -3 : 11, xPercent: compact ? 0 : 2, duration: .86 }, 0)
      .fromTo('.water-child-shot', { scale: compact ? .49 : .43, y: 0, x: 0 },
        { scale: 1, y: ascent, x: distance, duration: .9 }, .10)
    const childFocus = scope.querySelector('.water-child-shot .water-soft')
    if (childFocus) movement.fromTo(childFocus, { opacity: .8 }, { opacity: 0, duration: .48 }, .16)
    const teacherFocus = scope.querySelector('.water-teacher-shot .water-soft')
    if (teacherFocus) gsap.fromTo(teacherFocus, { opacity: .68 }, { opacity: 0, ease: 'none',
      scrollTrigger: { trigger: scope, start: 'top 85%', end: 'top 32%', scrub: true } })
  }, [pair?.album.id])

  if (!pair) return <section id="perspectives" className="water-fallback" tabIndex={-1}><h2>两种目光</h2><Link to="/teacher">周老师的镜头</Link><Link to="/young-photographers">小小摄影师</Link></section>
  const captures = [pair.teacher, pair.child]
  const active = gaze === 'teacher' ? pair.teacher : pair.child
  const where = gaze === 'teacher' ? '/teacher' : '/young-photographers?photographer=' + active.photographerId

  function showGaze(next: PhotographerType) {
    const trigger = range.current
    if (room.current?.dataset.scrollProfile && trigger && trigger.end > trigger.start) {
      window.scrollTo({ top: trigger.start + (trigger.end - trigger.start) * (next === 'teacher' ? .02 : .98), behavior: 'instant' })
    }
    changeGaze(next)
  }

  return <section id="perspectives" ref={room} className="water-room" aria-labelledby="water-title" data-gaze-active={gaze} tabIndex={-1}>
    <div className="water-stage">
      <div className="water-air" aria-hidden="true" style={background(pair.child.ambientSrc)}/>
      <header className="water-heading"><Link to={'/albums/' + pair.album.id}><time dateTime={pair.album.date}>{pair.album.date.replaceAll('-', '.')}</time><ArrowUpRight size={13}/></Link>
        <h2 id="water-title">{pair.album.title}</h2>
      </header>
      {captures.map(photo => <figure className={'water-shot water-' + photo.photographerType + '-shot'} key={photo.id}
        style={{ '--work-ratio': photo.width / photo.height } as CSSProperties}>
        <button type="button" aria-label={'放大查看《' + photo.title + '》'} onClick={event => openPhotoViewer(event.currentTarget, () => setOpenId(photo.id))}>
          <Print photo={photo} sizes="(max-width:700px) 84vw, 53vw"/>
          {photo.focusSrc && <span className="water-soft" aria-hidden="true" style={background(photo.focusSrc)}/>}
        </button>
      </figure>)}
      <div className="water-console">
        <div className="water-cut" role="group" aria-label="切换拍摄视角">
          <button type="button" data-gaze="teacher" aria-pressed={gaze === 'teacher'} onClick={() => showGaze('teacher')}>老师看见的</button>
          <button type="button" data-gaze="child" aria-pressed={gaze === 'child'} onClick={() => showGaze('child')}>孩子看见的</button>
        </div>
        <div className="water-credit" aria-live="polite"><span>《{active.title}》</span><Link to={where}>{photographerName(active)} 摄<ArrowUpRight size={14}/></Link></div>
      </div>
    </div>
    {openId && <PhotoViewer photos={captures} initialId={openId} onClose={() => setOpenId(null)}/>}
  </section>
}

function dailyMemory(id: string) {
  const entries = photosForAlbum(id)
  return entries.find(photo => photo.subjectIds.length > 1) ?? entries.find(photo => photo.subjectIds.length && photo.theme === '日常生活') ?? entries.find(photo => photo.subjectIds.length) ?? getPhoto(albums.find(album => album.id === id)?.coverId ?? '') ?? entries[0]
}

function MemoryProjection() {
  const room = useRef<HTMLElement>(null)
  const available = albums.map(day => ({ day, work: dailyMemory(day.id) })).filter(memory => memory.work)
  const sharedDay = available.find(memory => memory.work.subjectIds.length > 1)
  const picks = available.slice(0, 4)
  if (sharedDay && !picks.includes(sharedDay)) picks[picks.length - 1] = sharedDay
  const days = picks.map(memory => memory.day).reverse()
  const [selected, select] = useState(sharedDay?.day.id ?? days[0]?.id)
  const memory = picks.find(item => item.day.id === selected) ?? picks[0]
  const day = memory?.day
  const work = memory?.work
  const subjects = (work?.subjectIds ?? []).map(getChild).filter(item => item !== undefined)
  const entry = subjects[0]?.entries.find(item => item.date === day?.date)
  useScrollScene(room, (scope, { gsap, compact }) => {
    const film = scope.querySelector('.dayframe-frame')
    if (!film) return
    gsap.fromTo(film, { y: compact ? 9 : 23 }, { y: compact ? -5 : -13, ease: 'none',
      scrollTrigger: { trigger: film, start: 'top bottom', end: 'bottom top', scrub: true } })
    const focus = scope.querySelector('.dayframe-soft')
    if (focus) gsap.fromTo(focus, { opacity: .66 }, { opacity: 0, ease: 'none',
      scrollTrigger: { trigger: film, start: 'top 98%', end: 'top 59%', scrub: true } })
  }, [work?.id])
  if (!work || !day) return null
  return <section ref={room} id="memories" className="dayframe-room" aria-labelledby="dayframe-title">
    <div className="dayframe-air" aria-hidden="true" style={{ ...background(work.ambientSrc), '--day-light': `url("${work.focusSrc ?? work.src}")` } as CSSProperties}/>
    <div className="dayframe-spread">
      <header className="dayframe-header"><h2 id="dayframe-title">留在这一天</h2><Link to="/albums">时光相册<ArrowUpRight size={14}/></Link></header>
      <div className="dayframe-projector">
        <figure className="dayframe-frame" style={{ '--work-ratio': work.width / work.height } as CSSProperties}>
          <Link className="dayframe-album" to={'/albums/' + day.id} aria-label={'浏览' + day.date + '的完整相册'}>
            <Print photo={work} sizes="(max-width:700px) 92vw, 51vw"/>
            {work.focusSrc && <span className="dayframe-soft" aria-hidden="true" style={background(work.focusSrc)}/>}
          </Link>
          <figcaption><span>{work.title}</span><span>{photographerName(work)} 摄</span></figcaption>
        </figure>
        <div className="dayframe-voice" aria-live="polite">
          <time dateTime={day.date}>{day.date.slice(0, 4)}<b>{day.date.slice(5).replace('-', '.')}</b></time>
          <p>{entry?.text ?? day.story}</p>
          {subjects.length > 0 ? <div className="dayframe-people">{subjects.map(child => <Link className="dayframe-growth" key={child.id} to={'/growth/' + child.id}>{child.name}的手记<ArrowUpRight size={13}/></Link>)}</div> : <Link className="dayframe-growth" to="/growth">成长小册<ArrowUpRight size={13}/></Link>}
        </div>
      </div>
      <div className="dayframe-dates" role="group" aria-label="选择拍摄日期">{days.map(album => <button type="button" key={album.id} data-memory-date={album.date}
        aria-pressed={album.id === selected} aria-label={'放映' + album.date} onClick={() => select(album.id)}><time dateTime={album.date}>{album.date.replaceAll('-', '.')}</time></button>)}</div>
    </div>
  </section>
}

export function HomeChapters() {
  return <div className="film-chapters"><WaterRoom/><MemoryProjection/><FutureLetter/></div>
}
