import { useState, type CSSProperties } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { children, futurePhoto, getChild, getPhoto, homePerspectives, photographerName, photos, photosForAlbum, recentAlbums, type Photo } from '../data'
import './chapters.css'

function Photograph({ photo, sizes = '(max-width:600px) 90vw, 50vw' }: { photo: Photo; sizes?: string }) {
  return <img src={photo.src} srcSet={photo.srcSet} sizes={sizes} alt={photo.alt} width={photo.width} height={photo.height}
    style={{ '--photo-ratio': photo.width / photo.height } as CSSProperties} data-photo-transition={photo.id} loading="lazy" decoding="async"/>
}

function Perspectives() {
  const [childView, setChildView] = useState(false)
  const pair = homePerspectives()
  if (!pair) return <section className="essay-width perspective-fallback" id="perspectives" tabIndex={-1}>
    <h2>两种目光</h2><Link to="/teacher">周老师的镜头</Link><Link to="/young-photographers">小小摄影师</Link>
  </section>
  const near = childView ? pair.child : pair.teacher
  const far = childView ? pair.teacher : pair.child
  const nearRoute = childView ? '/young-photographers?photographer=' + near.photographerId : '/teacher'
  const farRoute = childView ? '/teacher' : '/young-photographers?photographer=' + far.photographerId
  return <section id="perspectives" className="perspectives essay-width" tabIndex={-1} aria-labelledby="perspective-title">
    <header className="perspective-heading" data-reveal>
      <div><time dateTime={pair.album.date}>{pair.album.date.replaceAll('-','.')}</time><h2 id="perspective-title">同一天，两种目光。</h2></div>
      <div className="viewpoint-switch" role="group" aria-label="切换拍摄视角">
        <button type="button" aria-pressed={!childView} onClick={() => setChildView(false)}>老师看见的</button>
        <button type="button" aria-pressed={childView} onClick={() => setChildView(true)}>孩子看见的</button>
      </div>
    </header>
    <div className="perspective-pair">
      <figure className="near-perspective">
        <Link to={nearRoute} aria-label={childView ? '浏览小小摄影师作品' : '浏览周老师的作品'}><Photograph key={near.id} photo={near}/></Link>
        <figcaption aria-live="polite"><strong>{near.title}</strong><span>{photographerName(near)} 摄</span></figcaption>
      </figure>
      <div className="far-perspective">
        <figure>
          <Link to={farRoute}><Photograph key={far.id} photo={far} sizes="(max-width:600px) 35vw, 25vw"/>
            <span className="side-credit">{photographerName(far)}的视角<ArrowUpRight size={13} aria-hidden="true"/></span></Link>
        </figure>
        <div className="perspective-words"><p>{near.story}</p><Link className="essay-inline-link" to={nearRoute}>{childView ? '小小摄影师' : '周老师的镜头'}<ArrowUpRight size={15} aria-hidden="true"/></Link></div>
      </div>
    </div>
  </section>
}

function RecentAlbums() {
  const dates = recentAlbums().map(album => ({ album, cover:getPhoto(album.coverId) ?? photosForAlbum(album.id)[0] }))
  const [active, setActive] = useState(0)
  if (!dates.length) return null
  return <section className="season-index essay-width" aria-labelledby="recent-title">
    <div className="season-heading" data-reveal><h2 id="recent-title">最近的时光</h2><Link className="essay-inline-link" to="/albums">时光相册<ArrowUpRight size={15} aria-hidden="true"/></Link></div>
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
  const photo = photos.find(work => work.subjectIds.length > 1) ?? photos.find(work => work.subjectIds.length === 1)
  const subjects = photo?.subjectIds.map(getChild).filter(child => child !== undefined) ?? children.slice(0,1)
  if (!photo || !subjects.length) return null
  const child = subjects[0]
  return <section className="growing-light" aria-labelledby="moment-title">
    <div className="growing-inner essay-width">
      <div className="growing-words" data-reveal>
        <h2 id="moment-title">一起长大。</h2>
        <blockquote>“{child.wish}”<cite>{child.name}的小愿望</cite></blockquote>
        <div className="growing-links">{subjects.map(subject => <Link key={subject.id} to={'/growth/' + subject.id}>{subject.name}的手记<ArrowUpRight size={14} aria-hidden="true"/></Link>)}</div>
        <Link className="essay-inline-link" to="/growth">翻开成长小册<ArrowUpRight size={15} aria-hidden="true"/></Link>
      </div>
      <figure data-reveal><Link to={'/albums/' + photo.albumId}><Photograph photo={photo}/></Link>
        <figcaption><span>{photo.title}</span><time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-','.')}</time></figcaption></figure>
    </div>
  </section>
}

function FutureLetter() {
  const photo = futurePhoto()
  return <section id="future" className="essay-future" aria-labelledby="letter-title">
    <div className="essay-future-field">
      <div className="essay-future-copy" data-reveal>
        <h2 id="letter-title">写给未来</h2>
        <p className="essay-letter-opening">长大以后，<br/>再抬一次头吧。</p>
        <p className="essay-letter-closing">小时候等过的那朵云，<br/>也许正经过另一片天空。</p>
      </div>
      {photo && <figure className="essay-cloud">
        <div className="essay-cloud-image">
          <Photograph photo={photo}/>
          <div className="essay-glider-flight" aria-hidden="true">
            <img src={import.meta.env.BASE_URL + 'exhibit/paper-glider.webp'} width={720} height={467} alt="" loading="lazy" decoding="async"/>
          </div>
        </div>
        <figcaption>《{photo.title}》　摄影／{photographerName(photo)}</figcaption>
      </figure>}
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
