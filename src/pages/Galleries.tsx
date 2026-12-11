import { gallerySubtitles, pageColors, pageNames, readableInk } from '../../supabase/functions/_shared/presentation'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ChevronDown, Layers3, LayoutGrid, List, SlidersHorizontal } from 'lucide-react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { photos, siteAppearance, pageSettings, teacherGroups, type Photo } from '../data'
import { openPhotoViewer, PhotoGallery, PhotoViewer, useRestorePhotoViewer, type GalleryLayout } from '../components/PhotoGallery'
import StickyOpening from './gallery-art/StickyOpening'
import TeacherFormations from './gallery-art/TeacherFormations'
import ChildDepthWall from './gallery-art/ChildDepthWall'
import { openingPhotos } from './gallery-art/openingPhotos'
import { useContinuousGallery } from './gallery-art/useContinuousGallery'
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

  function update(values: Record<string, string>) {
    // The route can still be displaying a prior entry during a transition.
    const next = new URLSearchParams(window.location.search)
    const current = next.toString()
    next.delete('page')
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

function ViewSelector({ layout, change }: { layout: GalleryLayout; change: (view: GalleryLayout) => void }) {
  return <div className="exhibit-views" role="group" aria-label="浏览方式">
    {modes.map(({ key, name, label, icon: Icon }) => <button type="button" key={key} aria-label={name} title={name}
      aria-pressed={layout === key} onClick={() => change(key)}><Icon size={17} strokeWidth={1.5} aria-hidden="true"/><span>{label}</span></button>)}
  </div>
}

function ExhibitFilters({ young, total, options, controls, changeLayout, economy, toggleEconomy, invalidRange }: {
  young: boolean; total: number; options: ReturnType<typeof optionsForGallery>; controls: ReturnType<typeof useCollectionControls>
  changeLayout: (layout: GalleryLayout) => void; economy: boolean; toggleEconomy: () => void; invalidRange: boolean
}) {
  const { params, layout, setFilter } = controls
  const values = readGalleryFilters(params)
  const activeCount = Object.values(values).filter(Boolean).length
  const [expanded, setExpanded] = useState(() => activeCount > 0)
  const button = useRef<HTMLButtonElement>(null)
  const sort = sorts.some(item => item.value === params.get('sort')) ? params.get('sort')! : 'latest'
  function close() {
    setExpanded(false)
    button.current?.focus({ preventScroll: true })
  }
  return <div className="exhibit-tools" onKeyDown={event => {
    if (event.key === 'Escape' && expanded) { event.preventDefault(); close() }
  }}>
    <div className="exhibit-tool-line">
      <button type="button" ref={button} className="exhibit-filter-toggle" aria-expanded={expanded} aria-controls="exhibit-filters"
        onClick={() => setExpanded(value => !value)}>
        <SlidersHorizontal size={16} strokeWidth={1.5} aria-hidden="true"/>查找与筛选{activeCount > 0 && <span>{activeCount}</span>}
      </button>
      <ViewSelector layout={layout} change={changeLayout}/>
    </div>
    <div className="exhibit-filter-panel" id="exhibit-filters" role="region" aria-label="展厅筛选" hidden={!expanded}>
      <form className="exhibit-search" role="search" aria-label="在当前展厅查找" onSubmit={event => {
        event.preventDefault()
        setFilter('q', String(new FormData(event.currentTarget).get('q') ?? '').trim().slice(0, 120))
      }}>
        <label>查找作品<input key={values.q} name="q" type="search" maxLength={120} defaultValue={values.q} placeholder="标题、活动或摄影者"/></label>
        <button type="submit">查找</button>
      </form>
      {!young && <div className="exhibit-groups" role="group" aria-label="按作品类别筛选">
        {[{id: '', label: '全部作品'}, ...teacherGroups].map(({id, label}) => <button type="button" key={id}
          aria-pressed={values.group === id && !values.category} onClick={() => setFilter('group', id)}>{label}</button>)}
      </div>}
      <div className="exhibit-panel-grid">
        <FilterSelect label="排序" allLabel="" value={sort} options={sorts} change={value => setFilter('sort', value)}/>
        <FilterSelect label="作品主题" allLabel="全部主题" value={values.theme} options={options.themes} change={value => setFilter('theme', value)}/>
        <FilterSelect label="拍摄日期" allLabel="全部日期" value={values.date} options={options.dates} change={value => setFilter('date', value)}/>
        <FilterSelect label={young ? '小摄影师' : '摄影者'} allLabel="全部摄影者" value={values.photographer}
          options={options.photographers} change={value => setFilter('photographer', value)}/>
        <FilterSelect label="活动" allLabel="全部活动" value={values.activity} options={options.activities} change={value => setFilter('activity', value)}/>
        <FilterSelect label="摄影分类" allLabel="全部分类" value={values.category} options={options.categories} change={value => setFilter('category', value)}/>
        {options.subjects.length > 0 && <FilterSelect label="出镜人物" allLabel="全部获授权人物" value={values.subject}
          options={options.subjects} change={value => setFilter('subject', value)}/>}
        <fieldset className="exhibit-range"><legend>拍摄日期范围</legend>
          <label>从<input type="date" aria-invalid={invalidRange || undefined} value={values.after} onChange={event => setFilter('after', event.currentTarget.value)}/></label>
          <label>至<input type="date" aria-invalid={invalidRange || undefined} value={values.before} onChange={event => setFilter('before', event.currentTarget.value)}/></label>
        </fieldset>
      </div>
      <div className="exhibit-filter-footer">
        <label className="exhibit-economy"><input type="checkbox" checked={economy} onChange={toggleEconomy}/>低流量浏览</label>
        <button type="button" onClick={close}>收起筛选</button>
      </div>
    </div>
    <div className="exhibit-result" data-visible={expanded || activeCount > 0 || undefined}>
      <span role="status">{total} 幅作品</span>
      {activeCount > 0 && <button type="button" onClick={controls.clearFilters}>清除筛选</button>}
    </div>
  </div>
}

function Exhibition({ young = false }: { young?: boolean }) {
  const kind = young ? 'young' : 'teacher'
  const config = pageSettings[kind]
  const controls = useCollectionControls(kind)
  const { params, layout } = controls
  const { economy, toggle } = useEconomy()
  const entries = useMemo(() => galleryMetadata(photos.filter(photo => photo.photographerType === (young ? 'child' : 'teacher'))), [photos, young])
  const options = useMemo(() => optionsForGallery(entries), [entries])
  const query = params.toString()
  const values = useMemo(() => readGalleryFilters(new URLSearchParams(query)), [query])
  const sort = params.get('sort') ?? ''
  const curated = useMemo(() => openingPhotos(entries.map(entry => entry.photo), config), [entries, config])
  const works = useMemo(() => {
    const list = filterGallery(entries, values, sort)
    if (sort || !config?.featuredIds?.length) return list
    const ordered = new Set([config.coverId, ...config.featuredIds].filter(Boolean))
    const rank = new Map(Array.from(ordered, (id, order) => [id, order]))
    return list.sort((a, b) => (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size))
  }, [entries, values, sort, config])
  const depth = layout === 'depth'
  const { visible, hasMore, sentinelRef, loadMore } = useContinuousGallery(works, depth ? 18 : 30, layout)
  const index = useRef<HTMLElement>(null)
  const modeIntent = useRef<GalleryLayout | null>(null)
  const [directLookup, setDirectLookup] = useState(() => Object.values(values).some(Boolean) || !!sort)
  const opening = depth && !directLookup
  const [viewing, setViewing] = useState<{id: string; selection: boolean} | null>(null)
  const artScope = 'art-' + kind
  useRestorePhotoViewer(artScope, id => {
    if (works.some(photo => photo.id === id)) setViewing({ id, selection: false })
  })
  useRestorePhotoViewer(artScope + '-opening', id => {
    if (curated.some(photo => photo.id === id)) setViewing({ id, selection: true })
  })
  function openWork(photo: Photo, trigger: HTMLButtonElement, selection = false) {
    openPhotoViewer(trigger, () => setViewing({ id: photo.id, selection }), !economy)
  }
  function changeLayout(value: GalleryLayout) {
    if (value === layout) return
    modeIntent.current = value
    if (value === 'depth') setDirectLookup(Object.values(values).some(Boolean))
    controls.setLayout(value)
  }
  useLayoutEffect(() => {
    if (modeIntent.current !== layout) return
    modeIntent.current = null
    if (opening) window.scrollTo({ top: 0, behavior: 'instant' })
    else index.current?.scrollIntoView({ behavior: 'instant', block: 'start' })
  }, [layout, opening])
  const invalidRange = Boolean(values.after && values.before && values.after > values.before)
  const title = config?.title || pageNames[kind]
  const subtitle = config?.hideIntro ? undefined : config?.intro || gallerySubtitles[kind]
  const tones = pageColors(config, siteAppearance)
  const background = tones.background ?? (young ? '#f4f3ee' : '#1e211f')
  const ink = readableInk(background, tones.ink ?? (young ? '#282c27' : '#f5f4eb'))
  const wallProps = { photos: visible, economy, onOpen: openWork }
  const viewerPhotos = viewing?.selection ? curated : works
  return <article className={'exhibit exhibit-' + kind} data-mode={layout} style={{
    '--room': background, '--text': ink,
    '--exhibit-color-scheme': readableInk(background, '#ffffff') === '#ffffff' ? 'dark' : 'light',
  } as CSSProperties}>
    {opening ? <StickyOpening photos={curated} title={title} subtitle={subtitle}
      economy={economy} targetId="works" onOpen={(photo, trigger) => openWork(photo, trigger, true)}/>
      : <header className="exhibit-intro"><h1>{title}</h1></header>}
    <section id="works" ref={index} tabIndex={-1} className="exhibit-index" aria-label={young ? '孩子拍摄的作品' : '教师摄影作品'}>
      <ExhibitFilters young={young} total={works.length} options={options} controls={controls} changeLayout={changeLayout}
        economy={economy} toggleEconomy={toggle} invalidRange={invalidRange}/>
      {!works.length ? <p className="photo-empty">{invalidRange ? '开始日期须早于或等于结束日期。' :
        Object.values(values).some(Boolean) ? '没有符合当前条件的作品。可以更换条件或清除筛选。' : '展厅正在等待第一幅公开作品。'}</p>
        : depth ? young ? <ChildDepthWall {...wallProps}/> : <TeacherFormations {...wallProps}/>
        : <PhotoGallery photos={visible} viewerPhotos={works} layout={layout} kind={kind} economy={economy}/>}
      {hasMore && <div className="exhibit-load" ref={sentinelRef}><button type="button" onClick={loadMore}>加载更多作品</button></div>}
    </section>
    {viewing && viewerPhotos.some(photo => photo.id === viewing.id) && <PhotoViewer photos={viewerPhotos} initialId={viewing.id}
      historyScope={artScope + (viewing.selection ? '-opening' : '')} onClose={() => setViewing(null)}/>}
  </article>
}

export function TeacherPage() { return <Exhibition key="teacher"/> }
export function YoungPage() { return <Exhibition key="young" young/> }
