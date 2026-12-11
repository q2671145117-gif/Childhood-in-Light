import { PagePrints } from '../components/PagePresentation'
import { pageColors, readableInk } from '../../supabase/functions/_shared/presentation'
import { pageSettings,siteAppearance } from '../data'
import { useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { openPhotoViewer, PhotoViewer, useRestorePhotoViewer } from '../components/PhotoGallery'
import { Atmosphere } from '../components/Atmosphere'
import { archiveMoods } from '../motion/journey'
import { allowsMotion, decodePrint } from '../components/photoMotion'
import {
  albums,
  archiveAlbumPath,
  archiveChildPath,
  children,
  getAlbum,
  getChild,
  getPhoto,
  photographerName,
  photos,
  photosByChild,
  photosForAlbum,
  photosForChild,
  type Album,
  type Child,
  type Photo,
} from '../data'
import { useScrollScene } from '../motion/useScrollScene'
import {
  AlbumCalendar,
  ArchivePages,
  ModeSwitch,
  archivePageNumber,
  dayLabel,
  monthsOfYear,
  useArchiveLinkState,
  useArchiveQuery,
  type DateRow,
  type ArchiveLinkState,
} from './ArchiveBrowse'
import './archive.css'

type Source = 'all' | Photo['photographerType']
const sources: { id: Source; label: string }[] = [
  { id: 'all', label: '全部照片' },
  { id: 'teacher', label: '老师拍摄' },
  { id: 'child', label: '孩子拍摄' },
]
const dateMood = archiveMoods.album
const journalMood = archiveMoods.growth
const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long', timeZone: 'UTC' })
const longDate = dayLabel

function sourceFilter(params: URLSearchParams, change: ReturnType<typeof useArchiveQuery>['change']) {
  const value = params.get('source')
  const source: Source = value === 'teacher' || value === 'child' ? value : 'all'
  return {
    source,
    choose(next: Source) {
      if (next === source) return
      change({ source: next === 'all' ? '' : next, page: '' })
    },
  }
}
function Sources({ source, choose }: ReturnType<typeof sourceFilter>) {
  return (
    <div className="memory-sources" role="group" aria-label="拍摄来源">
      {sources.map((item) => (
        <button type="button" key={item.id} aria-pressed={item.id === source} onClick={() => choose(item.id)}>
          {item.label}
        </button>
      ))}
    </div>
  )
}
function Back({ to, fromIndex, children: label }: { to: string; fromIndex?: string; children: ReactNode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as ArchiveLinkState | null
  const from = state?.archiveFrom
  const fromPath = typeof from === 'string' ? from.split(/[?#]/)[0].replace(/\/$/, '') : null
  const lastIndex = Boolean(fromPath && fromPath === fromIndex)
  return (
    <Link className="memory-back" to={lastIndex ? from! : to} onClick={event => {
      const browserIndex = window.history.state?.idx
      const distance = typeof browserIndex === 'number' && typeof state?.archiveIndex === 'number' ? browserIndex - state.archiveIndex : 0
      if (!lastIndex || distance <= 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button) return
      event.preventDefault()
      navigate(-distance)
    }}>
      <ArrowLeft size={16} aria-hidden="true" />
      {label}
    </Link>
  )
}
function Missing({ album }: { album: boolean }) {
  return (
    <section className="memory-missing archive-frame">
      <h1>{album ? '找不到这本相册' : '找不到这本成长小册'}</h1>
      <Back to={album ? '/albums' : '/growth'}>{album ? '回到时光相册' : '回到成长小册'}</Back>
    </section>
  )
}
function Print({ photo, eager, soft = false, identified = true, compact = false }: {
  photo: Photo; eager?: boolean; soft?: boolean; identified?: boolean; compact?: boolean
}) {
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
  const thumbnail = compact ? photo.thumbSrc : undefined
  return (
    <span className="memory-print" style={imageRatio(photo)}>
      <img
        src={thumbnail ?? photo.src}
        srcSet={thumbnail && saveData ? undefined : photo.srcSet}
        sizes={compact ? '(max-width: 520px) 45vw, (max-width: 900px) 29vw, 22vw' : '(max-width: 700px) 92vw, 54vw'}
        alt={identified ? photo.alt : ''}
        width={photo.width}
        height={photo.height}
        decoding="async"
        loading={eager ? 'eager' : 'lazy'}
        data-photo-transition={identified ? photo.id : undefined}
      />
      {soft && photo.focusSrc && (
        <span className={eager ? "archive-opening-focus" : "archive-soft"} aria-hidden="true" style={{ backgroundImage: `url("${photo.focusSrc}")` }} />
      )}
    </span>
  )
}
function imageRatio(photo: Photo) {
  return { '--ratio': photo.width / photo.height } as CSSProperties
}
function reflectedLight(photo?: Photo) {
  return photo?.ambientSrc ? ({ '--reflected-light': `url("${photo.ambientSrc}")` } as CSSProperties) : undefined
}
function Air({ photo, before }: { photo?: Photo; before?: Photo }) {
  return <div className="archive-lights" aria-hidden="true">
    {before?.ambientSrc && <AirExposure photo={before}/>}
    {photo?.ambientSrc && <AirExposure key={photo.id} photo={photo} entering={Boolean(before)}/>}
  </div>
}

function AirExposure({ photo, entering }: { photo: Photo; entering?: boolean }) {
  return photo?.ambientSrc ? (
    <div
      className="archive-air"
      aria-hidden="true"
      data-entering={entering || undefined}
      style={{ backgroundImage: `url("${photo.ambientSrc}")` }}
    />
  ) : null
}
function OpenPrint({
  photo,
  open,
  eager,
  soft,
  compact,
}: {
  photo: Photo
  open: (id: string) => void
  eager?: boolean
  soft?: boolean
  compact?: boolean
}) {
  return (
    <button
      type="button"
      className="memory-enlarge"
      style={imageRatio(photo)}
      aria-label={'放大查看《' + photo.title + '》'}
      onClick={(event) => openPhotoViewer(event.currentTarget, () => open(photo.id), true)}
    >
      <Print photo={photo} eager={eager} soft={soft} compact={compact} />
    </button>
  )
}
function ArchiveScene({
  className,
  children: contents,
  sceneKey,
  style,
}: {
  className: string
  children: ReactNode
  sceneKey?: string
  style?: CSSProperties
}) {
  const ref = useRef<HTMLDivElement>(null)
  useScrollScene(
    ref,
    (scope, { gsap, compact }) => {
      const opening = scope.querySelector<HTMLElement>('[data-memory-opening]')
      const ambient = opening?.querySelector('.archive-lights')
      if (opening && ambient) {
        const exposure = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: { trigger: opening, start: 'top top', end: 'bottom 12%', scrub: compact ? .20 : .48 },
        })
        exposure.to(ambient, { yPercent: compact ? 3 : 8, scale: compact ? 1 : 1.075, duration: 1 }, 0)
        const print = opening.querySelector('.memory-screen, .memory-day-cover, .growing-cover-layout > figure')
        if (print) exposure.to(print, {
          y: compact ? -5 : -18,
          scale: scope.classList.contains('growing-journal') ? (compact ? .96 : .924) : (compact ? .98 : .963),
          duration: 1,
        }, 0)
      }
      for (const spread of Array.from(scope.querySelectorAll('.growing-voice,.growing-moment')).slice(0, 7)) {
        const light = spread.querySelector('.archive-side-light')
        const image = spread.querySelector('.growing-portrait,.growing-pictures')
        if (!image || !light) continue
        const passage = gsap.timeline({
          scrollTrigger: { trigger: spread, start: 'top 94%', end: 'top 28%', scrub: compact ? .18 : .46 },
          defaults: { ease: 'sine.inOut' },
        })
        passage.fromTo(light, { opacity: .08, xPercent: compact ? 2 : 9 }, { opacity: .88, xPercent: 0 }, 0)
          .fromTo(image, { scale: compact ? .982 : .945, x: compact ? 0 : 17 }, { scale: 1, x: 0 }, 0)
      }
      for (const observation of Array.from(scope.querySelectorAll('.growing-observation')).slice(0, 4)) {
        gsap.fromTo(
          observation,
          { y: compact ? 4 : 18 },
          {
            y: compact ? -3 : -11,
            ease: 'none',
            scrollTrigger: {
              trigger: observation.closest('article'),
              start: 'top 85%',
              end: 'bottom 30%',
              scrub: compact ? .18 : .44,
            },
          },
        )
      }
      for (const layer of Array.from(scope.querySelectorAll<HTMLElement>('.archive-soft')).slice(0, 12)) {
        const surface = layer.closest('figure, article') ?? layer.parentElement
        gsap.fromTo(
          layer,
          { opacity: compact ? 0.44 : 0.64 },
          {
            opacity: 0,
            ease: 'none',
            scrollTrigger: { trigger: surface, start: 'top 97%', end: 'top 65%', scrub: true },
          },
        )
      }
    },
    [className, sceneKey],
  )
  return (
    <div ref={ref} className={'memory-page ' + className} data-custom-palette={!!style || undefined} style={style}>
      {contents}
    </div>
  )
}

type YearIndex = Map<string, Map<string, DateRow[]>>
function JumpDates({ years }: { years: YearIndex }) {
  return (
    <nav className="memory-jumps" aria-label="按年月跳转">
      <label>
        跳至年月
        <select
          value=""
          aria-label="按年月跳转"
          onChange={(event) => {
            if (event.target.value) window.location.hash = event.target.value
          }}
        >
          <option value="" disabled>
            选择年月
          </option>
          {[...years].map(([year, months]) => (
            <optgroup key={year} label={year + '年'}>
              <option value={'year-' + year}>{year} 年</option>
              {[...months.keys()].map((month) => (
                <option value={'month-' + year + '-' + month} key={month}>
                  {year} 年 {Number(month)} 月
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {[...years].map(([year, months]) => (
        <div key={year}>
          <a href={'#year-' + year}>{year}</a>
          {[...months.keys()].map((month) => (
            <a key={month} href={'#month-' + year + '-' + month}>
              {Number(month)}月
            </a>
          ))}
        </div>
      ))}
    </nav>
  )
}
function useProjectedPrint(photo: Photo | undefined) {
  const [exposure, setExposure] = useState<{ active?: Photo; leaving?: Photo }>({ active: photo })
  const active = exposure.active
  useEffect(() => {
    if (active?.id === photo?.id) return
    if (!photo || !active || !allowsMotion()) {
      setExposure({ active: photo })
      return
    }
    let current = true
    void decodePrint(photo.src, photo.srcSet, '(max-width: 700px) 92vw, 54vw').then(ready => {
      if (current && ready) setExposure({ active: photo, leaving: active })
    })
    return () => { current = false }
  }, [active, photo])
  useEffect(() => {
    if (!exposure.leaving) return
    const timer = window.setTimeout(() => setExposure({ active }), 530)
    return () => window.clearTimeout(timer)
  }, [active, exposure.leaving])
  return exposure
}

const albumViews = [
  { value: 'timeline', title: '时间线' },
  { value: 'calendar', title: '日历' },
  { value: 'covers', title: '相册封面' },
]
const dayViews = [
  { value: 'film', title: '艺术排列' },
  { value: 'grid', title: '紧凑网格' },
]
const daysPerPage = 24
const printsPerPage = 24

function prepRows(source: Source): DateRow[] {
  return albums.flatMap(album => {
    const prints = photosForAlbum(album.id, source === 'all' ? undefined : source)
    return !prints.length ? [] : [{
      album,
      count: prints.length,
      cover: prints.find(photo => photo.id === album.coverId) ?? prints[0],
    }]
  })
}
function yearIndex(rows: DateRow[]): YearIndex {
  const years: YearIndex = new Map()
  rows.forEach(row => {
    const [year, month] = row.album.date.split('-')
    const months = years.get(year) ?? new Map<string, DateRow[]>()
    const previous = months.get(month) ?? []
    previous.push(row)
    months.set(month, previous)
    years.set(year, months)
  })
  return years
}
function sourceParams(source: Source) {
  const query = new URLSearchParams()
  if (source !== 'all') query.set('source', source)
  return query
}
function scopedDate(params: URLSearchParams, rows: DateRow[]) {
  const year = params.get('year') ?? ''
  const month = params.get('month') ?? ''
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return rows.filter(row => row.album.date.startsWith(month))
  return /^\d{4}$/.test(year) ? rows.filter(row => row.album.date.startsWith(year)) : rows
}
function moveToControls(id: string) {
  requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'instant' })))
}

export function AlbumsPage() {
  const { params, change } = useArchiveQuery()
  const { hash } = useLocation()
  const filters = sourceFilter(params, change)
  const linkState = useArchiveLinkState()
  const [selectedId, setSelectedId] = useState('')
  const dates = useMemo(() => prepRows(filters.source), [albums, photos, filters.source])
  const availableYears = Array.from(new Set(albums.map(album => album.date.slice(0, 4))))
  const config=pageSettings.albums
  const tones = pageColors(config, siteAppearance)
  const style = (tones.background || tones.ink) ? {
    '--index-background': tones.background,
    '--index-ink': readableInk(tones.background ?? '#17282c', tones.ink ?? '#f7f4eb'),
    '--index-color-scheme': tones.background && readableInk(tones.background, '#ffffff') !== '#ffffff' ? 'light' : 'dark',
  } as CSSProperties : undefined
  const defaultMode=config?.mode || (siteAppearance.mode==='grid'?'covers':siteAppearance.mode==='list'?'calendar':'timeline')
  const mode = ['calendar','covers','timeline'].includes(params.get('view') ?? '') ? params.get('view')! : defaultMode
  const requestedMonth = params.get('month') ?? ''
  const selectedYear = availableYears.includes(params.get('year') ?? '') ? params.get('year')! : ''
  const defaultMonth = dates.find(row => row.album.date.startsWith(selectedYear))?.album.date.slice(0, 7)
    ?? albums.find(album => album.date.startsWith(selectedYear))?.date.slice(0, 7)
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) && availableYears.includes(requestedMonth.slice(0, 4))
    ? requestedMonth : defaultMonth ?? ''
  const matchingDates = scopedDate(params, dates)
  const oldAnchor = /^#(?:year|month)-(\d{4}(?:-\d\d)?)$/.exec(hash)?.[1]
  const hashIndex = oldAnchor ? matchingDates.findIndex(row => row.album.date.startsWith(oldAnchor)) : -1
  const page = archivePageNumber(params.get('page') ?? (hashIndex < 0 ? null : String(Math.floor(hashIndex / daysPerPage) + 1)),
    matchingDates.length, daysPerPage)
  const displayDates = matchingDates.slice((page - 1) * daysPerPage, page * daysPerPage)
  const visibleYears = yearIndex(displayDates)
  const index = Math.max(0, dates.findIndex(row => row.album.id === selectedId))
  const current = mode === 'timeline' ? dates[index] : undefined
  const { active: projected, leaving } = useProjectedPrint(current?.cover)
  const path = (album: Album) => archiveAlbumPath(album.id, sourceParams(filters.source))
  const latest = dates[0]
  const dateYear = mode === 'calendar' ? month.slice(0, 4)
    : availableYears.includes(requestedMonth.slice(0, 4)) ? requestedMonth.slice(0, 4) : selectedYear
  const dateMonth = mode === 'calendar' ? month.slice(5) : monthsOfYear.includes(requestedMonth.slice(5)) ? requestedMonth.slice(5) : ''
  const datesInMonth = mode === 'calendar' ? dates.filter(row => row.album.date.startsWith(month)) : []
  function step(delta: number) {
    setSelectedId(dates[(index + delta + dates.length) % dates.length].album.id)
  }
  function selectMonth(next: string) {
    change({ year: '', month: next, page: '' })
  }
  function changeDateYear(year: string) {
    if (mode === 'calendar' && year) {
      selectMonth(year + '-' + (dateMonth || '01'))
      return
    }
    change({ year, month: '', page: '' })
  }
  return (
    <ArchiveScene className={'memory-index' + (mode !== 'timeline' ? ' memory-index-fast' : '')}
      sceneKey={mode + String(Boolean(current?.cover))} style={style}>
      {mode === 'timeline' ? <section className="memory-projector" data-memory-opening aria-label="日期相册预览">
        <Atmosphere className="archive-mood" mood={tones.background ? { ...dateMood, background: tones.background } : dateMood}/>
        <Air photo={projected} before={leaving} />
        <div className="archive-frame memory-projector-inner">
          <h1>{config?.title || '时光相册'}</h1>
          {current && (
            <>
              <Link
                className="memory-screen"
                to={path(current.album)}
                state={linkState}
                aria-label={'打开' + longDate(current.album.date) + '相册'}
              >
                {leaving && <span className="memory-projector-outgoing memory-print" style={{
                  ...imageRatio(leaving), backgroundImage: `url("${leaving.src}")`,
                }} aria-hidden="true"/>}
                {projected && <span className="memory-projector-plate" style={imageRatio(projected)}
                  data-changing={Boolean(leaving) || undefined} key={projected.id}>
                  <Print photo={projected} eager soft={!leaving} identified={projected.id === current.cover?.id}/>
                  {leaving && projected.focusSrc && <span className="memory-projector-soft" aria-hidden="true"
                    style={{backgroundImage:`url("${projected.focusSrc}")`}}/>}
                </span>}
              </Link>
              <div className="memory-projection-type" aria-live="polite">
                <time dateTime={current.album.date}>
                  <span>{current.album.date.slice(0, 4)}</span>
                  <b>{current.album.date.slice(5).replace('-', '.')}</b>
                </time>
                <Link to={path(current.album)} state={linkState}>
                  {current.album.title}
                  <ArrowUpRight aria-hidden="true" size={19} />
                </Link>
                <p className="memory-projection-count">{current.count} 张照片</p>
              </div>
              <div className="memory-projector-footer">
                <a href="#memory-calendar">按拍摄日浏览 <ArrowDown size={15} aria-hidden="true" /></a>
                {dates.length > 1 && (
                  <div className="memory-step">
                    <button type="button" aria-label="上一个拍摄日" onClick={() => step(-1)}><ChevronLeft /></button>
                    <button type="button" aria-label="下一个拍摄日" onClick={() => step(1)}><ChevronRight /></button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </section> : <div className="archive-frame archive-index-intro"><h1>{config?.title || '时光相册'}</h1></div>}
      <div className="archive-frame memory-calendar" id="memory-calendar" style={tones.background ? { borderTopColor: tones.background } : undefined}>
        {config?.intro && <p className="page-introduction">{config.intro}</p>}<PagePrints page="albums"/>
        <div className="memory-calendar-tools">
          <ModeSwitch label="相册浏览方式" mode={mode} choices={albumViews} choose={next => {
            change({ view: next === defaultMode ? '' : next, page: '', month: '', year: '' })
            if (next !== 'timeline') moveToControls('memory-calendar')
          }}/>
          {latest && <Link className="archive-inline" to={path(latest.album)} state={linkState}>
            最新拍摄日 <ArrowUpRight size={15} aria-hidden="true"/>
          </Link>}
        </div>
        <div className="archive-date-tools">
          <Sources {...filters} />
          <div className="archive-selects">
            <label>年份 <select aria-label="选择相册年份" value={dateYear} onChange={e => changeDateYear(e.target.value)}>
              {mode !== 'calendar' && <option value="">全部</option>}
              {!availableYears.length && mode === 'calendar' && <option value="">无</option>}
              {availableYears.map(year => <option value={year} key={year}>{year} 年</option>)}
            </select></label>
            <label>月份 <select aria-label="选择相册月份" disabled={!dateYear} value={dateMonth} onChange={e => {
              if (e.target.value) selectMonth(dateYear + '-' + e.target.value)
              else change({ year: dateYear, month: '', page: '' })
            }}>
              {mode !== 'calendar' && <option value="">全部</option>}
              {!availableYears.length && mode === 'calendar' && <option value="">无</option>}
              {monthsOfYear.map(entry => <option value={entry} key={entry}>{Number(entry)} 月</option>)}
            </select></label>
          </div>
        </div>
        {mode === 'calendar' && month && <AlbumCalendar month={month} dates={datesInMonth} allDates={dates} path={path}
          selectMonth={selectMonth} linkState={linkState} monthYears={availableYears}/>}
        {mode === 'timeline' && displayDates.length > 0 && <>
          <JumpDates years={visibleYears}/>
          {[...visibleYears].map(([year, months]) => (
            <section className="memory-year" id={'year-' + year} key={year} aria-label={year + '年'}>
              <h2>{year}<span aria-hidden="true">年</span></h2>
              <div>{[...months].map(([entry, rows]) => (
                <section key={entry} className="memory-month" id={'month-' + year + '-' + entry} aria-label={Number(entry) + '月'}>
                  {rows.map(({ album, cover, count }) => (
                    <Link className="memory-date-link" key={album.id} to={path(album)} state={linkState}
                      data-projected={album.id === current?.album.id} onFocus={() => setSelectedId(album.id)}
                      onPointerEnter={event => { if (event.pointerType === 'mouse') setSelectedId(album.id) }}>
                      <time dateTime={album.date} aria-label={longDate(album.date)}>
                        {entry}<span>/</span>{album.date.slice(-2)}
                      </time>
                      <div><h3>{album.title}</h3><small>{count} 张照片</small></div>
                      {cover && <Print photo={cover} compact/>}
                      <ArrowUpRight size={18} aria-hidden="true" />
                    </Link>
                  ))}
                </section>
              ))}</div>
            </section>
          ))}
        </>}
        {mode === 'covers' && displayDates.length > 0 && <ul className="archive-cover-grid">
          {displayDates.map(({ album, cover, count }) => <li key={album.id}>
            <Link to={path(album)} state={linkState}>
              {cover && <Print photo={cover} compact/>}
              <time dateTime={album.date}>{album.date.replaceAll('-', '.')}</time>
              <h2>{album.title}</h2>
              <small>{count} 张照片</small>
            </Link>
          </li>)}
        </ul>}
        {mode !== 'calendar' && <ArchivePages page={page} total={matchingDates.length} size={daysPerPage} choose={next => {
          change({ page: next === 1 ? '' : String(next) })
          moveToControls('memory-calendar')
        }}/>}
        {!dates.length && (mode !== 'calendar' || !month) && <p className="memory-empty">
          还没有这个来源的拍摄日。{filters.source !== 'all' && <button type="button" onClick={() => filters.choose('all')}>查看全部</button>}
        </p>}
        {mode !== 'calendar' && dates.length > 0 && !matchingDates.length && <p className="memory-empty">
          这个时段没有符合条件的相册。<button type="button" onClick={() => change({ year: '', month: '' })}>显示全部日期</button>
        </p>}
      </div>
    </ArchiveScene>
  )
}

function photoGroups(entries: Photo[], fallback: string) {
  const groups = new Map<string, Photo[]>()
  for (const item of entries) {
    const activity = item.activity || fallback
    const work = groups.get(activity) ?? []
    work.push(item)
    groups.set(activity, work)
  }
  return groups
}

export function AlbumPage() {
  const { params, change } = useArchiveQuery()
  const album = getAlbum(useParams().id ?? params.get('date') ?? '')
  const location = useLocation()
  const filters = sourceFilter(params, change)
  const [openId, setOpenId] = useState<string | null>(null)
  const layout = params.get('view') === 'grid' ? 'grid' : 'film'
  const historyScope = 'date-' + (album?.id ?? '')
  useEffect(() => { setOpenId(null) }, [album?.id])
  useRestorePhotoViewer(historyScope, id => {
    const photo = getPhoto(id)
    if (album && photo?.albumId === album.id && (filters.source === 'all' || filters.source === photo.photographerType)) setOpenId(id)
  })
  if (!album) return <Missing album />
  const selected = photosForAlbum(album.id, filters.source === 'all' ? undefined : filters.source)
  const cover = selected.find(photo => photo.id === album.coverId) ?? selected[0]
  const rest = selected.filter(photo => photo !== cover)
  const viewerPhotos = cover ? [cover, ...rest] : selected
  const groups = photoGroups(layout === 'grid' ? viewerPhotos : rest, album.title)
  const ranges = [...groups.values()].flat()
  const page = archivePageNumber(params.get('page'), ranges.length, printsPerPage)
  const visible = ranges.slice((page - 1) * printsPerPage, page * printsPerPage)
  const activityGroups = photoGroups(visible, album.title)
  const days = albums.filter(item => photosForAlbum(item.id,
    filters.source === 'all' ? undefined : filters.source).length || item.id === album.id)
  const i = days.findIndex(item => item.id === album.id)
  const newer = days[i - 1]
  const older = days[i + 1]
  const dayPath = (day: Album) => {
    const query = sourceParams(filters.source)
    if (layout === 'grid') query.set('view', layout)
    return archiveAlbumPath(day.id, query)
  }
  const backQuery = sourceParams(filters.source).toString()
  const fromIndex = location.state as ArchiveLinkState | null
  return (
    <ArchiveScene className={'memory-day' + (layout === 'grid' ? ' memory-day-compact' : '')} sceneKey={album.id + filters.source + layout + page}>
      <header className="memory-day-head" data-memory-opening>
        <Air photo={cover} />
        <div className="archive-frame memory-day-layout">
          <Back to={'/albums' + (backQuery ? '?' + backQuery : '')} fromIndex="/albums">时光相册</Back>
          <div className="memory-day-type">
            <time dateTime={album.date}>
              {album.date.replaceAll('-', '.') + '　' + weekday.format(new Date(album.date + 'T12:00:00Z'))}
            </time>
            <h1>{album.title}</h1>
            <p>{album.story}</p>
          </div>
          {cover && layout === 'film' && (
            <figure className="memory-day-cover" style={imageRatio(cover)}>
              <OpenPrint photo={cover} open={setOpenId} eager soft />
              <figcaption><span>{cover.title}</span><span>{photographerName(cover)} 摄</span></figcaption>
            </figure>
          )}
        </div>
      </header>
      <article className="archive-frame memory-day-body">
        <div className="memory-day-tools" id="memory-day-tools">
          <ModeSwitch label="单日浏览方式" mode={layout} choices={dayViews} choose={view =>
            change({ view: view === 'film' ? '' : view, page: '' })}/>
          <Sources {...filters} />
          <span aria-live="polite">{selected.length} 张照片</span>
        </div>
        <nav className="archive-day-neighbours" aria-label="相邻拍摄日">
          {older && <Link to={dayPath(older)} state={fromIndex}>
            <ChevronLeft size={17} aria-hidden="true"/><span>上一拍摄日 <time dateTime={older.date}>{older.date}</time></span>
          </Link>}
          {newer && <Link to={dayPath(newer)} state={fromIndex} className="archive-day-next">
            <span>下一拍摄日 <time dateTime={newer.date}>{newer.date}</time></span><ChevronRight size={17} aria-hidden="true"/>
          </Link>}
        </nav>
        {[...activityGroups].map(([activity, prints]) => <section className="archive-photo-group" key={activity} aria-label={activity}>
          {(groups.size > 1 || activity !== album.title) && <h2>{activity} <small>{groups.get(activity)?.length} 张</small></h2>}
          <div className={layout === 'grid' ? 'archive-print-grid' : 'memory-day-film'}>
            {prints.map((photo, index) => (
              <figure key={photo.id} className={'memory-still still-' + (index % 4)} style={imageRatio(photo)}>
                <OpenPrint photo={photo} open={setOpenId} soft={layout === 'film' && index < 9 && index % 3 === 0} compact={layout === 'grid'} />
                <figcaption>
                  <h3>{photo.title}</h3>
                  <p>{photographerName(photo)} 摄 · {photo.photographerType === 'child' ? '孩子拍摄' : '老师拍摄'}
                    {photo.creatorId && getChild(photo.creatorId) ? ' · 作品 / ' + getChild(photo.creatorId)?.name : ''}
                  </p>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>)}
        {!cover && <p className="memory-empty">
          当天还没有这个来源的照片。{filters.source !== 'all' && <button type="button" onClick={() => filters.choose('all')}>查看当天全部照片</button>}
        </p>}
        <ArchivePages page={page} total={ranges.length} size={printsPerPage} choose={next => {
          change({ page: next === 1 ? '' : String(next) })
          moveToControls('memory-day-tools')
        }}/>
        {openId && selected.some(photo => photo.id === openId) && <PhotoViewer photos={viewerPhotos} initialId={openId}
          onClose={() => setOpenId(null)} historyScope={historyScope}/>}
      </article>
    </ArchiveScene>
  )
}
function portraitFor(child: Child, related: Photo[]) {
  return getPhoto(child.coverId) ?? related.at(-1)
}
const journalViews = [
  { value: 'covers', title: '封面网格' },
  { value: 'list', title: '紧凑列表' },
  { value: 'spreads', title: '展页' },
]
const childPageSize = 18
const directoryOrder = new Intl.Collator('zh-CN-u-co-pinyin', { numeric: true })

function lastPublication(child: Child) {
  return child.updatedAt ?? child.publishedAt ?? ''
}
function isRecent(updated: string) {
  const ago = Date.now() - Date.parse(updated)
  return ago >= 0 && ago < 30 * 24 * 60 * 60 * 1000
}
function UpdateDate({ date }: { date: string }) {
  if (!date) return null
  return <span className="growing-updated">
    {isRecent(date) ? '最近更新 · ' : '更新于 '}
    <time dateTime={date}>{date.slice(0, 10).replaceAll('-', '.')}</time>
  </span>
}
function GrowthSpread({ child, portrait, own, index, state }: {
  child: Child; portrait?: Photo; own?: Photo; index: number; state: ArchiveLinkState
}) {
  return <article className="growing-voice" style={reflectedLight(own ?? portrait)}>
    <div className="archive-side-light" aria-hidden="true"/>
    <Link to={archiveChildPath(child.id)} state={state} aria-label={child.name + '的成长小册'}>
      <div className="growing-voice-copy">
        <h2>{child.name}</h2>
        {child.wish && <blockquote>{child.wish}</blockquote>}
        <span>翻开小册 <ArrowRight aria-hidden="true" size={17}/></span>
      </div>
      {portrait && <figure className="growing-portrait">
        <Print photo={portrait} eager={index === 0} soft={index > 0 && index < 5}/>
        <figcaption>{portrait.title}</figcaption>
      </figure>}
      {own && <figure className="growing-observation">
        <Print photo={own} compact/>
        <figcaption>{child.name}拍的《{own.title}》</figcaption>
      </figure>}
    </Link>
  </article>
}

export function GrowthPage() {
  const { params, change } = useArchiveQuery()
  const state = useArchiveLinkState()
  const config=pageSettings.growth
  const tones = pageColors(config, siteAppearance)
  const style = (tones.background || tones.ink) ? {
    '--index-background': tones.background,
    '--index-ink': readableInk(tones.background ?? '#f7f0e3', tones.ink ?? '#213336'),
    '--index-color-scheme': tones.background && readableInk(tones.background, '#ffffff') === '#ffffff' ? 'dark' : 'light',
  } as CSSProperties : undefined
  const defaultMode=config?.mode || (siteAppearance.mode==='depth'?'spreads':siteAppearance.mode==='list'?'list':'covers')
  const mode = ['covers','list','spreads'].includes(params.get('view') ?? '') ? params.get('view')! : defaultMode
  const sort = params.get('sort') === 'name' ? 'name' : 'updated'
  const nickname = params.get('q') ?? ''
  const needle = useDeferredValue(nickname).normalize('NFKC').trim().toLocaleLowerCase('zh-CN')
  const filtered = children.filter(child => child.name.normalize('NFKC').toLocaleLowerCase('zh-CN').includes(needle))
    .sort((a, b) => {
      const alphabetical = directoryOrder.compare(a.name, b.name) || a.id.localeCompare(b.id)
      return sort === 'name' ? alphabetical : lastPublication(b).localeCompare(lastPublication(a)) || alphabetical
    })
  const page = archivePageNumber(params.get('page'), filtered.length, childPageSize)
  const current = filtered.slice((page - 1) * childPageSize, page * childPageSize)
  const first = children[0]
  return (
    <ArchiveScene className="growing-index" sceneKey={mode + '-' + current.map(child => child.id).join('/')} style={style}>
      <div className="growing-portal" data-memory-opening>
        <Air photo={first ? portraitFor(first, photosForChild(first.id)) : undefined}/>
        <div className="archive-frame"><h1>{config?.title || '成长小册'}</h1><a className="growing-portal-link" href="#growth-index">选择孩子的手记 <ArrowDown aria-hidden="true" size={15}/></a></div>
      </div>
      <div className="archive-frame growing-voices" id="growth-index">
        {config?.intro && <p className="page-introduction">{config.intro}</p>}<PagePrints page="growth"/>
        <div className="archive-growth-tools">
          <ModeSwitch label="成长小册浏览方式" mode={mode} choices={journalViews} choose={view => change({ view: view === defaultMode ? '' : view, page: '' })}/>
          <label className="archive-nickname">昵称搜索
            <input type="search" aria-label="搜索成长小册昵称" value={nickname}
              onChange={event => change({ q: event.target.value, page: '' }, true)}/>
          </label>
          {nickname && <button className="archive-clear" type="button" onClick={() => change({ q: '', page: '' }, true)}>清除搜索</button>}
          <label>排序 <select aria-label="成长小册排序" value={sort} onChange={event => change({ sort: event.target.value, page: '' })}>
            <option value="updated">最近更新</option><option value="name">昵称拼音</option>
          </select></label>
        </div>
        <p className="archive-directory-count" role="status">{filtered.length} 本公开小册</p>
        {!!current.length && (mode === 'spreads'
          ? current.map((child, index) => <GrowthSpread key={child.id} child={child}
            portrait={portraitFor(child, photosForChild(child.id))} own={photosByChild(child.id)[0]} index={index} state={state}/>)
          : <ul className={mode === 'list' ? 'growing-directory-list' : 'growing-directory-grid'}>
            {current.map(child => {
              const portrait = portraitFor(child, photosForChild(child.id))
              return <li key={child.id}>
                <Link to={archiveChildPath(child.id)} state={state} aria-label={child.name + '的成长小册'}>
                  <span className="archive-book-cover">{portrait && <Print photo={portrait} identified={false} compact/>}</span>
                  <span className="archive-book-type"><strong>{child.name}</strong><UpdateDate date={lastPublication(child)}/></span>
                  <ArrowUpRight size={18} aria-hidden="true"/>
                </Link>
              </li>
            })}
          </ul>)}
        {!current.length && <p className="memory-empty">{nickname ? '没有找到这个昵称的公开小册。' : '第一本公开小册正在等待它的主人。'}</p>}
        <ArchivePages page={page} total={filtered.length} size={childPageSize} choose={next => {
          change({ page: next === 1 ? '' : String(next) })
          moveToControls('growth-index')
        }}/>
      </div>
    </ArchiveScene>
  )
}

const journalSections = [
  { id: 'journal-notes', label: '成长手记' },
  { id: 'journal-portraits', label: '镜头里的我' },
  { id: 'journal-camera', label: '我拍摄的照片' },
  { id: 'journal-art', label: '我的绘画与手工作品' },
  { id: 'journal-letter', label: '写给未来' },
]
const notesPerPage = 18
function useJournalPeriod() {
  const { params, change } = useArchiveQuery()
  const requestedMonth = params.get('month') ?? ''
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) ? requestedMonth : ''
  const requestedYear = params.get('year') ?? ''
  const year = month ? month.slice(0, 4) : /^\d{4}$/.test(requestedYear) ? requestedYear : ''
  return {
    params, change, year, month,
    matches: (date: string) => date.startsWith(month || year),
  }
}
function JournalPrints({ id, title, entries, open, batch, setBatch }: {
  id: string
  title: string
  entries: Photo[]
  open: (id: string) => void
  batch: string | null
  setBatch: (page: number) => void
}) {
  const page = archivePageNumber(batch, entries.length, printsPerPage)
  const current = entries.slice((page - 1) * printsPerPage, page * printsPerPage)
  return <section className="journal-collection" id={id} aria-labelledby={id + '-title'}>
    <header><h2 id={id + '-title'}>{title}</h2><p>{entries.length} 张照片</p></header>
    {current.length
      ? <div className="archive-print-grid">{current.map(photo => <figure key={photo.id} className="memory-still" style={imageRatio(photo)}>
        <OpenPrint photo={photo} open={open} compact/>
        <figcaption><h3>{photo.title}</h3><p><time dateTime={photo.takenAt}>{photo.takenAt}</time> · {photographerName(photo)} 摄</p></figcaption>
      </figure>)}</div>
      : <p className="archive-journal-empty">这个时段没有公开照片。</p>}
    <ArchivePages page={page} total={entries.length} size={printsPerPage} choose={n => {
      setBatch(n)
      moveToControls(id)
    }}/>
  </section>
}

export function ChildPage() {
  const { params, change, year, month, matches } = useJournalPeriod()
  const child = getChild(useParams().id ?? params.get('child') ?? '')
  const [openId, setOpenId] = useState<string | null>(null)
  const historyScope = 'growth-' + (child?.id ?? '')
  useEffect(() => { setOpenId(null) }, [child?.id])
  useRestorePhotoViewer(historyScope, id => {
    const photo = getPhoto(id)
    if (!child || !photo || !matches(photo.takenAt)) return
    if (photo.subjectIds.includes(child.id) || photo.creatorId === child.id ||
        (photo.photographerType === 'child' && photo.photographerId === child.id)) setOpenId(id)
  })
  if (!child) return <Missing album={false}/>
  const related = photosForChild(child.id)
  const owned = photosByChild(child.id)
  const handmade = photos.filter(photo => photo.creatorId === child.id)
  const portrait = portraitFor(child, related)
  const allEntries = [...new Map([...related, ...owned, ...handmade].map(photo => [photo.id, photo])).values()]
  const years = Array.from(new Set([...allEntries.map(photo => photo.takenAt), ...child.entries.map(entry => entry.date)]
    .map(date => date.slice(0, 4)))).sort().reverse()
  const noteEntries = child.entries.filter(entry => matches(entry.date)).sort((a, b) => a.date.localeCompare(b.date))
  const notesPage = archivePageNumber(params.get('notesPage'), noteEntries.length, notesPerPage)
  const notes = new Map<string, string[]>()
  noteEntries.slice((notesPage - 1) * notesPerPage, notesPage * notesPerPage).forEach(entry => {
    const previous = notes.get(entry.date) ?? []
    previous.push(entry.text)
    notes.set(entry.date, previous)
  })
  const viewer = allEntries.filter(photo => matches(photo.takenAt))
  const albumByDate = new Map(albums.map(album => [album.date, album]))
  const dateReset = { notesPage: '', portraitsPage: '', cameraPage: '', artPage: '' }
  const groups = [
    { section: journalSections[1], images: related, page: 'portraitsPage' },
    { section: journalSections[2], images: owned, page: 'cameraPage' },
    { section: journalSections[3], images: handmade, page: 'artPage' },
  ]
  return (
    <ArchiveScene className="growing-journal" sceneKey={child.id + '-' + year + '-' + month + '-' + notesPage}>
      <header className="growing-cover" data-memory-opening>
        <Atmosphere className="archive-mood" mood={journalMood}/>
        <Air photo={portrait}/>
        <div className="archive-frame growing-cover-layout">
          <Back to="/growth" fromIndex="/growth">成长小册</Back>
          <div className="growing-title">
            <h1>{child.name}<small>的成长小册</small></h1>
            {child.wish && <div className="growing-wish"><span>今天的小愿望</span><p>{child.wish}</p></div>}
          </div>
          {portrait && <figure>
            <Print photo={portrait} eager soft/>
            <figcaption>{portrait.title}　·　{photographerName(portrait)} 摄</figcaption>
          </figure>}
        </div>
      </header>
      <div className="archive-frame growing-life">
        <div className="journal-index">
          <nav aria-label="成长小册内容索引">{journalSections.map(section => <a href={'#' + section.id} key={section.id}>{section.label}</a>)}</nav>
          <div className="archive-selects">
            <label>年份 <select aria-label="选择成长记录年份" value={year} onChange={event => change({ ...dateReset, year: event.target.value, month: '' })}>
              <option value="">全部</option>{years.map(value => <option key={value} value={value}>{value} 年</option>)}
            </select></label>
            <label>月份 <select aria-label="选择成长记录月份" disabled={!year} value={month.slice(5)} onChange={event => {
              change({ ...dateReset, year, month: event.target.value ? year + '-' + event.target.value : '' })
            }}>
              <option value="">全部</option>{monthsOfYear.map(value => <option key={value} value={value}>{Number(value)} 月</option>)}
            </select></label>
          </div>
        </div>
        <section className="journal-notes" id="journal-notes" aria-labelledby="journal-notes-title">
          <h2 id="journal-notes-title">成长手记</h2>
          {Array.from(notes, ([date, remarks]) => {
            const album = albumByDate.get(date)
            const picture = viewer.find(photo => photo.takenAt === date && photo.subjectIds.includes(child.id))
            return <div className="growing-moment" key={date} style={reflectedLight(picture)} aria-label={longDate(date)}>
              <div className="archive-side-light" aria-hidden="true"/>
              <div className="growing-entry">
                {album ? <Link to={archiveAlbumPath(album.id)} aria-label={'翻开' + longDate(date) + '的相册'}>
                  <time dateTime={date}>{date.replaceAll('-', '.')}</time><ArrowUpRight size={14} aria-hidden="true"/>
                </Link> : <time dateTime={date}>{date.replaceAll('-', '.')}</time>}
                <div className="growing-notes-copy">{remarks.map((note, n) => <p key={n}>{note}</p>)}</div>
              </div>
              {picture && <div className="growing-pictures">
                <figure><a href="#journal-portraits" aria-label={'在镜头里的我查看《' + picture.title + '》'}>
                  <Print photo={picture} identified={false}/>
                </a><figcaption>{picture.title}</figcaption></figure>
              </div>}
            </div>
          })}
          {!notes.size && <p className="archive-journal-empty">这个时段没有公开手记。</p>}
          <ArchivePages page={notesPage} total={noteEntries.length} size={notesPerPage} choose={next => {
            change({ notesPage: next === 1 ? '' : String(next) })
            moveToControls('journal-notes')
          }}/>
        </section>
        {groups.map(({ section, images, page }) => <JournalPrints key={section.id} id={section.id} title={section.label}
          entries={images.filter(photo => matches(photo.takenAt))} open={setOpenId} batch={params.get(page)}
          setBatch={next => change({ [page]: next === 1 ? '' : String(next) })}/>)}
      </div>
      <section className="growing-postscript" id="journal-letter" aria-labelledby="journal-letter-title">
        <Air photo={owned[0]}/>
        <div className="archive-frame growing-postscript-layout">
          <div><h2 id="journal-letter-title">写给未来</h2><p>{child.letter || '这封信，留给以后慢慢写。'}</p></div>
          {owned.length > 0 && <div className="growing-authorship">
            <Link to={'/young-photographers?photographer=' + encodeURIComponent(child.id)}>
              <Print photo={owned[0]} compact/>
              <span>看{child.name}拍的照片 <ArrowUpRight size={17} aria-hidden="true"/></span>
            </Link>
          </div>}
        </div>
      </section>
      {openId && viewer.some(photo => photo.id === openId) && <PhotoViewer photos={viewer} initialId={openId}
        onClose={() => setOpenId(null)} historyScope={historyScope}/>}
    </ArchiveScene>
  )
}
