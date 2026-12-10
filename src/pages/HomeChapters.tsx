import { useState } from 'react'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getChild, getPhoto, photographerName, photosForAlbum, recentAlbums } from '../data'
import type { Photo } from '../data'
import './chapters.css'

function Photograph({ photo, transition = false }: { photo: Photo; transition?: boolean }) {
  return <img
    src={photo.src} alt={photo.alt} width={photo.width} height={photo.height}
    loading="lazy" decoding="async" data-photo-transition={transition ? photo.id : undefined}
  />
}

function Perspectives() {
  const [childView, setChildView] = useState(false)
  const pictures = [getPhoto('stream'), getPhoto('boat')]
  const photo = pictures[childView ? 1 : 0]
  if (!photo) return null
  const route = childView ? '/young-photographers' : '/teacher'

  return <section id="perspectives" className="essay-perspectives essay-width" tabIndex={-1} aria-labelledby="perspective-title">
    <header className="essay-scene-heading" data-reveal>
      <h2 id="perspective-title">同一条小溪，<br/>两种视角。</h2>
      <div className="essay-view-controls" role="group" aria-label="切换拍摄视角">
        <button type="button" aria-pressed={!childView} onClick={() => setChildView(false)}>老师看见的</button>
        <button type="button" aria-pressed={childView} onClick={() => setChildView(true)}>孩子看见的</button>
      </div>
    </header>
    <div className="essay-view-spread">
      <figure className="essay-view-photo">
        <Link to={route} aria-label={childView ? '浏览小小摄影师作品' : '浏览周老师的作品'}>
          <Photograph key={photo.id} photo={photo} transition/>
        </Link>
        <figcaption><span>摄影／{photographerName(photo)}</span><time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time></figcaption>
      </figure>
      <div className="essay-view-story">
        <div className="essay-switch-caption" aria-live="polite" aria-atomic="true">
          {pictures.map(picture => picture && <div key={picture.id} aria-hidden={picture.id !== photo.id}>
            <h3>{picture.title}</h3>
            <p>{picture.story}</p>
          </div>)}
        </div>
        <Link className="essay-inline-link" to={route}>{childView ? '小小摄影师' : '周老师的镜头'}<ArrowUpRight aria-hidden="true" size={17}/></Link>
      </div>
    </div>
  </section>
}

function RecentAlbums() {
  return <section className="essay-time essay-width" aria-labelledby="recent-title">
    <header className="essay-time-heading" data-reveal>
      <h2 id="recent-title">最近的时光</h2>
      <Link className="essay-inline-link" to="/albums">翻阅时光相册<ArrowUpRight aria-hidden="true" size={17}/></Link>
    </header>
    <div className="essay-album-strip">
      {recentAlbums().map(album => {
        const cover = getPhoto(album.coverId)
        if (!cover) return null
        return <Link className="essay-date" to={'/albums/' + album.id} key={album.id}>
          <time dateTime={album.date}>{album.date.replaceAll('-', '.')}</time>
          <div className="essay-date-photo"><Photograph photo={cover} transition/></div>
          <h3>{album.title}<ArrowUpRight aria-hidden="true" size={16}/></h3>
          <span>{photosForAlbum(album.id).length} 张照片</span>
        </Link>
      })}
    </div>
  </section>
}

function GrowthMoments() {
  const photo = getPhoto('friends')
  if (!photo) return null
  const subjects = photo.subjectIds.map(getChild).filter(child => child !== undefined)
  return <section className="essay-growth essay-width" aria-labelledby="moment-title" data-reveal>
    <figure>
      <Photograph photo={photo}/>
      <figcaption>《{photo.title}》　摄影／{photographerName(photo)}</figcaption>
    </figure>
    <div className="essay-growth-copy">
      <Link className="essay-inline-link" to="/growth">成长小册<ArrowUpRight aria-hidden="true" size={17}/></Link>
      <h2 id="moment-title">一起长大。</h2>
      <p>{photo.story}</p>
      <div className="essay-journal-links">
        {subjects.map(child => <Link key={child.id} to={'/growth/' + child.id}>{child.name}的手记<ArrowRight aria-hidden="true" size={15}/></Link>)}
      </div>
    </div>
  </section>
}

function FutureLetter() {
  const photo = getPhoto('clouds')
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
