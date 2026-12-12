import {PagePrints} from '../components/PagePresentation'
import {pageSettings, siteAppearance} from '../data'
import { useDeferredValue, useMemo, type CSSProperties, type FormEvent } from 'react'
import { pageColors, readableInk, type PageSettings } from '../../supabase/functions/_shared/presentation'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { albums, archiveAlbumPath, archiveChildPath, children, getAlbum, getChild, getPhoto, photographerName, photos, photosForAlbum, publicArchiveEndpoint, publicPhotoPath, type Photo } from '../data'
import { findDocuments, searchDocuments, searchTerms } from '../data/find.ts'
import { isDate } from '../data/publication.ts'
import { PhotoDetail } from './PhotoDetail'
import './find.css'

const limit = 12
const publicationDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' })
const byPublication = (a: { publishedAt?: string }, b: { publishedAt?: string }) => Date.parse(b.publishedAt ?? '') - Date.parse(a.publishedAt ?? '')
const timestampLabel = (value: string) => publicationDate.format(new Date(value))

function lookupStyle(config?: PageSettings) {
  const { background, ink } = pageColors(config, siteAppearance)
  if (!background && !ink) return
  return {
    '--lookup-background': background,
    '--lookup-ink': readableInk(background ?? '#1a211d', ink ?? '#f4efe4'),
    '--lookup-color-scheme': background && readableInk(background, '#ffffff') !== '#ffffff' ? 'light' : 'dark',
  } as CSSProperties
}

