import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { children, getChild, getPhoto, homePerspectives, photographerName, photos, photosForAlbum, recentAlbums, type Photo } from '../data'
import { FutureLetter } from './FutureLetter'
import { useScrollScene } from '../motion/useScrollScene'
import './chapters.css'

function Photograph({ photo, sizes = '(max-width:600px) 90vw, 50vw' }: { photo: Photo; sizes?: string }) {
  return <img src={photo.src} srcSet={photo.srcSet} sizes={sizes} alt={photo.alt} width={photo.width} height={photo.height}
    style={{ '--photo-ratio': photo.width / photo.height } as CSSProperties} data-photo-transition={photo.id} loading="lazy" decoding="async"/>
}

function Print({ photo, sizes }: { photo: Photo; sizes?: string }) {
  return <span className="perspective-print" style={{ '--photo-ratio': photo.width / photo.height } as CSSProperties}>
    <Photograph photo={photo} sizes={sizes}/>
    {photo.focusSrc && <span className="perspective-focus" aria-hidden="true"
      style={{ backgroundImage: 'url("' + photo.focusSrc + '")' }}/>}
  </span>
}

function Perspectives() {
  const section = useRef<HTMLElement>(null)
  const [childView, setChildView] = useState(false)
  const pair = homePerspectives()

  // Prepare just the moving photographic layers shortly before the room enters.
  useEffect(() => {
    const room = section.current
    if (!room || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(([entry]) => {
      room.toggleAttribute('data-near-viewport', entry.isIntersecting)
    }, { rootMargin: '40% 0px' })
    observer.observe(room)
    return () => observer.disconnect()
  }, [])

  useScrollScene(section, (scope, { gsap, compact }) => {
    if (!pair) return
    const nearFocus = scope.querySelector('.near-perspective .perspective-focus')
    const farFocus = scope.querySelector('.far-perspective .perspective-focus')
    const childLight = scope.querySelector('.pair-air-child')
    const exposure = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: scope, start: 'top 88%', end: compact ? 'top 5%' : 'top top',
        scrub: compact ? true : .18, invalidateOnRefresh: true,
      },
    })
    exposure
      .fromTo('.near-perspective .perspective-print',
        { clipPath: compact ? 'inset(4% 0% 0% 0%)' : 'inset(4% 7% 4% 2%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: .65 }, 0)
      .fromTo('.perspective-heading h2', { opacity: .62, filter: 'blur(2px)' },
        { opacity: 1, filter: 'blur(0px)', duration: .38 }, .05)

    if (nearFocus) exposure.fromTo(nearFocus, { opacity: .94 }, { opacity: 0, duration: .50 }, .06)

    // Two original-ratio prints trade visual weight. The controls stay on the still reading plane.
    const crossing = gsap.timeline({
      defaults: { ease: 'sine.inOut' },
      scrollTrigger: {
        trigger: scope, start: compact ? 'top 52%' : 'top 18%',
        end: compact ? 'bottom 75%' : 'bottom 85%', scrub: compact ? true : .22,
        invalidateOnRefresh: true,
      },
    })
    crossing
      .fromTo('.pair-air', { yPercent: 3, scale: 1.06 }, { yPercent: -4, scale: 1, duration: 1 }, 0)
      .fromTo('.near-perspective', { scale: 1, xPercent: 0 }, {
        scale: compact ? .975 : .86, xPercent: compact ? 0 : -3, duration: .94,
      }, .04)
      .fromTo('.far-perspective figure',
        { scale: compact ? .94 : .74, yPercent: compact ? 3 : 13, xPercent: compact ? 0 : 6 },
        { scale: 1, yPercent: compact ? 0 : -4, xPercent: 0, duration: .88 }, .08)
    if (childLight) crossing.fromTo(childLight, { opacity: .16 }, { opacity: .87, duration: .84 }, .12)
    if (farFocus) crossing.fromTo(farFocus, { opacity: .78 }, { opacity: 0, duration: .46 }, .16)
    if (!compact) {
      crossing.fromTo('.perspective-words', { opacity: .8 },
        { opacity: 1, duration: .3 }, .24)
    }
  }, [pair?.album.id, childView])

  if (!pair) return <section className="essay-width perspective-fallback" id="perspectives" tabIndex={-1}>
    <h2>两种目光</h2><Link to="/teacher">周老师的镜头</Link><Link to="/young-photographers">小小摄影师</Link>
  </section>
  const near = childView ? pair.child : pair.teacher
  const far = childView ? pair.teacher : pair.child
  const nearRoute = childView ? '/young-photographers?photographer=' + near.photographerId : '/teacher'
  const farRoute = childView ? '/teacher' : '/young-photographers?photographer=' + far.photographerId
  return <section ref={section} id="perspectives" className="perspectives" tabIndex={-1} aria-labelledby="perspective-title">
    <div className="pair-room" aria-hidden="true">
      <div className="pair-air">
        {near.ambientSrc && <span style={{ backgroundImage: 'url("' + near.ambientSrc + '")' }}/>}
        {far.ambientSrc && <span className="pair-air-child" style={{ backgroundImage: 'url("' + far.ambientSrc + '")' }}/>}
        {far.focusSrc && <i className="pair-reflection" style={{ backgroundImage: 'url("' + far.focusSrc + '")' }}/>}
      </div>
    </div>
    <div className="perspective-stage essay-width">
      <header className="perspective-heading">
        <div><time dateTime={pair.album.date}>{pair.album.date.replaceAll('-','.')}</time><h2 id="perspective-title">同一天，两种目光。</h2></div>
        <div className="viewpoint-switch" role="group" aria-label="切换拍摄视角">
          <button type="button" aria-pressed={!childView} onClick={() => setChildView(false)}>老师看见的</button>
          <button type="button" aria-pressed={childView} onClick={() => setChildView(true)}>孩子看见的</button>
        </div>
      </header>
      <div className="perspective-pair">
        <figure className="near-perspective">
          <Link to={nearRoute} aria-label={childView ? '浏览小小摄影师作品' : '浏览周老师的作品'}><Print photo={near}/></Link>
          <figcaption aria-live="polite"><strong>{near.title}</strong><span>{photographerName(near)} 摄</span></figcaption>
        </figure>
        <div className="far-perspective">
          <figure>
            <Link to={farRoute}><Print photo={far} sizes="(max-width:600px) 47vw, 34vw"/>
              <span className="side-credit">{photographerName(far)}的视角<ArrowUpRight size={13} aria-hidden="true"/></span></Link>
          </figure>
          <div className="perspective-words"><p>{near.story}</p><Link className="essay-inline-link" to={nearRoute}>{childView ? '小小摄影师' : '周老师的镜头'}<ArrowUpRight size={15} aria-hidden="true"/></Link></div>
        </div>
      </div>
    </div>
  </section>
}

