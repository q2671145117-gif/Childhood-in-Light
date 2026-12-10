import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Camera } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { PhotoGallery } from '../components/PhotoGallery'
import { albums, children, getAlbum, getChild, getPhoto, photosByChild, photosForAlbum, photosForChild } from '../data'
import type { Album, Photo } from '../data'
import './archive.css'

type Source = 'all' | Photo['photographerType']

const sources: { value: Source; label: string }[] = [
  { value: 'all', label: '全部照片' },
  { value: 'teacher', label: '老师拍摄' },
  { value: 'child', label: '孩子拍摄' },
]

function useSource() {
  const [params, setParams] = useSearchParams()
  const value = params.get('source')
  const source: Source = value === 'teacher' || value === 'child' ? value : 'all'
  function setSource(next: Source) {
    setParams(current => {
      const updated = new URLSearchParams(current)
      if (next === 'all') updated.delete('source')
      else updated.set('source', next)
      return updated
    })
  }
  return { source, setSource }
}

function sourceSearch(source: Source) {
  return source === 'all' ? '' : '?source=' + source
}

function sourcePhotos(albumId: string, source: Source) {
  return photosForAlbum(albumId, source === 'all' ? undefined : source)
}

function SourceSwitch({ source, setSource }: ReturnType<typeof useSource>) {
  return <div className="arc-tabs" role="group" aria-label="拍摄来源">
    {sources.map(item => <button type="button" key={item.value} onClick={() => setSource(item.value)} aria-pressed={source === item.value}>
      {item.label}
    </button>)}
  </div>
}

const formatDay = (date: string) => {
  const [year, month, day] = date.split('-')
  return year + '年' + Number(month) + '月' + Number(day) + '日'
}
const weekDay = new Intl.DateTimeFormat('zh-CN', { weekday: 'long', timeZone: 'UTC' })

function ArchiveHeader({ title, english, text }: { title: string; english: string; text: string }) {
  return <header className="arc-heading">
    <p className="arc-english" lang="en">{english}</p>
    <h1>{title}</h1>
    <p className="arc-intro">{text}</p>
  </header>
}

function ArchiveBack({ to, children: label }: { to: string; children: string }) {
  return <Link className="arc-back" to={to}><ArrowLeft size={16} aria-hidden="true"/>{label}</Link>
}

function MissingPage({ album }: { album: boolean }) {
  return <div className="arc-page page-wrap">
    <ArchiveHeader title={album ? '找不到这本相册' : '找不到这本成长小册'} english="Page missing" text="这一页可能已经搬走了，可以回到目录再翻一翻。"/>
    <ArchiveBack to={album ? '/albums' : '/growth'}>{album ? '回到时光相册' : '回到成长小册'}</ArchiveBack>
  </div>
}

type AlbumRow = { album: Album; cover: Photo; count: number }

export function AlbumsPage() {
  const controls = useSource()
  const years = new Map<string, Map<string, AlbumRow[]>>()
  for (const album of albums) {
    const selected = sourcePhotos(album.id, controls.source)
    if (!selected.length) continue
    const cover = selected.find(photo => photo.id === album.coverId) ?? selected[0]
    const [year, month] = album.date.split('-')
    if (!years.has(year)) years.set(year, new Map())
    const months = years.get(year)!
    if (!months.has(month)) months.set(month, [])
    months.get(month)!.push({ album, cover, count: selected.length })
  }
  return <div className="arc-page page-wrap">
    <ArchiveHeader title="时光相册" english="The photo archive" text="沿着拍下照片的日子，翻回那一天。"/>
    <SourceSwitch {...controls}/>
    {years.size ? <div className="arc-index-layout">
      <nav className="arc-index" aria-label="按年月跳转">
        <span className="arc-index-label">按年月翻阅 <ArrowDown size={13} aria-hidden="true"/></span>
        <select className="arc-mobile-jump" aria-label="按年月跳转" value="" onChange={event => {
          if (event.target.value) window.location.hash = event.target.value
        }}>
          <option value="" disabled>选择年月</option>
          {[...years].map(([year, months]) => <optgroup key={year} label={year + ' 年'}>
            <option value={'year-' + year}>{year} 年</option>
            {[...months.keys()].map(month => <option key={month} value={'month-' + year + '-' + month}>{year} 年 {Number(month)} 月</option>)}
          </optgroup>)}
        </select>
        {[...years].map(([year, months]) => <div className="arc-index-year" key={year}>
          <a href={'#year-' + year}>{year} 年</a>
          <div>{[...months.keys()].map(month => <a key={month} href={'#month-' + year + '-' + month}>{Number(month)} 月</a>)}</div>
        </div>)}
      </nav>
      <div className="arc-timeline">
        {[...years].map(([year, months]) => <section className="arc-year" key={year} id={'year-' + year}>
          <h2>{year}<small>年</small></h2>
          {[...months].map(([month, rows]) => <section key={month} className="arc-month" id={'month-' + year + '-' + month}>
            <h3><span/>{Number(month)} 月</h3>
            {rows.map(({album, cover, count}) => <Link key={album.id} to={'/albums/' + album.id + sourceSearch(controls.source)} className="arc-album-link">
              <img className="arc-album-cover" src={cover.src} alt={cover.alt} width={cover.width} height={cover.height} loading="lazy"/>
              <div className="arc-album-summary">
                <time dateTime={album.date}>{album.date.replaceAll('-', '.')} <span>／</span> {weekDay.format(new Date(album.date + 'T12:00:00Z'))}</time>
                <h4>{album.title}</h4>
                <span className="arc-count"><Camera size={14} aria-hidden="true"/>{count} 张照片</span>
              </div>
              <ArrowUpRight size={22} className="arc-row-arrow" aria-hidden="true"/>
            </Link>)}
          </section>)}
        </section>)}
      </div>
    </div> : <p className="arc-empty">还没有这个拍摄来源的日期相册。<button onClick={() => controls.setSource('all')}>查看全部</button></p>}
  </div>
}