function Highlight({ text, tokens }: { text: string; tokens: string[] }) {
  if (!tokens.length) return text
  const expression = tokens.map(token => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|')
  return <>{text.split(new RegExp(`(${expression})`, 'giu')).map((part, index) => index % 2 ? <mark key={index}>{part}</mark> : part)}</>
}

function Thumbnail({ photo, sizes = '(max-width: 560px) 76px, 108px' }: { photo?: Photo; sizes?: string }) {
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
  return photo ? <img data-photo-transition={photo.id} src={photo.thumbSrc ?? photo.src}
    srcSet={photo.thumbSrc && saveData ? undefined : photo.srcSet} sizes={'auto, ' + sizes}
    width={photo.width} height={photo.height} loading="lazy" decoding="async" alt=""/> : null
}

function ResultPages({ page, total, label, onChange }: { page: number; total: number; label: string; onChange: (value: number) => void }) {
  const last = Math.ceil(total / limit)
  if (last < 2) return null
  return <nav className="find-pages" aria-label={`${label}分页`}>
    <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label={`上一页${label}`}><ChevronLeft size={17}/></button>
    <span>{page} / {last}</span>
    <button type="button" disabled={page >= last} onClick={() => onChange(page + 1)} aria-label={`下一页${label}`}><ChevronRight size={17}/></button>
  </nav>
}

function useResultWindow() {
  const [params, setParams] = useSearchParams()
  const page = (key: string, total: number) => Math.max(1, Math.min(Math.ceil(total / limit), Math.trunc(Number(params.get(`${key}Page`))) || 1))
  function go(key: string, value: number) {
    const next = new URLSearchParams(location.search)
    if (value === 1) next.delete(`${key}Page`)
    else next.set(`${key}Page`, String(value))
    setParams(next, { replace: true, preventScrollReset: true })
  }
  return { page, go }
}

function SearchStart() {
  const recentDays = albums.flatMap(album => {
    const cover = getPhoto(album.coverId)
    return cover ? [{ album, cover }] : []
  }).slice(0, 3)
  return <div className="search-start">
    <nav aria-label="浏览公开档案">
      <Link to="/albums?view=calendar">按日历找照片 <ArrowUpRight size={16} aria-hidden/></Link>
      <Link to="/updates">最近更新 <ArrowUpRight size={16} aria-hidden/></Link>
    </nav>
    <div className="search-days">
      {recentDays.map(({ album, cover }) => <Link key={album.id} to={archiveAlbumPath(album.id)}>
        <Thumbnail photo={cover} sizes="(max-width: 670px) 77vw, 31vw"/>
        <time dateTime={album.date}>{album.date.replaceAll('-', '.')}</time>{album.title}
      </Link>)}
    </div>
  </div>
}

function roleMatches(photo: Photo, tokens: string[]) {
  const roles = []
  for (const id of new Set([...photo.subjectIds, photo.creatorId])) {
    const child = id && getChild(id)
    if (!child || !child.searchable || !tokens.some(token => child.name.normalize('NFKC').toLocaleLowerCase('zh-CN').includes(token))) continue
    if (id === photo.creatorId) roles.push('创作 ' + child.name)
    if (photo.subjectIds.includes(child.id)) roles.push('出镜 ' + child.name)
  }
  return roles
}

function SearchResults({ query, from, to, index }: { query: string; from: string; to: string; index: ReturnType<typeof searchDocuments> }) {
  const { page, go } = useResultWindow()
  const tokens = searchTerms(query)
  const results = {
    photos: findDocuments(index.photos, tokens, from, to),
    albums: findDocuments(index.albums, tokens, from, to),
    children: findDocuments(index.children, tokens, from, to),
  }
  const total = results.photos.length + results.albums.length + results.children.length
  if (!query.trim() && !from && !to) return <SearchStart/>
  if (!total) return <p role="status" className="find-message">没有找到相关内容。可以试试较短的关键词，或放宽拍摄日期。</p>
  const groups = [
    { key: 'photos', label: '摄影作品' }, { key: 'albums', label: '时光相册' }, { key: 'children', label: '成长小册' },
  ] as const
  return <>
    <p className="find-summary" role="status">找到 {total} 项</p>
    <div className="find-results">
      {groups.map(({ key, label }) => {
        const total = results[key].length
        const current = page(key, total)
        return total > 0 && <section className="find-group" key={key} aria-labelledby={'find-' + key}>
        <header><h2 id={'find-' + key}>{label}</h2><span>{results[key].length}</span></header>
        <ul>{results[key].slice((current - 1) * limit, current * limit).map(item => {
          const photo = key === 'photos' ? getPhoto(item.id) : undefined
          const album = key === 'albums' ? getAlbum(item.id) : undefined
          const child = key === 'children' ? getChild(item.id) : undefined
          const cover = getPhoto((album ?? child)?.coverId ?? '')
          const path = photo ? publicPhotoPath(photo.id) : album ? archiveAlbumPath(album.id) : archiveChildPath(item.id)
          const date = photo?.takenAt ?? album?.date
          const context = photo ? [photographerName(photo), ...roleMatches(photo, tokens), photo.activity || getAlbum(photo.albumId)?.title, photo.theme].filter(Boolean).join(' · ') : album ? `${photosForAlbum(album.id).length} 张照片` : '成长小册'
          return <li key={item.id}><Link to={path} className="find-result">
            <span className="find-thumb"><Thumbnail photo={photo ?? cover}/></span>
            <span><strong><Highlight text={item.title} tokens={tokens}/></strong><span className="find-meta">
              {date && <><time dateTime={date}><Highlight text={date} tokens={tokens}/></time> · </>}
              <Highlight text={context} tokens={tokens}/></span></span><ArrowUpRight size={16} aria-hidden="true"/>
          </Link></li>
        })}</ul>
        <ResultPages page={current} total={total} label={label} onChange={value => go(key, value)}/>
      </section>})}
    </div>
  </>
}

export function SearchPage() {
  const [params, setParams] = useSearchParams()
  const query = params.get('q')?.slice(0, 100) ?? ''
  const rawFrom = params.get('from')
  const rawTo = params.get('to')
  const from = isDate(rawFrom) ? rawFrom : ''
  const to = isDate(rawTo) ? rawTo : ''
  const deferred = useDeferredValue(query)
  const invalidRange = !!(from && to && from > to)
  const index = useMemo(() => searchDocuments({ photos, albums, children, authorName: photographerName }), [photos, albums, children])
  function update(key: string, value: string) {
    const next = new URLSearchParams(location.search)
    if (value) next.set(key, value)
    else next.delete(key)
    for (const page of ['photosPage', 'albumsPage', 'childrenPage']) next.delete(page)
    setParams(next, { replace: true, preventScrollReset: true })
  }
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault() }
  const style = lookupStyle()
  return <section className="lookup-room" data-custom-palette={!!style || undefined} style={style}><div className="page-wrap lookup-inner">
    <header><h1>搜索</h1><p>作品、活动、拍摄日期或公开昵称</p></header>
    <form className="find-form" role="search" onSubmit={submit}>
      <div className="find-field"><Search size={21} aria-hidden="true"/><input type="search" aria-label="搜索关键词" placeholder="输入关键词或日期" maxLength={100} value={query} onChange={event => update('q', event.target.value)}/>
        {(query || from || to) && <button type="button" aria-label="清除搜索" onClick={() => setParams({}, { replace: true, preventScrollReset: true })}><X size={20}/></button>}</div>
      <details className="find-date-control" open={!!(from || to) || undefined}>
        <summary>拍摄日期{(from || to) && <><span className="find-date-active" aria-hidden="true"/><span className="sr-only">（已筛选）</span></>}<ChevronDown size={16} aria-hidden="true"/></summary>
        <div className="find-dates"><label>起始日期<input type="date" aria-label="拍摄日期从" value={from} onChange={event => update('from', event.target.value)}/></label>
          <label>截止日期<input type="date" aria-label="拍摄日期至" value={to} onChange={event => update('to', event.target.value)}/></label></div>
      </details>
    </form>
    {invalidRange ? <p className="find-message" role="status">请将截止日期设为起始日期之后。</p> :
      <SearchResults query={deferred} from={from} to={to} index={index}/>}
  </div></section>
}

