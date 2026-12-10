import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowDown, ArrowUpRight, ChevronLeft, ChevronRight, Expand } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getPhoto, photographerName, type Photo } from '../data'
import { openPhotoViewer, PhotoViewer } from '../components/PhotoGallery'
import { HomeChapters } from './HomeChapters'
import fieldLight from '../assets/light/hero.webp'
import doorstepLight from '../assets/light/rain-boots.webp'
import flowerLight from '../assets/light/cosmos.webp'
import meadowLight from '../assets/light/meadow.webp'
import './home.css'

// Low-frequency samples project the colors of each photograph onto the wall.
const lightMaps: Record<string, string> = {
  hero: fieldLight, 'rain-boots': doorstepLight, cosmos: flowerLight, meadow: meadowLight,
}

function artSize(work: Photo) {
  return { '--work-ratio': work.width / work.height, '--work-native': work.width + 'px' } as CSSProperties
}

function Cover() {
  // Choose the opening hanging once. Rotating a phone keeps the selected work.
  const [works] = useState(() => {
    const order = matchMedia('(max-width: 600px)').matches
      ? ['meadow', 'rain-boots', 'hero', 'cosmos']
      : ['hero', 'rain-boots', 'meadow', 'cosmos']
    return order.map(id => getPhoto(id)!)
  })
  const [index, setIndex] = useState(0)
  const [previous, setPrevious] = useState<number | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [returning, setReturning] = useState(false)
  const photo = works[index]
  const prior = previous === null ? null : works[previous]
  const [loaded, setLoaded] = useState('')
  function select(next: number) {
    if (next === index) return
    setReturning(false)
    setPrevious(index)
    setIndex(next)
  }
  function closeViewer(currentId: string) {
    setOpenId(null)
    setPrevious(null)
    setReturning(true)
    setLoaded(currentId)
    setIndex(works.findIndex(work => work.id === currentId))
  }
  return <section className="light-room" aria-label="封面摄影作品">
    <div className="light-room-inner">
      <div className="room-heading">
        <h1>童年<span>有光</span></h1>
        <p>把今天，寄给长大的你。</p>
      </div>
      <figure className="projection">
        <div className="projection-plane" data-portrait={photo.height > photo.width}>
          <div className="projection-light" aria-hidden="true">
            {works.map(item => <i key={item.id} data-lit={item.id === photo.id} style={{backgroundImage: 'url(' + lightMaps[item.id] + ')'}}/>)}
          </div>
          {prior && <div className="projection-afterimage" key={'last-' + prior.id} style={artSize(prior)} data-releasing={loaded === photo.id} aria-hidden="true">
            <img src={prior.src} width={prior.width} height={prior.height} alt=""/>
          </div>}
          <button type="button" className="projection-work" key={photo.id} style={artSize(photo)} data-returning={returning} data-ready={prior === null || loaded === photo.id} aria-label={'放大查看《' + photo.title + '》'}
            onClick={event => openPhotoViewer(event.currentTarget, () => setOpenId(photo.id))}
            onAnimationEnd={() => setPrevious(null)}>
            <img data-cover-photo data-photo-transition={photo.id} src={photo.src} width={photo.width} height={photo.height} alt={photo.alt} fetchPriority="high" onLoad={() => setLoaded(photo.id)}/>
            <span className="projection-expand" aria-hidden="true"><Expand size={17} strokeWidth={1.6}/></span>
          </button>
          {photo.height > photo.width && <p className="projection-note">{photo.story}</p>}
        </div>
        <figcaption className="room-console">
          <div className="projection-caption" aria-live="polite" aria-atomic="true">
            <Link to={'/albums/' + photo.albumId} aria-label={'翻开日期相册：' + photo.title}>{photo.title}<ArrowUpRight size={14} aria-hidden="true"/></Link>
            <div><span>{photographerName(photo)}</span><time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time></div>
          </div>
          <div className="work-picker" role="group" aria-label="选择展出的照片">
            {works.map((item, i) => <button type="button" key={item.id} aria-label={'选择《' + item.title + '》'}
              aria-pressed={i === index} onClick={() => select(i)}>
              <img src={import.meta.env.BASE_URL + 'exhibit/thumbs/' + item.id + '.webp'} alt="" width={item.width} height={item.height} style={artSize(item)}/>
            </button>)}
          </div>
          <div className="work-pager">
            <span aria-hidden="true"><b>{String(index + 1).padStart(2, '0')}</b><i>/</i>{String(works.length).padStart(2, '0')}</span>
            <button type="button" aria-label="上一张封面" onClick={() => select((index + works.length - 1) % works.length)}><ChevronLeft size={19}/></button>
            <button type="button" aria-label="下一张封面" onClick={() => select((index + 1) % works.length)}><ChevronRight size={19}/></button>
          </div>
        </figcaption>
      </figure>
      <a className="room-descent" href="#perspectives" onClick={event => {
        const section = document.getElementById('perspectives')
        if (section && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
          event.preventDefault()
          section.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
          section.focus({ preventScroll: true })
        }
      }}><ArrowDown size={15} strokeWidth={1.5} aria-hidden="true"/>走进展览</a>
    </div>
    {openId && <PhotoViewer photos={works} initialId={openId} onClose={closeViewer}/>}
  </section>
}

export function HomePage() {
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
    }, { rootMargin: '0px 0px 25px', threshold: 0.02 })
    for (const block of home.current.querySelectorAll('[data-reveal], .essay-date, .essay-view-photo, .essay-cloud')) {
      if (block.getBoundingClientRect().top > window.innerHeight) {
        block.classList.add('awaiting-light')
        observer.observe(block)
      }
    }
    return () => observer.disconnect()
  }, [])
  return <div className="light-exhibition" ref={home}><Cover/><HomeChapters/></div>
}
