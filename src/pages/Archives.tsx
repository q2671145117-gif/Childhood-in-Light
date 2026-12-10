import { ArrowDown, ArrowLeft, ArrowUpRight } from 'lucide-react'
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

function ArchiveBack({ to, children: label }: { to: string; children: string }) {
  return <Link className="arc-back" to={to}><ArrowLeft size={16} aria-hidden="true"/>{label}</Link>
}

function MissingPage({ album }: { album: boolean }) {
  return <div className="arc-page page-wrap">
    <h1>{album ? '找不到这本相册' : '找不到这本成长小册'}</h1>
    <p className="arc-intro">这一页可能已经搬走了，可以回到目录再翻一翻。</p>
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
  const yearRange = [...years.keys()].reverse()
  return <div className="arc-page arc-catalogue page-wrap">
    <header className="arc-catalogue-head">
      <div className="arc-range" aria-label="拍摄年份">
        <span>{yearRange[0]}</span>{yearRange.length > 1 && <><i aria-hidden="true">—</i><span>{yearRange.at(-1)}</span></>}
      </div>
      <h1>时光相册</h1>
      <p>沿着拍下照片的日子，<br/>翻回那一天。</p>
    </header>
    <div className="arc-gallery-bar">
      <SourceSwitch {...controls}/>
      <span>按拍摄日归档</span>
    </div>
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
            <h3>{Number(month)} 月</h3>
            {rows.map(({album, cover, count}) => <Link key={album.id} to={'/albums/' + album.id + sourceSearch(controls.source)} className="arc-album-link">
              <div className="arc-day">
                <time dateTime={album.date} aria-label={formatDay(album.date)}>{album.date.slice(-2)}</time>
                <span>{weekDay.format(new Date(album.date + 'T12:00:00Z'))}</span>
              </div>
              <div className="arc-index-photo">
                <img data-photo-transition={cover.id} src={cover.src} alt={cover.alt} width={cover.width} height={cover.height} loading="lazy"/>
              </div>
              <div className="arc-album-summary">
                <h4>{album.title}</h4>
                <p>{album.story}</p>
                <span>{count} 张照片 <ArrowUpRight size={17} aria-hidden="true"/></span>
              </div>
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
  const cover = selected.find(photo => photo.id === album.coverId) ?? selected[0]
  const gallery = cover && selected.length > 1
    ? [...selected.filter(photo => photo.id !== cover.id), cover]
    : selected
  return <div className="arc-page arc-issue page-wrap">
    <ArchiveBack to={'/albums' + sourceSearch(controls.source)}>时光相册</ArchiveBack>
    <header className="arc-issue-head">
      <time className="arc-datestamp" dateTime={album.date} aria-label={formatDay(album.date)}>
        <span>{album.date.slice(0,4)}</span>
        <strong>{album.date.slice(5).replace('-', '.')}</strong>
        <span>{weekDay.format(new Date(album.date + 'T12:00:00Z'))}</span>
      </time>
      <div className="arc-issue-copy">
        <h1>{album.title}</h1>
        <p>{album.story}</p>
      </div>
      {cover && selected.length > 1 && <figure className="arc-issue-cover">
        <img data-photo-transition={cover.id} src={cover.src} alt={cover.alt} width={cover.width} height={cover.height}/>
        <figcaption>封面 · {cover.title}</figcaption>
      </figure>}
    </header>
    <div className="arc-gallery-bar"><SourceSwitch {...controls}/><span aria-live="polite">{selected.length} 张照片</span></div>
    {selected.length ? <PhotoGallery photos={gallery}/> : <p className="arc-empty">这一天还没有收录{controls.source === 'teacher' ? '老师' : '孩子'}拍摄的照片。<button onClick={() => controls.setSource('all')}>查看当天全部照片</button></p>}
  </div>
}

export function GrowthPage() {
  return <div className="journal-library">
    <div className="page-wrap">
      <header className="journal-library-head">
        <h1>成长小册</h1>
        <p>一人一本，把日子里小小的勇气、愿望和友谊收好。</p>
      </header>
      <div className="journal-shelf">
        {children.map(child => {
          const cover = getPhoto(child.coverId)
          return <article key={child.id} className="journal-edition">
            <Link to={'/growth/' + child.id} className="journal-cover" aria-label={'翻开' + child.name + '的成长小册'}>
              <h2>{child.name}</h2>
              {cover && <img data-photo-transition={cover.id} src={cover.src} alt={cover.alt} width={cover.width} height={cover.height}/>}
              <span className="journal-cover-foot">成长手记 <ArrowUpRight size={18} aria-hidden="true"/></span>
            </Link>
            <p className="journal-caption">“{child.wish}”</p>
          </article>
        })}
      </div>
    </div>
  </div>
}

export function ChildPage() {
  const child = getChild(useParams().id ?? '')
  if (!child) return <MissingPage album={false}/>
  const cover = getPhoto(child.coverId)
  const ownWorks = photosByChild(child.id)
  const related = photosForChild(child.id)
  const frontispiece = ownWorks[0]
  return <div className={children.indexOf(child) % 2 ? 'arc-page journal-entry journal-clay page-wrap' : 'arc-page journal-entry page-wrap'}>
    <ArchiveBack to="/growth">成长小册</ArchiveBack>
    <header className="journal-spread">
      <div className="journal-verso">
        {cover && <figure>
          <img data-photo-transition={cover.id} src={cover.src} alt={cover.alt} width={cover.width} height={cover.height}/>
          <figcaption>{cover.title}<time dateTime={cover.takenAt}>{cover.takenAt.replaceAll('-', '.')}</time></figcaption>
        </figure>}
      </div>
      <div className="journal-recto">
        <h1><strong>{child.name}</strong><span>的成长小册</span></h1>
        <dl className="journal-wishes">
          <dt>今天的小愿望</dt><dd>{child.wish}</dd>
          <dt>写给未来的一句话</dt><dd>{child.letter}</dd>
        </dl>
      </div>
    </header>
    <section className="journal-notes">
      <div>
        <h2>成长手记</h2>
        <ol>{[...child.entries].sort((a, b) => a.date.localeCompare(b.date)).map(entry => <li key={entry.date + entry.text}>
          <time dateTime={entry.date}>{entry.date.replaceAll('-', '.')}</time><p>{entry.text}</p>
        </li>)}</ol>
      </div>
      {frontispiece && <Link className="journal-authored" to={'/young-photographers?photographer=' + encodeURIComponent(child.id)}>
        <img data-photo-transition={frontispiece.id} src={frontispiece.src} alt={frontispiece.alt} width={frontispiece.width} height={frontispiece.height} loading="lazy"/>
        <span>看{child.name}拍的照片 <ArrowUpRight size={18} aria-hidden="true"/></span>
      </Link>}
    </section>
    <section className="journal-pictures">
      <h2>照片里的{child.name}</h2>
      <PhotoGallery photos={related}/>
    </section>
  </div>
}