function RecentAlbums() {
  const dates = recentAlbums().map(album => ({ album, cover:getPhoto(album.coverId) ?? photosForAlbum(album.id)[0] }))
  const [active, setActive] = useState(0)
  if (!dates.length) return null
  return <section className="season-index essay-width" aria-labelledby="recent-title">
    <div className="season-light" aria-hidden="true">{dates.map(({ album,cover },i) =>
      cover?.ambientSrc && <span key={album.id} data-active={active === i} style={{ backgroundImage: 'url("' + cover.ambientSrc + '")' }}/>
    )}</div>
    <div className="season-heading"><h2 id="recent-title">最近的时光</h2><Link className="essay-inline-link" to="/albums">时光相册<ArrowUpRight size={15} aria-hidden="true"/></Link></div>
    <div className="season-entries">
      {dates.map(({album,cover}, i) => <Link key={album.id} className="season-entry" data-active={active === i}
        to={'/albums/' + album.id} onFocus={() => setActive(i)} onPointerEnter={() => setActive(i)}>
        <span className="season-text"><time dateTime={album.date}>{album.date.replaceAll('-','.')}</time>
          <strong>{album.title}</strong><span>{photosForAlbum(album.id).length} 张照片</span></span>
        {cover && <span className="season-preview"><Photograph photo={cover} sizes="(max-width:600px) 27vw, 38vw"/></span>}
      </Link>)}
    </div>
  </section>
}

function GrowthMoments() {
  const section = useRef<HTMLElement>(null)
  const photo = photos.find(work => work.subjectIds.length > 1) ?? photos.find(work => work.subjectIds.length === 1)
  const subjects = photo?.subjectIds.map(getChild).filter(child => child !== undefined) ?? children.slice(0,1)
  useScrollScene(section, (scope, { gsap, compact }) => {
    const daylight = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: scope, start: 'top 96%', end: 'bottom 12%', scrub: true },
    })
    daylight.fromTo('.growing-atmosphere', { xPercent: -3, opacity: .32 },
      { xPercent: compact ? 1 : 4, opacity: .72, duration: 1 }, 0)
    if (!compact) daylight.fromTo('.growing-inner figure', { y: 17 }, { y: -13, duration: 1 }, 0)
  }, [photo?.id])
  if (!photo || !subjects.length) return null
  const child = subjects[0]
  return <section ref={section} className="growing-light" aria-labelledby="moment-title">
    <span className="growing-atmosphere" aria-hidden="true" style={{
      backgroundImage: photo.ambientSrc ? 'url("' + photo.ambientSrc + '")' : undefined,
    }}/>
    <div className="growing-inner essay-width">
      <div className="growing-words">
        <h2 id="moment-title">一起长大。</h2>
        <blockquote>“{child.wish}”<cite>{child.name}的小愿望</cite></blockquote>
        <div className="growing-links">{subjects.map(subject => <Link key={subject.id} to={'/growth/' + subject.id}>{subject.name}的手记<ArrowUpRight size={14} aria-hidden="true"/></Link>)}</div>
        <Link className="essay-inline-link" to="/growth">翻开成长小册<ArrowUpRight size={15} aria-hidden="true"/></Link>
      </div>
      <figure style={{ '--photo-ratio': photo.width / photo.height } as CSSProperties}>
        <Link to={'/albums/' + photo.albumId}><Photograph photo={photo}/></Link>
        <figcaption><span>{photo.title}</span><time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-','.')}</time></figcaption></figure>
    </div>
  </section>
}

export function HomeChapters() {
  return <div className="home-photo-essay">
    <Perspectives/>
    <RecentAlbums/>
    <GrowthMoments/>
    <FutureLetter/>
  </div>
}