export function AlbumPage() {
  const album = getAlbum(useParams().id ?? '')
  const controls = useSource()
  if (!album) return <MissingPage album/>
  const selected = sourcePhotos(album.id, controls.source)
  return <div className="arc-page page-wrap">
    <ArchiveBack to={'/albums' + sourceSearch(controls.source)}>时光相册</ArchiveBack>
    <header className="arc-heading arc-detail-heading">
      <time className="arc-english" dateTime={album.date}>{formatDay(album.date)} · {weekDay.format(new Date(album.date + 'T12:00:00Z'))}</time>
      <h1>{album.title}</h1>
      <p className="arc-intro">{album.story}</p>
    </header>
    <div className="arc-gallery-bar"><SourceSwitch {...controls}/><p aria-live="polite">{selected.length} 张照片</p></div>
    {selected.length ? <PhotoGallery photos={selected}/> : <p className="arc-empty">这一天还没有收录{controls.source === 'teacher' ? '老师' : '孩子'}拍摄的照片。<button onClick={() => controls.setSource('all')}>查看当天全部照片</button></p>}
  </div>
}

export function GrowthPage() {
  return <div className="arc-page page-wrap">
    <ArchiveHeader title="成长小册" english="Growing journals" text="一人一本，把日子里小小的勇气、愿望和友谊收好。"/>
    <div className="arc-book-grid">
      {children.map(child => {
        const cover = getPhoto(child.coverId)
        return <Link to={'/growth/' + child.id} key={child.id} className="arc-book">
          {cover && <div className="arc-book-image"><img src={cover.src} alt={cover.alt} width={cover.width} height={cover.height} loading="lazy"/></div>}
          <div className="arc-book-name"><h2>{child.name}</h2><ArrowUpRight size={22} aria-hidden="true"/></div>
          <p>“{child.wish}”</p>
        </Link>
      })}
    </div>
  </div>
}

export function ChildPage() {
  const child = getChild(useParams().id ?? '')
  if (!child) return <MissingPage album={false}/>
  const cover = getPhoto(child.coverId)
  const ownWorks = photosByChild(child.id)
  const related = photosForChild(child.id)
  return <div className="arc-page page-wrap">
    <ArchiveBack to="/growth">成长小册</ArchiveBack>
    <header className="arc-child-lead">
      {cover && <img className="arc-child-cover" src={cover.src} alt={cover.alt} width={cover.width} height={cover.height}/>}
      <div>
        <span className="arc-english" lang="en">A growing journal</span>
        <h1>{child.name}的成长小册</h1>
        <dl className="arc-wishes">
          <dt>今天的小愿望</dt><dd>{child.wish}</dd>
          <dt>写给未来的一句话</dt><dd>{child.letter}</dd>
        </dl>
        {ownWorks.length > 0 && <Link className="arc-works" to={'/young-photographers?photographer=' + encodeURIComponent(child.id)}>
          <Camera size={17} aria-hidden="true"/> 看{child.name}拍的照片 <ArrowRight size={16} aria-hidden="true"/>
        </Link>}
      </div>
    </header>
    <section className="arc-notes">
      <h2><BookOpen size={22} strokeWidth={1.4} aria-hidden="true"/>成长手记</h2>
      <ol>{[...child.entries].sort((a, b) => a.date.localeCompare(b.date)).map(entry => <li key={entry.date + entry.text}>
        <time dateTime={entry.date}>{entry.date.replaceAll('-', '.')}</time><p>{entry.text}</p>
      </li>)}</ol>
    </section>
    <section className="arc-child-pictures">
      <h2>照片里的{child.name}</h2>
      <PhotoGallery photos={related}/>
    </section>
  </div>
}
