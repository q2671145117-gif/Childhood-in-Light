import { useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { openPhotoViewer, PhotoViewer } from '../components/PhotoGallery'
import { albums, children, getAlbum, getChild, getPhoto, photographerName, photos, photosByChild, photosForAlbum, photosForChild } from '../data'
import type { Album, Child, Photo } from '../data'
import './archive.css'
import { InteriorScene } from '../components/InteriorScene'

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

function albumPath(album: Album, source: Source = 'all') {
  return '/albums/' + album.id + (source === 'all' ? '' : '?source=' + source)
}

function SourceSwitch({ source, setSource }: ReturnType<typeof useSource>) {
  return <div className="arc-sources" role="group" aria-label="拍摄来源">
    {sources.map(item => <button type="button" key={item.value} onClick={() => setSource(item.value)} aria-pressed={source === item.value}>{item.label}</button>)}
  </div>
}

function dateText(date: string) {
  const [year, month, day] = date.split('-')
  return `${year}年${Number(month)}月${Number(day)}日`
}
const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long', timeZone: 'UTC' })

function Photograph({ photo, eager = false, sizes = '(max-width: 740px) 89vw, (max-width: 1600px) 54vw, 800px' }: {
  photo: Photo; eager?: boolean; sizes?: string
}) {
  const printSize = { '--print-width': `${photo.width}px`, '--print-ratio': photo.width / photo.height } as CSSProperties
  return <img className="arc-print" style={printSize} src={photo.src} srcSet={photo.srcSet} sizes={photo.srcSet ? sizes : undefined}
    alt={photo.alt} width={photo.width} height={photo.height} data-photo-transition={photo.id}
    decoding="async" loading={eager ? 'eager' : 'lazy'}/>
}

function PhotoButton({ photo, open, eager = false }: { photo: Photo; open: (id: string) => void; eager?: boolean }) {
  return <button type="button" className="arc-open-photo" aria-label={'放大查看《' + photo.title + '》'}
    onClick={event => openPhotoViewer(event.currentTarget, () => open(photo.id))}>
    <Photograph photo={photo} eager={eager}/>
  </button>
}

function ArchiveBack({ to, children: label }: { to: string; children: string }) {
  return <Link className="arc-back" to={to}><ArrowLeft size={15} aria-hidden="true"/>{label}</Link>
}

function MissingPage({ album }: { album: boolean }) {
  return <div className="arc-surface"><section className="arc-shell arc-missing">
    <h1>{album ? '找不到这本相册' : '找不到这本成长小册'}</h1>
    <p>这一页可能已经搬走了，可以回到目录再翻一翻。</p>
    <ArchiveBack to={album ? '/albums' : '/growth'}>{album ? '回到时光相册' : '回到成长小册'}</ArchiveBack>
  </section></div>
}

type AlbumRow = { album: Album; cover?: Photo; count: number }
type YearIndex = Map<string, Map<string, AlbumRow[]>>

function YearNavigation({ years }: { years: YearIndex }) {
  return <nav className="arc-jumps" aria-label="按年月跳转">
    <label className="arc-compact-jump">跳至年月
      <select aria-label="按年月跳转" value="" onChange={event => { if (event.target.value) window.location.hash = event.target.value }}>
        <option value="" disabled>选择年月</option>
        {[...years].map(([year, months]) => <optgroup key={year} label={year + ' 年'}>
          <option value={'year-' + year}>{year} 年</option>
          {[...months.keys()].map(month => <option key={month} value={'month-' + year + '-' + month}>{year} 年 {Number(month)} 月</option>)}
        </optgroup>)}
      </select>
    </label>
    {[...years].map(([year, months]) => <div key={year} className="arc-jump-set">
      <a href={'#year-' + year}>{year}</a>
      {[...months.keys()].map(month => <a key={month} href={'#month-' + year + '-' + month}>{Number(month)}月</a>)}
    </div>)}
  </nav>
}

export function AlbumsPage() {
  const controls = useSource()
  const [activeId, setActiveId] = useState('')
  const years: YearIndex = new Map()
  const dates: AlbumRow[] = []
  for (const album of albums) {
    const selected = photosForAlbum(album.id, controls.source === 'all' ? undefined : controls.source)
    if (!selected.length && controls.source !== 'all') continue
    const cover = selected.find(photo => photo.id === album.coverId) ?? selected[0]
    const row = { album, cover, count: selected.length }
    dates.push(row)
    const [year, month] = album.date.split('-')
    if (!years.has(year)) years.set(year, new Map())
    const months = years.get(year)!
    if (!months.has(month)) months.set(month, [])
    months.get(month)!.push(row)
  }
  const current = dates.find(row => row.album.id === activeId) ?? dates[0]
  return <InteriorScene className="arc-surface" room="dates" lead={current?.cover}>
    <div className="arc-shell arc-catalogue">
    <header className="arc-heading">
      <h1>时光相册</h1>
      <p>沿着拍下照片的日子，翻回那一天。</p>
    </header>
    <div className="arc-toolbar"><SourceSwitch {...controls}/><span aria-live="polite">{dates.length} 个拍摄日</span></div>
    {current ? <div className="arc-reading-room">
      <div className="arc-directory">
        <YearNavigation years={years}/>
        {[...years].map(([year, months]) => <section className="arc-year" key={year} id={'year-' + year} aria-label={year + '年'}>
          <h2>{year}<span>年</span></h2>
          {[...months].map(([month, rows]) => <section className="arc-month" key={month} id={'month-' + year + '-' + month} aria-label={Number(month) + '月'}>
            {rows.map(({album, cover, count}) => <Link key={album.id} className="arc-album-link" to={albumPath(album, controls.source)}
              data-active={album.id === current.album.id} onFocus={() => setActiveId(album.id)}
              onPointerEnter={event => { if (event.pointerType === 'mouse') setActiveId(album.id) }}>
              <time dateTime={album.date} aria-label={dateText(album.date)}>{month}<span>/</span>{album.date.slice(-2)}</time>
              <div className="arc-row-label"><h3>{album.title}</h3><span>{count} 张照片</span></div>
              {cover && <span className="arc-thumbnail"><Photograph photo={cover} sizes="(max-width: 740px) 48vw, 80px"/></span>}
              <ArrowUpRight className="arc-row-arrow" size={16} aria-hidden="true"/>
            </Link>)}
          </section>)}
        </section>)}
      </div>
      <aside className="arc-projection" aria-label="日期相册预览">
        <Link key={current.album.id + controls.source} to={albumPath(current.album, controls.source)} className="arc-projection-link">
          <figure>{current.cover && <Photograph photo={current.cover} eager/>}
            <figcaption className="arc-projection-caption"><time dateTime={current.album.date}>{dateText(current.album.date)}</time><span>{current.cover?.title ?? current.album.title}</span></figcaption>
          </figure>
          <p>{current.album.story}</p>
        </Link>
      </aside>
    </div> : <p className="arc-empty">{controls.source === 'all' ? '相册里还没有拍摄日。' : <>这个来源还没有日期相册。<button onClick={() => controls.setSource('all')}>查看全部</button></>}</p>}
  </div></InteriorScene>
}

export function AlbumPage() {
  const album = getAlbum(useParams().id ?? '')
  const controls = useSource()
  const [openId, setOpenId] = useState<string | null>(null)
  if (!album) return <MissingPage album/>
  const selected = photosForAlbum(album.id, controls.source === 'all' ? undefined : controls.source)
  const cover = selected.find(photo => photo.id === album.coverId) ?? selected[0]
  const rest = selected.filter(photo => photo !== cover)
  const albumIndex = '/albums' + (controls.source === 'all' ? '' : '?source=' + controls.source)
  return <InteriorScene className="arc-surface" room="day" lead={cover} echo={rest.at(-1)} contentKey={album.id + controls.source}>
    <article className="arc-shell arc-day-page">
    <ArchiveBack to={albumIndex}>时光相册</ArchiveBack>
    <header className="arc-day-head">
      <div className="arc-day-heading">
        <time className="arc-dateline" dateTime={album.date}>{dateText(album.date)} <span>{weekday.format(new Date(album.date + 'T12:00:00Z'))}</span></time>
        <h1>{album.title}</h1>
      </div>
      <div className="arc-day-intro"><p>{album.story}</p>
        <div className="arc-day-sources"><SourceSwitch {...controls}/><span aria-live="polite">{selected.length} 张照片</span></div>
      </div>
      {cover && <figure className="arc-day-cover"><PhotoButton photo={cover} open={setOpenId} eager/>
        <figcaption><span>{cover.title}</span><span>摄影 / {photographerName(cover)}</span></figcaption>
      </figure>}
    </header>
    {rest.length > 0 && <ul className="arc-day-works">{rest.map(photo => <li key={photo.id}>
      <PhotoButton photo={photo} open={setOpenId}/><div className="arc-work-credit"><span>{photo.title}</span><span>摄影 / {photographerName(photo)}</span></div>
    </li>)}</ul>}
    {!cover && <p className="arc-empty">{controls.source === 'all' ? '当天的照片仍待收录。' : <>当天还没有这个来源的照片。<button onClick={() => controls.setSource('all')}>查看当天全部照片</button></>}</p>}
    {openId && cover && selected.some(photo => photo.id === openId) && <PhotoViewer photos={[cover, ...rest]} initialId={openId} onClose={() => setOpenId(null)}/>}
  </article></InteriorScene>
}

function portraitOf(child: Child, related: Photo[]) {
  return getPhoto(child.coverId) ?? related.at(-1)
}

export function GrowthPage() {
  const people = children.map(child => ({ child, portrait: portraitOf(child, photosForChild(child.id)) }))
  return <InteriorScene className="arc-surface" room="library" lead={people[0]?.portrait} echo={people.at(-1)?.portrait}>
    <div className="arc-shell growth-index">
    <header className="growth-heading"><h1>成长小册</h1><p>一人一本，记下那些慢慢长大的日子。</p></header>
    {people.map(({ child, portrait }, i) => {
      return <article className="growth-person" key={child.id}>
        <Link className="growth-person-link" to={'/growth/' + child.id} aria-label={child.name + '的成长小册'}>
          {portrait && <Photograph photo={portrait} eager={i < 2}/>}
          <div className="growth-person-caption"><h2>{child.name}</h2><ArrowUpRight size={21} aria-hidden="true"/></div>
        </Link>
        {child.wish && <p>{child.wish}</p>}
      </article>
    })}
    {!children.length && <p className="arc-empty">第一本成长小册正在等待它的主人。</p>}
  </div></InteriorScene>
}

type Moment = { notes: string[]; pictures: Photo[] }
function momentsFor(child: Child, related: Photo[]) {
  const days = new Map<string, Moment>()
  function day(date: string) {
    if (!days.has(date)) days.set(date, { notes: [], pictures: [] })
    return days.get(date)!
  }
  child.entries.forEach(entry => day(entry.date).notes.push(entry.text))
  related.forEach(photo => day(photo.takenAt).pictures.push(photo))
  return [...days].sort(([a], [b]) => a.localeCompare(b))
}

export function ChildPage() {
  const child = getChild(useParams().id ?? '')
  const [openId, setOpenId] = useState<string | null>(null)
  if (!child) return <MissingPage album={false}/>
  const related = photosForChild(child.id)
  const portrait = portraitOf(child, related)
  const ownWorks = photosByChild(child.id)
  const firstLook = ownWorks.length > 1 ? ownWorks[0] : undefined
  const ownWork = firstLook ? ownWorks[1] : ownWorks[0]
  const handmade = photos.filter(photo => photo.creatorId === child.id && !related.includes(photo) && photo.photographerId !== child.id)
  const moments = momentsFor(child, related)
  return <InteriorScene className="arc-surface" room="journal" lead={portrait} echo={ownWork} contentKey={child.id}>
    <article className="arc-shell growth-record">
    <ArchiveBack to="/growth">成长小册</ArchiveBack>
    <header className="growth-intro">
      {portrait && <figure><Photograph photo={portrait} eager/><figcaption>{portrait.title}</figcaption></figure>}
      <div className="growth-voice"><h1>{child.name}<span>的成长小册</span></h1>
        {child.wish && <><p className="growth-label">今天的小愿望</p><p className="growth-wish">{child.wish}</p></>}
        {firstLook && <figure className="growth-first-look"><Photograph photo={firstLook} sizes="(max-width: 740px) 44vw, 220px" eager/>
          <figcaption>{child.name}的镜头 · {firstLook.title}</figcaption>
        </figure>}
      </div>
    </header>
    <section className="growth-moments" aria-labelledby="growth-moments-title"><h2 id="growth-moments-title">成长手记</h2>
      {moments.length ? moments.map(([date, moment]) => {
        const album = albums.find(item => item.date === date)
        const stamp = <time dateTime={date}>{dateText(date)}</time>
        return <section className="growth-moment" key={date} aria-label={dateText(date)}>
          <div className="growth-moment-copy">{album ? <Link to={albumPath(album)} aria-label={'翻开' + dateText(date) + '的相册'}>{stamp} <ArrowUpRight size={13} aria-hidden="true"/></Link> : stamp}
            {moment.notes.map((note, index) => <p key={index}>{note}</p>)}
          </div>
          {moment.pictures.length > 0 && <div className="growth-moment-pictures">{moment.pictures.map(photo => <figure key={photo.id}>
            <PhotoButton photo={photo} open={setOpenId}/><figcaption>{photo.title}</figcaption>
          </figure>)}</div>}
        </section>
      }) : <p className="arc-empty">还没有记下第一个日子。</p>}
    </section>
    <section className="growth-letter">
      <div className="growth-letter-copy"><h2>写给未来的一句话</h2><p>{child.letter || '这封信，留给以后慢慢写。'}</p></div>
      <div className="growth-own"><Link to={'/young-photographers?photographer=' + encodeURIComponent(child.id)}>
        {ownWork && <Photograph photo={ownWork}/>}<span>看{child.name}拍的照片 <ArrowUpRight size={16} aria-hidden="true"/></span>
      </Link>
        {handmade.map(photo => <Link key={photo.id} className="growth-handmade" to={'/albums/' + photo.albumId}>
          {child.name}的作品《{photo.title}》<small>摄影 / {photographerName(photo)}</small>
        </Link>)}
      </div>
    </section>
    {openId && related.some(photo => photo.id === openId) && <PhotoViewer photos={related} initialId={openId} onClose={() => setOpenId(null)}/>}
  </article></InteriorScene>
}
