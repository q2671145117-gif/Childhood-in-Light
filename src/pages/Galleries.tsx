import { PagePrints } from '../components/PagePresentation'
import { pageColors, readableInk } from '../../supabase/functions/_shared/presentation'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Focus, Layers3, LayoutGrid, List, Maximize2, SlidersHorizontal } from 'lucide-react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { getChild, photographerName, photos, siteAppearance, pageSettings, teacherGroups, type Photo } from '../data'
import { openPhotoViewer, PhotoGallery, PhotoViewer, useRestorePhotoViewer, type GalleryLayout } from '../components/PhotoGallery'
import { useScrollScene } from '../motion/useScrollScene'
import { galleryOptics } from '../motion/journey'
import { Atmosphere } from '../components/Atmosphere'
import { filterGallery, filterKeys, galleryMetadata, optionsForGallery, readGalleryFilters, type Option } from './galleryFilters'
import './exhibition.css'

const modes = [
  { key: 'depth', name: '空间视图', label: '空间', icon: Layers3 },
  { key: 'grid', name: '网格视图', label: '网格', icon: LayoutGrid },
  { key: 'list', name: '列表视图', label: '列表', icon: List },
] as const

const sorts = [
  { value: 'latest', label: '最新拍摄' },
  { value: 'oldest', label: '最早拍摄' },
  { value: 'featured', label: '精选优先' },
]

const entryViews = new Map<string, GalleryLayout>()
const lowDataKey = 'childhood-gallery-low-data'
type Connection = EventTarget & { saveData?: boolean }

function stored(key: string) {
  try { return window.localStorage.getItem(key) }
  catch { return null }
}

function store(key: string, value: string) {
  try { window.localStorage.setItem(key, value) }
  catch { /* Browsing mode still works when browser storage is unavailable. */ }
}

function galleryView(value: string | null): value is GalleryLayout {
  return value === 'depth' || value === 'grid' || value === 'list'
}

function useCollectionControls(kind: 'young' | 'teacher') {
  const [params] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const storageKey = 'childhood-gallery-mode-' + kind
  const entryKey = kind + ':' + location.key
  const requested = params.get('view')
  const saved = entryViews.get(entryKey) ?? stored(storageKey)
  const defaultMode=pageSettings[kind]?.mode ?? siteAppearance.mode ?? 'depth'
  const layout = galleryView(requested) ? requested : galleryView(saved) ? saved : galleryView(defaultMode) ? defaultMode : 'depth'
  useLayoutEffect(() => {
    entryViews.set(entryKey, layout)
    if (entryViews.size > 100) entryViews.delete(entryViews.keys().next().value as string)
  }, [entryKey, layout])

  function update(values: Record<string, string>, resetPage = true) {
    // The route can still be displaying a prior entry during a transition.
    const next = new URLSearchParams(window.location.search)
    const current = next.toString()
    if (resetPage) next.delete('page')
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    const query = next.toString()
    if (query !== current) navigate({ pathname: location.pathname, search: query ? '?' + query : '', hash: location.hash }, { preventScrollReset: true })
  }

  function setFilter(key: string, value: string) {
    if (key === 'date' && value) update({ date: value, after: '', before: '' })
    else if ((key === 'after' || key === 'before') && value) update({ [key]: value, date: '' })
    else if (key === 'category') update({ category: value, group: '' })
    else if (key === 'group') update({ group: value, category: '' })
    else update({ [key]: value })
  }

  function setLayout(value: GalleryLayout) {
    store(storageKey, value)
    if (value !== layout) update({ view: value })
  }

  return {
    params, layout, setLayout, setFilter,
    setPage: (page: number) => update({ page: page > 1 ? String(page) : '' }, false),
    clearFilters: () => update(Object.fromEntries(filterKeys.map(key => [key, '']))),
  }
}

function useEconomy() {
  const connection = (navigator as Navigator & { connection?: Connection }).connection
  const [preference, setPreference] = useState(() => stored(lowDataKey))
  const [saveData, setSaveData] = useState(connection?.saveData === true)
  useEffect(() => {
    function sync() { setSaveData(connection?.saveData === true) }
    connection?.addEventListener('change', sync)
    return () => connection?.removeEventListener('change', sync)
  }, [connection])
  const economy = preference === null ? saveData : preference === 'on'
  function toggle() {
    const value = economy ? 'off' : 'on'
    store(lowDataKey, value)
    setPreference(value)
  }
  return { economy, toggle }
}