export function UpdatesPage() {
  const { page, go } = useResultWindow()
  const recentPhotos = useMemo(() => photos.filter(photo => photo.publishedAt && Number.isFinite(Date.parse(photo.publishedAt))).sort(byPublication), [photos])
  const recentAlbums = useMemo(() => albums.filter(album => album.publishedAt && Number.isFinite(Date.parse(album.publishedAt))).sort(byPublication), [albums])
  const config=pageSettings.updates
  const style = lookupStyle(config)
  const albumPage = page('albums', recentAlbums.length)
  const photoPage = page('photos', recentPhotos.length)
  return <section className="lookup-room" data-custom-palette={!!style || undefined} style={style}><div className="page-wrap lookup-inner">
    <header><h1>{config?.title || '最近更新'}</h1><p>{config?.intro || '按发布时间排列。补传的照片仍收录在原拍摄日。'}{!publicArchiveEndpoint && '此处为虚构的发布记录。'}</p></header><PagePrints page="updates"/>
    <div className="updates-layout">
      <section className="find-group" aria-labelledby="updates-albums"><header><h2 id="updates-albums">新发布的相册</h2><Link to="/albums?view=calendar">查看日历 <ArrowUpRight size={15}/></Link></header>
        {!recentAlbums.length && <p className="find-message">还没有发布相册。</p>}
        <ul className="update-albums">{recentAlbums.slice((albumPage - 1) * limit, albumPage * limit).map(album => <li key={album.id}>
          <Link to={archiveAlbumPath(album.id)}><span className="find-thumb"><Thumbnail photo={getPhoto(album.coverId)} sizes="(max-width: 600px) 86vw, (max-width: 1000px) 40vw, 26vw"/></span>
            <h3>{album.title}<ArrowUpRight size={17} aria-hidden="true"/></h3><p className="find-meta">拍摄 {album.date} · {photosForAlbum(album.id).length} 张</p><p className="find-meta">发布 <time dateTime={album.publishedAt}>{timestampLabel(album.publishedAt!)}</time></p></Link>
        </li>)}</ul><ResultPages page={albumPage} total={recentAlbums.length} label="新发布相册" onChange={value => go('albums', value)}/>
      </section>
      <section className="find-group" aria-labelledby="updates-photos"><header><h2 id="updates-photos">新发布的照片</h2></header>
        {!recentPhotos.length && <p className="find-message">还没有发布照片。</p>}
        <ul>{recentPhotos.slice((photoPage - 1) * limit, photoPage * limit).map(photo => <li key={photo.id}><Link to={publicPhotoPath(photo.id)} className="find-result">
          <span className="find-thumb"><Thumbnail photo={photo}/></span><span><strong>{photo.title}</strong><span className="find-meta">发布 <time dateTime={photo.publishedAt}>{timestampLabel(photo.publishedAt!)}</time></span>
            <span className="find-meta">拍摄 <time dateTime={photo.takenAt}>{photo.takenAt}</time>{photo.activity ? ' · ' + photo.activity : ''}</span></span><ArrowUpRight size={16} aria-hidden="true"/>
        </Link></li>)}</ul><ResultPages page={photoPage} total={recentPhotos.length} label="新发布照片" onChange={value => go('photos', value)}/>
      </section>
    </div>
  </div></section>
}

export function PublicPhotoPage() {
  const [params] = useSearchParams()
  const photo = getPhoto(params.get('id') ?? '')
  const style = lookupStyle()
  // Standalone links disclose only records returned by the current public catalog.
  if (!photo) return <section className="lookup-room" data-custom-palette={!!style || undefined} style={style}><div className="page-wrap lookup-inner"><h1>这张照片不可访问</h1><p className="find-message"><Link to="/search">返回公开档案搜索</Link></p></div></section>
  return <PhotoDetail key={photo.id} photo={photo} style={style}/>
}
