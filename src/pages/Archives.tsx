import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { openPhotoViewer, PhotoViewer } from '../components/PhotoGallery'
import { Atmosphere } from '../components/Atmosphere'
import { beats } from '../motion/journey'
import { allowsMotion, decodePrint } from '../components/photoMotion'
import {
  albums,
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
import './archive.css'

type Source = 'all' | Photo['photographerType']
const sources: { id: Source; label: string }[] = [
  { id: 'all', label: '全部照片' },
  { id: 'teacher', label: '老师拍摄' },
  { id: 'child', label: '孩子拍摄' },
]
const dateMood = beats.find(beat => beat.id === 'memories')?.mood ?? beats[0].mood
const journalMood = beats.find(beat => beat.id === 'growth-moments')?.mood ?? dateMood
const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long', timeZone: 'UTC' })
function longDate(date: string) {
  const [year, month, day] = date.split('-')
  return `${year}年${Number(month)}月${Number(day)}日`
}
function sourceSuffix(source: Source) {
  return source === 'all' ? '' : '?source=' + source
}
function useSource() {
  const [params, setParams] = useSearchParams()
  const value = params.get('source')
  const source: Source = value === 'teacher' || value === 'child' ? value : 'all'
  return {
    source,
    choose(next: Source) {
      if (next === source) return
      const updated = new URLSearchParams(params)
      if (next === 'all') updated.delete('source')
      else updated.set('source', next)
      setParams(updated)
    },
  }
}
function Sources({ source, choose }: ReturnType<typeof useSource>) {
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
function Back({ to, children: label }: { to: string; children: ReactNode }) {
  return (
    <Link className="memory-back" to={to}>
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
function Print({ photo, eager, soft = false, identified = true }: { photo: Photo; eager?: boolean; soft?: boolean; identified?: boolean }) {
  return (
    <span className="memory-print" style={imageRatio(photo)}>
      <img
        src={photo.src}
        srcSet={photo.srcSet}
        sizes="(max-width: 700px) 92vw, 54vw"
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
}: {
  photo: Photo
  open: (id: string) => void
  eager?: boolean
  soft?: boolean
}) {
  return (
    <button
      type="button"
      className="memory-enlarge"
      style={imageRatio(photo)}
      aria-label={'放大查看《' + photo.title + '》'}
      onClick={(event) => openPhotoViewer(event.currentTarget, () => open(photo.id))}
    >
      <Print photo={photo} eager={eager} soft={soft} />
    </button>
  )
}
function ArchiveScene({
  className,
  children: contents,
  sceneKey,
}: {
  className: string
  children: ReactNode
  sceneKey?: string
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
      for (const layer of scope.querySelectorAll<HTMLElement>('.archive-soft')) {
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
    <div ref={ref} className={'memory-page ' + className}>
      {contents}
    </div>
  )
}

type DateRow = { album: Album; cover?: Photo; count: number }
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

export function AlbumsPage() {
  const filters = useSource()
  const [selectedId, setSelectedId] = useState('')
  const dates: DateRow[] = []
  const years: YearIndex = new Map()
  albums.forEach((album) => {
    const selected = photosForAlbum(album.id, filters.source === 'all' ? undefined : filters.source)
    if (!selected.length && filters.source !== 'all') return
    const row = {
      album,
      count: selected.length,
      cover: selected.find((photo) => photo.id === album.coverId) ?? selected[0],
    }
    dates.push(row)
    const [year, month] = album.date.split('-')
    const months = years.get(year) ?? new Map<string, DateRow[]>()
    years.set(year, months)
    const days = months.get(month) ?? []
    months.set(month, days)
    days.push(row)
  })
  const index = Math.max(
    0,
    dates.findIndex((row) => row.album.id === selectedId),
  )
  const current = dates[index]
  const { active: projected, leaving } = useProjectedPrint(current?.cover)
  const path = (album: Album) => '/albums/' + album.id + sourceSuffix(filters.source)
  function step(delta: number) {
    setSelectedId(dates[(index + delta + dates.length) % dates.length].album.id)
  }
  return (
    <ArchiveScene className="memory-index" sceneKey={String(Boolean(current?.cover))}>
      <section className="memory-projector" data-memory-opening aria-label="日期相册预览">
        <Atmosphere className="archive-mood" mood={dateMood}/>
        <Air photo={projected} before={leaving} />
        <div className="archive-frame memory-projector-inner">
          <h1>时光相册</h1>
          {current && (
            <>
              <Link
                className="memory-screen"
                to={path(current.album)}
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
                <Link to={path(current.album)}>
                  {current.album.title}
                  <ArrowUpRight aria-hidden="true" size={19} />
                </Link>
                <p className="memory-projection-count">{current.count} 张照片</p>
              </div>
              <div className="memory-projector-footer">
                <a href="#memory-calendar">
                  按拍摄日浏览 <ArrowDown size={15} aria-hidden="true" />
                </a>
                {dates.length > 1 && (
                  <div className="memory-step">
                    <button type="button" aria-label="上一个拍摄日" onClick={() => step(-1)}>
                      <ChevronLeft />
                    </button>
                    <button type="button" aria-label="下一个拍摄日" onClick={() => step(1)}>
                      <ChevronRight />
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </section>
      <div className="archive-frame memory-calendar" id="memory-calendar">
        <div className="memory-calendar-tools">
          <Sources {...filters} />
          <JumpDates years={years} />
        </div>
        {[...years].map(([year, months]) => (
          <section className="memory-year" id={'year-' + year} key={year} aria-label={year + '年'}>
            <h2>{year}<span aria-hidden="true">年</span></h2>
            <div>
              {[...months].map(([month, rows]) => (
                <section
                  key={month}
                  className="memory-month"
                  id={'month-' + year + '-' + month}
                  aria-label={Number(month) + '月'}
                >
                  {rows.map(({ album, cover, count }) => (
                    <Link
                      className="memory-date-link"
                      key={album.id}
                      to={path(album)}
                      data-projected={album.id === current?.album.id}
                      onFocus={() => setSelectedId(album.id)}
                      onPointerEnter={(event) => {
                        if (event.pointerType === 'mouse') setSelectedId(album.id)
                      }}
                    >
                      <time dateTime={album.date} aria-label={longDate(album.date)}>
                        {month}
                        <span>/</span>
                        {album.date.slice(-2)}
                      </time>
                      <div>
                        <h3>{album.title}</h3>
                        <small>{count} 张照片</small>
                      </div>
                      {cover && <Print photo={cover} />}
                      <ArrowUpRight size={18} aria-hidden="true" />
                    </Link>
                  ))}
                </section>
              ))}
            </div>
          </section>
        ))}
        {!dates.length && (
          <p className="memory-empty">
            还没有这个来源的拍摄日。<button onClick={() => filters.choose('all')}>查看全部</button>
          </p>
        )}
      </div>
    </ArchiveScene>
  )
}
export function AlbumPage() {
  const album = getAlbum(useParams().id ?? '')
  const filters = useSource()
  const [openId, setOpenId] = useState<string | null>(null)
  if (!album) return <Missing album />
  const selected = photosForAlbum(album.id, filters.source === 'all' ? undefined : filters.source)
  const cover = selected.find((photo) => photo.id === album.coverId) ?? selected[0]
  const rest = selected.filter((photo) => photo !== cover)
  return (
    <ArchiveScene className="memory-day" sceneKey={album.id + filters.source}>
      <header className="memory-day-head" data-memory-opening>
        <Air photo={cover} />
        <div className="archive-frame memory-day-layout">
          <Back to={'/albums' + sourceSuffix(filters.source)}>时光相册</Back>
          <div className="memory-day-type">
            <time dateTime={album.date}>
              {album.date.replaceAll('-', '.') + '　' + weekday.format(new Date(album.date + 'T12:00:00Z'))}
            </time>
            <h1>{album.title}</h1>
            <p>{album.story}</p>
          </div>
          {cover && (
            <figure className="memory-day-cover" style={imageRatio(cover)}>
              <OpenPrint photo={cover} open={setOpenId} eager soft />
              <figcaption>
                <span>{cover.title}</span>
                <span>{photographerName(cover)} 摄</span>
              </figcaption>
            </figure>
          )}
        </div>
      </header>
      <article className="archive-frame memory-day-body">
        <div className="memory-day-tools">
          <Sources {...filters} />
          <span aria-live="polite">{selected.length} 张照片</span>
        </div>
        <div className="memory-day-film">
          {rest.map((photo, i) => (
            <figure key={photo.id} className={'memory-still still-' + (i % 4)} style={imageRatio(photo)}>
              <OpenPrint photo={photo} open={setOpenId} soft={i < 15 && i % 3 === 0} />
              <figcaption>
                <h2>{photo.title}</h2>
                <p>
                  摄影 / {photographerName(photo)}
                  {photo.creatorId && getChild(photo.creatorId) ? '　作品 / ' + getChild(photo.creatorId)?.name : ''}
                </p>
              </figcaption>
            </figure>
          ))}
        </div>
        {!cover && (
          <p className="memory-empty">
            当天还没有这个来源的照片。<button onClick={() => filters.choose('all')}>查看当天全部照片</button>
          </p>
        )}
        {openId && selected.some((photo) => photo.id === openId) && (
          <PhotoViewer
            photos={cover ? [cover, ...rest] : selected}
            initialId={openId}
            onClose={() => setOpenId(null)}
          />
        )}
      </article>
    </ArchiveScene>
  )
}
function portraitFor(child: Child, related: Photo[]) {
  return getPhoto(child.coverId) ?? related.at(-1)
}
export function GrowthPage() {
  return (
    <ArchiveScene className="growing-index">
      <div className="growing-portal" data-memory-opening>
        <Air photo={children.length ? portraitFor(children[0], photosForChild(children[0].id)) : undefined} />
        <div className="archive-frame">
          <h1>成长小册</h1>
          <a className="growing-portal-link" href="#growth-index">选择孩子的手记 <ArrowDown aria-hidden="true" size={15}/></a>
        </div>
      </div>
      <div className="archive-frame growing-voices" id="growth-index">
        {children.map((child, i) => {
          const portrait = portraitFor(child, photosForChild(child.id))
          const own = photosByChild(child.id)[0]
          return (
            <article className="growing-voice" key={child.id} style={reflectedLight(own ?? portrait)}>
              <div className="archive-side-light" aria-hidden="true"/>
              <Link to={'/growth/' + child.id} aria-label={child.name + '的成长小册'}>
                <div className="growing-voice-copy">
                  <h2>{child.name}</h2>
                  {child.wish && <blockquote>{child.wish}</blockquote>}
                  <span>
                    翻开小册 <ArrowRight aria-hidden="true" size={17} />
                  </span>
                </div>
                {portrait && (
                  <figure className="growing-portrait">
                    <Print photo={portrait} eager={i === 0} soft={i > 0 && i < 5} />
                    <figcaption>{portrait.title}</figcaption>
                  </figure>
                )}
                {own && (
                  <figure className="growing-observation">
                    <Print photo={own} />
                    <figcaption>{`${child.name}拍的《${own.title}》`}</figcaption>
                  </figure>
                )}
              </Link>
            </article>
          )
        })}
        {!children.length && <p className="memory-empty">第一本小册正在等待它的主人。</p>}
      </div>
    </ArchiveScene>
  )
}
type Moment = { notes: string[]; pictures: Photo[] }
function momentsFor(child: Child, related: Photo[]) {
  const days = new Map<string, Moment>()
  function day(date: string) {
    if (!days.has(date)) days.set(date, { notes: [], pictures: [] })
    return days.get(date)!
  }
  child.entries.forEach((entry) => day(entry.date).notes.push(entry.text))
  related.forEach((photo) => day(photo.takenAt).pictures.push(photo))
  return [...days].sort(([a], [b]) => a.localeCompare(b))
}
export function ChildPage() {
  const child = getChild(useParams().id ?? '')
  const [openId, setOpenId] = useState<string | null>(null)
  if (!child) return <Missing album={false} />
  const related = photosForChild(child.id)
  const own = photosByChild(child.id)[0]
  const portrait = portraitFor(child, related)
  const handmade = photos.filter((photo) => photo.creatorId === child.id && photo.photographerId !== child.id)
  const moments = momentsFor(child, related)
  return (
    <ArchiveScene className="growing-journal" sceneKey={child.id}>
      <header className="growing-cover" data-memory-opening>
        <Atmosphere className="archive-mood" mood={journalMood}/>
        <Air photo={portrait} />
        <div className="archive-frame growing-cover-layout">
          <Back to="/growth">成长小册</Back>
          <div className="growing-title">
            <h1>
              {child.name}
              <small>的成长小册</small>
            </h1>
            {child.wish && (
              <div className="growing-wish">
                <span>今天的小愿望</span>
                <p>{child.wish}</p>
              </div>
            )}
          </div>
          {portrait && (
            <figure>
              <Print photo={portrait} eager soft />
              <figcaption>
                {portrait.title}　·　{photographerName(portrait)} 摄
              </figcaption>
            </figure>
          )}
        </div>
      </header>
      <div className="archive-frame growing-life">
        <h2>成长手记</h2>
        {moments.map(([date, moment], index) => {
          const album = albums.find((item) => item.date === date)
          return (
            <section
              className="growing-moment"
              key={date}
              style={reflectedLight(moment.pictures[0])}
              aria-label={longDate(date)}
            >
              <div className="archive-side-light" aria-hidden="true"/>
              <div className="growing-entry">
                {album ? (
                  <Link to={'/albums/' + album.id} aria-label={'翻开' + longDate(date) + '的相册'}>
                    <time dateTime={date}>{date.replaceAll('-', '.')}</time>{' '}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                ) : (
                  <time dateTime={date}>{date.replaceAll('-', '.')}</time>
                )}
                {moment.notes.map((note, i) => (
                  <p key={i}>{note}</p>
                ))}
              </div>
              <div className="growing-pictures">
                {moment.pictures.map((photo, i) => (
                  <figure key={photo.id}>
                    <OpenPrint photo={photo} open={setOpenId} soft={index < 5 && i === 0} />
                    <figcaption>{photo.title}</figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )
        })}
        {!moments.length && <p className="memory-empty">还没有记下第一个日子。</p>}
      </div>
      <section className="growing-postscript">
        <Air photo={own} />
        <div className="archive-frame growing-postscript-layout">
          <div>
            <h2>写给未来的一句话</h2>
            <p>{child.letter || '这封信，留给以后慢慢写。'}</p>
          </div>
          <div className="growing-authorship">
            <Link to={'/young-photographers?photographer=' + encodeURIComponent(child.id)}>
              {own && <Print photo={own} />}
              <span>
                看{child.name}拍的照片 <ArrowUpRight size={17} aria-hidden="true" />
              </span>
            </Link>
            {handmade.map((photo) => (
              <Link key={photo.id} to={'/albums/' + photo.albumId}>
                {child.name}的作品《{photo.title}》<small>摄影 / {photographerName(photo)}</small>
              </Link>
            ))}
          </div>
        </div>
      </section>
      {openId && related.some((photo) => photo.id === openId) && (
        <PhotoViewer photos={related} initialId={openId} onClose={() => setOpenId(null)} />
      )}
    </ArchiveScene>
  )
}
