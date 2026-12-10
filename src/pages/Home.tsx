import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { getPhoto, photographerName } from '../data'
import { HomeChapters } from './HomeChapters'
import './home.css'

const spreads = [
  ['meadow', 'cosmos'],
  ['window', 'oranges'],
  ['kite', 'clouds'],
] as const

function Cover() {
  const [page, setPage] = useState(0)
  const [portraitId, companionId] = spreads[page]
  const portrait = getPhoto(portraitId)!
  const companion = getPhoto(companionId)!
  const turn = (direction: number) => setPage(current => (current + direction + spreads.length) % spreads.length)
  return <section className="frontispiece" aria-label="封面摄影作品">
    <div className="folio-shell">
      <div className="folio-imprint"><span>童年摄影手记</span><span>2024 — 2025</span></div>
      <div className="folio-title">
        <h1>童年有光</h1>
        <p className="folio-translation" lang="en">Childhood <em>in Light</em></p>
        <p className="folio-dedication">把今天，<br/>寄给长大的你。</p>
      </div>
      <div className="folio-pictures">
        <figure className="folio-print">
          <Link className="folio-frame" to={'/albums/' + portrait.albumId} aria-label={'翻开日期相册：' + portrait.title}>
            <img key={portrait.id} data-cover-photo src={portrait.src} width={portrait.width} height={portrait.height} alt={portrait.alt} fetchPriority="high"/>
          </Link>
          <figcaption><span>{portrait.title}</span><span>{photographerName(portrait)}<i/> <time dateTime={portrait.takenAt}>{portrait.takenAt.replaceAll('-', '.')}</time></span></figcaption>
        </figure>
        <aside className="folio-side">
          <figure className="folio-proof">
            <div className="proof-edge" aria-hidden="true"><span/><span/></div>
            <Link to={'/young-photographers?photographer=' + companion.photographerId} aria-label={'看' + photographerName(companion) + '拍的照片'}>
              <img key={companion.id} src={companion.src} width={companion.width} height={companion.height} alt={companion.alt}/>
            </Link>
            <figcaption><span>{companion.title}</span><ArrowUpRight aria-hidden="true" size={15}/></figcaption>
          </figure>
          <blockquote key={companion.id} className="folio-quote">“{companion.story}”<cite>小摄影师 · {photographerName(companion)}</cite></blockquote>
        </aside>
      </div>
      <div className="folio-colophon">
        <a className="folio-continue" href="#perspectives" onClick={event => {
          const section = document.getElementById('perspectives')
          if (section) { event.preventDefault(); section.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'}); section.focus({preventScroll:true}) }
        }}><ArrowDown size={15} aria-hidden="true"/> 翻阅影像</a>
        <div className="folio-pager">
          <span aria-live="polite" aria-atomic="true"><b>{String(page + 1).padStart(2, '0')}</b> / {String(spreads.length).padStart(2, '0')}</span>
          <button type="button" aria-label="上一张封面" onClick={() => turn(-1)}><ChevronLeft size={18}/></button>
          <button type="button" aria-label="下一张封面" onClick={() => turn(1)}><ChevronRight size={18}/></button>
        </div>
      </div>
    </div>
  </section>
}
export function HomePage() {
  return <><Cover/><HomeChapters/></>
}
