import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, Camera, ChevronLeft, ChevronRight, Image as ImageIcon, Mail, Sprout } from 'lucide-react'
import { getPhoto, photosForAlbum, recentAlbums, children, photos } from '../data'
import { Sunmark } from '../components/Sunmark'
import './home.css'

const slides = ['hero', 'window', 'kite']
function Cover() {
  const [slide, setSlide] = useState(0)
  const photo = getPhoto(slides[slide])!
  const change = (step: number) => setSlide((value) => (value + step + slides.length) % slides.length)
  return <section className="cover" aria-label="封面摄影作品">
    <img key={photo.id} className={'cover-image slide-' + slide} src={photo.src} alt={photo.alt} fetchPriority="high"/>
    <div className="cover-shade"/>
    <div className="cover-inner page-wrap"><div className="cover-titles">
      <div className="cover-kicker"><span/> 童年影像手记</div>
      <h1>童年有光</h1>
      <p className="cover-en" lang="en">Childhood in Light</p>
      <p className="cover-sub">把今天，寄给长大的你。</p>
    </div>
    <div className="cover-bottom"><Link to={'/albums/' + photo.albumId} className="cover-credit" aria-live="polite"><Camera size={16}/><span>{photo.title}</span><i/> <time>{photo.takenAt.replaceAll('-', '.')}</time></Link>
    <div className="cover-controls"><span className="slide-count"><b>{String(slide + 1).padStart(2, '0')}</b><i/>03</span><button aria-label="上一张封面" onClick={() => change(-1)}><ChevronLeft/></button><button aria-label="下一张封面" onClick={() => change(1)}><ChevronRight/></button></div></div>
    </div>
  </section>
}

function SectionHeading({ english, title, note, link, to }: { english: string; title: string; note?: string; link?: string; to?: string }) {
  return <div className="section-heading"><div><div className="home-overline"><span/>{english}</div><h2>{title}</h2></div>{note && <span className="section-note">{note}</span>}{link && to && <Link className="section-link" to={to}>{link}<ArrowRight size={16}/></Link>}</div>
}

function Perspectives() {
  return <section className="perspectives page-wrap">
    <SectionHeading english="TWO PERSPECTIVES" title="两种视角" note="同一段童年，两种看见的方式。"/>
    <div className="perspective-grid">
    {[{ label: '周老师的镜头', title: '老师看见的童年', en: 'Through My Lens', id: 'meadow', to: '/teacher', icon: <Camera/> },
      { label: '小小摄影师', title: '孩子看见的世界', en: 'Through Little Eyes', id: 'cosmos', to: '/young-photographers', icon: <Sprout/> }].map(item => {
        const photo = getPhoto(item.id)!
        return <Link to={item.to} key={item.id} className={'perspective-card perspective-' + item.id}>
          <div className="perspective-photo"><img src={photo.src} alt={photo.alt}/></div>
          <div className="perspective-copy"><div className="perspective-icon">{item.icon}</div><h3>{item.title}</h3><span className="perspective-en" lang="en">{item.en}</span><span className="perspective-link">{item.label}<ArrowRight size={15}/></span></div>
        </Link>
      })}
    </div>
  </section>
}

export function HomePage() {
  return <>
    <Cover/><Perspectives/>
    <section className="home-section page-wrap"><SectionHeading english="RECENT ALBUMS" title="最近的时光" link="查看时光相册" to="/albums"/>
      <div className="recent-grid">{recentAlbums().map(album => <Link to={'/albums/' + album.id} key={album.id} className="album-preview">
        <div><img loading="lazy" src={getPhoto(album.coverId)!.src} alt={getPhoto(album.coverId)!.alt}/></div>
        <p><time>{album.date.replaceAll('-', '.')}</time><span><ImageIcon size={13}/>{photosForAlbum(album.id).length} 张</span></p>
        <h3>{album.title}<ArrowUpRight size={18}/></h3>
      </Link>)}</div>
    </section>
    <section className="growth-section"><div className="page-wrap"><SectionHeading english="GROWING UP" title="成长的瞬间" link="翻开成长小册" to="/growth"/>
      <div className="moments-grid">{['friends', 'stream', 'window'].map(id => {
        const photo = photos.find(p => p.id === id && p.home)
        if (!photo) return null
        const child = children.find(c => c.id === photo.subjectIds[0])
        if (!child) return null
        return <Link className="moment" key={id} to={'/growth/' + child.id}><img loading="lazy" alt={photo.alt} src={photo.src}/><span><small>{child.name}的成长手记</small><strong>{photo.title}</strong></span></Link>
      })}</div>
    </div></section>
    <section className="future" id="future"><img src={getPhoto('clouds')!.src} alt="" loading="lazy"/><div className="future-paper"><Mail size={24} strokeWidth={1.2}/><p className="home-overline">A LETTER TO THE FUTURE</p><h2>写给未来</h2><p>以后再回来看看，这里还留着小时候的你。</p><Sunmark className="letter-sun"/></div></section>
  </>
}