function FilterSelect({ label, allLabel, value, options, change }: {
  label: string; allLabel: string; value: string
  options: Option[]
  change: (value: string) => void
}) {
  return <label className="exhibit-select">
    <span>{label}</span>
    <span className="exhibit-select-input">
      <select aria-label={label} value={value} onChange={event => change(event.target.value)}>
        {allLabel && <option value="">{allLabel}</option>}
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <ChevronDown size={14} aria-hidden="true"/>
    </span>
  </label>
}

function Exposure({ photo, young, works, economy }: { photo: Photo; young: boolean; works: Photo[]; economy: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState(true)
  const lens = useRef<HTMLDivElement>(null)
  const creator = photo.creatorId && getChild(photo.creatorId)
  const historyScope = young ? 'cover-young' : 'cover-teacher'
  useRestorePhotoViewer(historyScope, id => {
    if (works.some(work => work.id === id)) setOpenId(id)
  })
  // The detail is a second, enlarged exposure. The entire original remains visible beside it.
  function aim(event: PointerEvent<HTMLButtonElement>) {
    if (!young || !detail || !lens.current || event.pointerType !== 'mouse') return
    const rect = event.currentTarget.getBoundingClientRect()
    lens.current.style.backgroundPosition = `${100 * (event.clientX - rect.left) / rect.width}% ${100 * (event.clientY - rect.top) / rect.height}%`
  }
  return <figure className="exhibit-exposure" style={{'--print-ratio': photo.width / photo.height} as CSSProperties} data-portrait={photo.height > photo.width || undefined}>
    <div className="exhibit-image-plane">
      <button className="exhibit-original" type="button" aria-label={`放大查看《${photo.title}》`}
        onClick={event => openPhotoViewer(event.currentTarget, () => setOpenId(photo.id), !economy)}
        onPointerMove={aim} onPointerLeave={() => lens.current?.style.removeProperty('background-position')}>
        <img data-photo-transition={photo.id} src={economy ? photo.thumbSrc ?? photo.src : photo.src} srcSet={economy && photo.thumbSrc ? undefined : photo.srcSet}
          sizes={economy ? "240px" : "(max-width:740px) 88vw, 57vw"} width={photo.width} height={photo.height} alt={photo.alt} fetchPriority="high"/>
        {!economy && photo.focusSrc && <span aria-hidden="true" className="exhibit-recede" style={{
          backgroundImage: `url("${photo.focusSrc}")`,
        }}/>}
        {!economy && photo.focusSrc && <span className="exhibit-develop" aria-hidden="true" style={{backgroundImage: `url("${photo.focusSrc}")`}}/>}
        <span className="exhibit-expand" aria-hidden="true"><Maximize2 size={16}/></span>
      </button>
      {young && !economy && <div className="exhibit-lens-carriage" data-open={detail} aria-hidden="true">
        <div className="exhibit-lens" ref={lens} style={{backgroundImage: `url("${photo.src}")`}}/>
      </div>}
    </div>
    <figcaption>
      <div><strong>{photo.title}</strong><span>{photographerName(photo)} 摄{creator && ` · 作品创作 ${creator.name}`}</span></div>
      {young && !economy && <button className="exhibit-inspect" type="button" aria-pressed={detail} onClick={() => setDetail(value => !value)}>
        <Focus size={15} aria-hidden="true"/>观察细节
      </button>}
      <time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time>
    </figcaption>
    {openId && works.some(work => work.id === openId) && <PhotoViewer photos={works} initialId={openId}
      historyScope={historyScope} onClose={() => setOpenId(null)}/>}
  </figure>
}

function ViewSelector({ layout, change }: { layout: GalleryLayout; change: (view: GalleryLayout) => void }) {
  return <div className="exhibit-views" role="group" aria-label="浏览方式">
    {modes.map(({ key, name, label, icon: Icon }) => <button type="button" key={key} aria-label={name} title={name}
      aria-pressed={layout === key} onClick={() => change(key)}><Icon size={17} strokeWidth={1.5} aria-hidden="true"/><span>{label}</span></button>)}
  </div>
}

function ExhibitFilters({ young, works, options, controls, clear, economy, toggleEconomy, showNumber, invalidRange }: {
  young: boolean; works: Photo[]; options: ReturnType<typeof optionsForGallery>; controls: ReturnType<typeof useCollectionControls>
  clear: () => void; economy: boolean; toggleEconomy: () => void; showNumber: number; invalidRange: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const tools = useRef<HTMLDivElement>(null)
  const { params, layout, setFilter, setLayout } = controls
  const values = readGalleryFilters(params)
  const activeCount = Object.values(values).filter(Boolean).length
  const sort = sorts.some(item => item.value === params.get('sort')) ? params.get('sort')! : 'latest'
  function closePanel() {
    setExpanded(false)
    button.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!expanded) return
    function outside(event: globalThis.PointerEvent) {
      if (event.target instanceof Node && !tools.current?.contains(event.target)) setExpanded(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !tools.current?.contains(document.activeElement)) return
      closePanel()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [expanded])

  const theme = <FilterSelect label="作品主题" allLabel="全部主题" value={values.theme}
    options={options.themes} change={value => setFilter('theme', value)}/>
  const date = <FilterSelect label="拍摄日期" allLabel="全部日期" value={values.date}
    options={options.dates} change={value => setFilter('date', value)}/>
  const photographer = <FilterSelect label={young ? '小摄影师' : '摄影者'} allLabel="全部摄影者" value={values.photographer}
    options={options.photographers} change={value => setFilter('photographer', value)}/>
  return <div className="exhibit-tools" ref={tools}>
    {!young && <div className="exhibit-groups" role="group" aria-label="按作品类别筛选">
      {[{id: '', label: '全部作品'}, ...teacherGroups].map(({id, label}) =>
        <button type="button" key={id} aria-pressed={values.group === id && !values.category}
          onClick={() => setFilter('group', id)}>{label}</button>)}
    </div>}
    <div className="exhibit-tool-line">
      <div className="exhibit-quick">
        {young && photographer}{young && date}{theme}
      </div>
      <div className="exhibit-options">
        <button ref={button} type="button" className="exhibit-filter-toggle" aria-expanded={expanded} aria-controls="exhibit-filters"
          onClick={() => setExpanded(value => !value)}>
          <SlidersHorizontal size={16} strokeWidth={1.5} aria-hidden="true"/>筛选{activeCount > 0 && <span className="exhibit-filter-count">{activeCount}</span>}
        </button>
        <FilterSelect label="排序" allLabel="" value={sort} options={sorts} change={value => setFilter('sort', value)}/>
      </div>
      <ViewSelector layout={layout} change={setLayout}/>
    </div>
    <div className="exhibit-result">
      <span role="status">{works.length} 幅作品{showNumber < works.length && ` · 本页 ${showNumber} 幅`}</span>
      {activeCount > 0 && <button type="button" onClick={clear}>清除筛选</button>}
    </div>
    <div className="exhibit-filter-panel" role="region" aria-label="展厅筛选" hidden={!expanded} id="exhibit-filters">
      <form className="exhibit-search" role="search" aria-label="在当前展厅查找"
        onSubmit={event => {
          event.preventDefault()
          setFilter('q', String(new FormData(event.currentTarget).get('q') ?? '').trim().slice(0, 120))
          closePanel()
        }}>
        <label>查找作品<input key={values.q} name="q" type="search" maxLength={120} defaultValue={values.q} placeholder="标题、活动或摄影者"/></label>
        <button type="submit">查找</button>
      </form>
      <div className="exhibit-panel-grid">
        {!young && photographer}{!young && date}
        {young && <div className="exhibit-compact-filter">{photographer}</div>}
        {young && <div className="exhibit-compact-filter">{date}</div>}
        <div className="exhibit-compact-filter">{theme}</div>
        <FilterSelect label="活动" allLabel="全部活动" value={values.activity} options={options.activities} change={value => setFilter('activity', value)}/>
        <FilterSelect label="摄影分类" allLabel="全部分类" value={values.category} options={options.categories} change={value => setFilter('category', value)}/>
        {options.subjects.length > 0 && <FilterSelect label="出镜人物" allLabel="全部获授权人物" value={values.subject}
          options={options.subjects} change={value => setFilter('subject', value)}/>}
        <fieldset className="exhibit-range">
          <legend>拍摄日期范围</legend>
          <label>从<input type="date" aria-invalid={invalidRange || undefined} value={values.after}
            onChange={event => setFilter('after', event.currentTarget.value)}/></label>
          <label>至<input type="date" aria-invalid={invalidRange || undefined} value={values.before}
            onChange={event => setFilter('before', event.currentTarget.value)}/></label>
        </fieldset>
      </div>
      <div className="exhibit-filter-footer">
        <label className="exhibit-economy"><input type="checkbox" checked={economy} onChange={toggleEconomy}/>低流量浏览</label>
        <button type="button" onClick={closePanel}>收起筛选</button>
      </div>
    </div>
  </div>
}

function Exhibition({ young = false }: { young?: boolean }) {
  const section = useRef<HTMLElement>(null)
  const index = useRef<HTMLElement>(null)
  const room = useRef<HTMLElement>(null)
  const footsteps = useRef(0)
  const kind = young ? 'young' : 'teacher'
  const config=pageSettings[kind]
  const controls = useCollectionControls(kind)
  const { params, layout } = controls
  const { economy, toggle } = useEconomy()
  const entries = useMemo(() => galleryMetadata(photos.filter(photo => photo.photographerType === (young ? 'child' : 'teacher'))), [photos, young])
  const options = useMemo(() => optionsForGallery(entries), [entries])
  const query = params.toString()
  const values = useMemo(() => readGalleryFilters(new URLSearchParams(query)), [query])
  const filtered = Object.values(values).some(Boolean)
  const sort = params.get('sort') ?? ''
  const works = useMemo(() => {
    const list=filterGallery(entries, values, sort)
    if(sort || !config?.featuredIds?.length) return list
    const index=new Map(config.featuredIds.map((id,i)=>[id,i]))
    return list.sort((a,b)=>(index.get(a.id)??Infinity)-(index.get(b.id)??Infinity))
  }, [entries, values, sort,config])
  const depth = layout === 'depth'
  const opening = depth && !sort && !filtered && (works.find(photo=>photo.id===config?.coverId) ?? works.find(photo => photo.galleryCover) ?? works[0])
  const ordered = opening ? [opening, ...works.filter(photo => photo !== opening)] : works
  const pageSize = depth ? 12 : 30
  const pageCount = Math.max(1, Math.ceil(works.length / pageSize))
  const number = params.get('page') ?? ''
  const page = /^\d+$/.test(number) ? Math.min(Math.max(1, Number(number)), pageCount) : 1
  const current = ordered.slice((page - 1) * pageSize, page * pageSize)
  const pageIntent = useRef<number | null>(null)
  const invalidRange = Boolean(values.after && values.before && values.after > values.before)
  useLayoutEffect(() => {
    if (pageIntent.current !== page) return
    pageIntent.current = null
    index.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    index.current?.focus({ preventScroll: true })
  }, [page])

  const tones = pageColors(config, siteAppearance)
  const field = useMemo(() => ({ ...galleryOptics.roomColors[kind],
    ...(tones.background && { background: tones.background }),
  }), [kind, tones.background])
  const configured = !!(tones.background || tones.ink)
  const ink = readableInk(tones.background ?? (young ? '#eee9d5' : '#192d2b'), tones.ink ?? (young ? '#1b3830' : '#f9f1d7'))
  const hanging = current.map(photo => photo.id).join('/')
  const moods = useMemo(() => hanging.split('/').slice(0, 12).map(id => {
    const colors = galleryOptics.galleryColors[id]
    return colors ? { background: field.background, blob1: colors[0], blob2: colors[1] } : field
  }), [hanging, field])
  useScrollScene(room, (scope, { ScrollTrigger }) => {
    if (!depth || economy) return
    ScrollTrigger.create({
      trigger: scope, start: 'top top', end: 'bottom bottom',
      onUpdate: trigger => { footsteps.current = trigger.progress },
      onRefresh: trigger => { footsteps.current = trigger.progress },
    })
  }, [hanging, depth, economy])
  const cover = page === 1 ? opening || undefined : undefined
  const ambient = !economy ? current[0]?.ambientSrc : undefined
  const title = config?.title || (young ? '小小摄影师' : '周老师的镜头')
  useScrollScene(section, (scope, {gsap, compact}) => {
    if (!cover || economy) return
    const photography = gsap.timeline({
      defaults: { ease: 'sine.inOut' },
      scrollTrigger: {
        trigger: scope, start: 'top top', end: 'bottom 8%', scrub: compact ? .24 : .55,
      },
    })
    const soft = scope.querySelector('.exhibit-recede')
    photography.to('.exhibit-image-plane', {
      x: compact ? 2 : young ? -35 : 38,
      y: compact ? 9 : 38, scale: compact ? .98 : .923,
    }, 0).to('.exhibit-echo', {
      xPercent: compact ? -2 : young ? 13 : -13, yPercent: compact ? 7 : -14,
      scale: compact ? 1.04 : 1.17, opacity: .30,
    }, 0)
    if (young) photography.to('.exhibit-lens-carriage', { xPercent: compact ? 7 : 18, yPercent: 14, scale: .82 }, .06)
    if (soft) photography.to(soft, { opacity: .61 }, .13)
  }, [cover?.id, young, economy])
  return <article ref={room} className={`exhibit ${young ? 'exhibit-young' : 'exhibit-teacher'}`} data-mode={layout} data-custom-palette={configured || undefined} style={{
    ...(tones.background && { '--room': tones.background }),
    ...(configured && { '--text': ink, '--caption': ink, '--signal': ink, '--trim': 'color-mix(in srgb, currentColor 32%, transparent)' }),
    ...(tones.background && { '--exhibit-color-scheme': readableInk(tones.background, '#ffffff') === '#ffffff' ? 'dark' : 'light' }),
    '--exhibit-light': ambient ? `url("${ambient}")` : 'none',
  } as CSSProperties}>
    {depth && !economy && <Atmosphere mood={field} moods={moods} progress={footsteps} className="exhibit-atmosphere"/>}
    <div className="exhibit-air" aria-hidden="true"/>
    <div className="exhibit-spread" data-leading={Boolean(cover) || undefined}>
      <header className="exhibit-intro">
        <h1>{title}</h1>
        <p>{config?.intro || (young ? '把相机交给孩子。镜头离地近一点，世界就大一点。' : '拍下孩子，也拍下他们亲手做出的世界。')}</p>
      </header>
      {cover && <section ref={section} className="exhibit-prologue" aria-label="开场作品">
        <div className="exhibit-echo" aria-hidden="true" style={!economy && current[1]?.focusSrc ? {
          backgroundImage: `url("${current[1].focusSrc}")`,
        } : undefined}/>
        <Exposure key={cover.id} photo={cover} works={ordered} young={young} economy={economy}/>
      </section>}
    </div>
    <section id="works" ref={index} tabIndex={-1} className="exhibit-index" aria-label={young ? '孩子拍摄的作品' : '教师摄影作品'}>
      <ExhibitFilters young={young} works={works} options={options} controls={controls} clear={controls.clearFilters}
        showNumber={current.length} economy={economy} toggleEconomy={toggle} invalidRange={invalidRange}/>
      {!depth && (config?.coverId || config?.featuredIds?.length) && !filtered && <PagePrints page={kind}/>}
      {works.length ? <PhotoGallery photos={cover ? current.slice(1) : current} viewerPhotos={ordered}
        layout={layout} kind={kind} economy={economy}/>
        : <p className="photo-empty">{invalidRange ? '开始日期须早于或等于结束日期。' : '没有符合当前条件的作品。可以更换条件或清除筛选。'}</p>}
      {pageCount > 1 && <nav className="exhibit-pages" aria-label="作品分页">
        <button type="button" disabled={page <= 1} onClick={() => { pageIntent.current = page - 1; controls.setPage(page - 1) }}><ChevronLeft size={17} aria-hidden="true"/>上一页</button>
        <span>第 {page} / {pageCount} 页</span>
        <button type="button" disabled={page >= pageCount} onClick={() => { pageIntent.current = page + 1; controls.setPage(page + 1) }}>下一页<ChevronRight size={17} aria-hidden="true"/></button>
      </nav>}
    </section>
  </article>
}

export function TeacherPage() {
  return <Exhibition key="teacher"/>
}

export function YoungPage() {
  return <Exhibition key="young" young/>
}
