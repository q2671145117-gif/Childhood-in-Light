import { Link } from 'react-router-dom'
import { getChild, getPhoto, photographerName, photosForAlbum, recentAlbums } from '../data'
import type { Photo } from '../data'
import './chapters.css'

const viewpoints = [
  { photoId: 'hero', title: '周老师的镜头', path: '/teacher' },
  { photoId: 'leaves', title: '小小摄影师', path: '/young-photographers' },
]

function Photograph({ photo }: { photo: Photo }) {
  return <img className="chapter-photograph" src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy"/>
}

function Perspectives() {
  return <section className="chapter-views chapter-inset" id="perspectives" tabIndex={-1} aria-labelledby="views-title">
    <header className="chapter-head">
      <h2 id="views-title">两种视角</h2>
      <span className="chapter-intro">同一段童年，两种看见的方式。</span>
    </header>
    <div className="chapter-view-plates">
      {viewpoints.map(({ photoId, title, path }) => {
        const photo = getPhoto(photoId)
        if (!photo) return null
        return <article className="chapter-view" key={photoId}>
          <Link to={path} className="chapter-view-link">
            <figure>
              <Photograph photo={photo}/>
              <figcaption>《{photo.title}》<span>摄影／{photographerName(photo)}</span></figcaption>
            </figure>
            <h3>{title}<span aria-hidden="true">↗</span></h3>
          </Link>
        </article>
      })}
    </div>
  </section>
}

function RecentAlbums() {
  return <section className="chapter-recent chapter-inset" aria-labelledby="recent-title">
    <header className="chapter-head">
      <h2 id="recent-title">最近的时光</h2>
      <Link className="chapter-more" to="/albums">查看时光相册<span aria-hidden="true">↗</span></Link>
    </header>
    <div className="chapter-albums">
      {recentAlbums().map(album => {
        const photo = getPhoto(album.coverId)
        if (!photo) return null
        return <Link className="chapter-album" to={'/albums/' + album.id} key={album.id}>
          <Photograph photo={photo}/>
          <div className="chapter-album-type">
            <p><time dateTime={album.date}>{album.date.replaceAll('-', '.')}</time><span>{photosForAlbum(album.id).length} 张</span></p>
            <h3>{album.title}<span aria-hidden="true">↗</span></h3>
          </div>
        </Link>
      })}
    </div>
  </section>
}

function GrowthMoments() {
  return <section className="chapter-growth" aria-labelledby="moments-title">
    <div className="chapter-inset">
      <header className="chapter-head">
        <h2 id="moments-title">成长的瞬间</h2>
        <Link className="chapter-more" to="/growth">翻开成长小册<span aria-hidden="true">↗</span></Link>
      </header>
      <div className="chapter-moments">
        {['friends', 'stream', 'window'].map(id => {
          const photo = getPhoto(id)
          if (!photo?.home) return null
          const child = getChild(photo.subjectIds[0])
          if (!child) return null
          return <Link className="chapter-moment" to={'/growth/' + child.id} key={id}>
            <Photograph photo={photo}/>
            <span>{child.name}的成长手记</span>
            <h3>{photo.title}<span aria-hidden="true">↗</span></h3>
          </Link>
        })}
      </div>
    </div>
  </section>
}

function FutureLetter() {
  const photo = getPhoto('boat')
  const creator = photo?.creatorId ? getChild(photo.creatorId) : undefined
  return <section className="chapter-future" id="future" aria-labelledby="letter-title">
    <div className="chapter-inset chapter-letter-spread">
      {photo && <figure className="chapter-letter-photo">
        <Photograph photo={photo}/>
        <figcaption><span>《{photo.title}》</span><span>摄影／{photographerName(photo)}{creator && `　纸船制作／${creator.name}`}</span></figcaption>
      </figure>}
      <div className="chapter-letter">
        <p lang="en">A Letter to the Future</p>
        <h2 id="letter-title">写给未来</h2>
        <p>长大以后，如果还记得那条小溪，就再回去走一走吧。那天折得有点歪的纸船，也曾顺着水漂得很远。</p>
        <p>以后再回来看看，这里还留着小时候的你。</p>
      </div>
    </div>
  </section>
}

export function HomeChapters() {
  return <>
    <Perspectives/>
    <RecentAlbums/>
    <GrowthMoments/>
    <FutureLetter/>
  </>
}
