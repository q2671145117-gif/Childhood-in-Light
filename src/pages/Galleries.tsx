import { useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { ChevronDown, Focus, Layers3, LayoutGrid, List, Maximize2 } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { children, getChild, photographerName, photos, teacherGroups, teacherPhotos, themes, type Photo } from '../data'
import { openPhotoViewer, PhotoGallery, PhotoViewer, type GalleryLayout } from '../components/PhotoGallery'
import { useScrollScene } from '../motion/useScrollScene'
import { galleryOptics } from '../motion/journey'
import { Atmosphere } from '../components/Atmosphere'
import './exhibition.css'

function useCollectionFilters() {
  const [params, setParams] = useSearchParams()
  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { preventScrollReset: true })
  }
  function clearFilters() {
    const next = new URLSearchParams()
    const view = params.get('view')
    if (view === 'list' || view === 'grid') next.set('view', view)
    setParams(next, { preventScrollReset: true })
  }
  const view = params.get('view')
  const layout: GalleryLayout = view === 'list' || view === 'grid' ? view : 'depth'
  return { params, layout, setFilter, clearFilters }
}

function FilterSelect({ label, allLabel, value, options, change }: {
  label: string; allLabel: string; value: string
  options: { value: string; label: string }[]
  change: (value: string) => void
}) {
  return <label className="exhibit-select">
    <span>{label}</span>
    <span className="exhibit-select-input">
      <select value={value} onChange={event => change(event.target.value)}>
        <option value="">{allLabel}</option>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <ChevronDown size={14} aria-hidden="true"/>
    </span>
  </label>
}

function Exposure({ photo, young, works }: { photo: Photo; young: boolean; works: Photo[] }) {
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState(true)
  const lens = useRef<HTMLDivElement>(null)
  const creator = photo.creatorId && getChild(photo.creatorId)
  // The detail is a second, enlarged exposure. The entire original remains visible beside it.
  function aim(event: PointerEvent<HTMLButtonElement>) {
    if (!young || !detail || !lens.current || event.pointerType !== 'mouse') return
    const rect = event.currentTarget.getBoundingClientRect()
    lens.current.style.backgroundPosition = `${100 * (event.clientX - rect.left) / rect.width}% ${100 * (event.clientY - rect.top) / rect.height}%`
  }
  return <figure className="exhibit-exposure" style={{'--print-ratio': photo.width / photo.height} as CSSProperties} data-portrait={photo.height > photo.width || undefined}>
    <div className="exhibit-image-plane">
      <button className="exhibit-original" type="button" aria-label={`放大查看《${photo.title}》`}
        onClick={event => openPhotoViewer(event.currentTarget, () => setOpen(true), true)}
        onPointerMove={aim} onPointerLeave={() => lens.current?.style.removeProperty('background-position')}>
        <img data-photo-transition={photo.id} src={photo.src} srcSet={photo.srcSet}
          sizes="(max-width:720px) 94vw, 59vw" width={photo.width} height={photo.height} alt={photo.alt} fetchPriority="high"/>
        {photo.focusSrc && <span aria-hidden="true" className="exhibit-recede" style={{
          backgroundImage: `url("${photo.focusSrc}")`,
        }}/>}
        {photo.focusSrc && <span className="exhibit-develop" aria-hidden="true" style={{backgroundImage: `url("${photo.focusSrc}")`}}/>}
        <span className="exhibit-expand" aria-hidden="true"><Maximize2 size={16}/></span>
      </button>
      {young && <div className="exhibit-lens-carriage" data-open={detail} aria-hidden="true">
        <div className="exhibit-lens" ref={lens} style={{backgroundImage: `url("${photo.src}")`}}/>
      </div>}
    </div>
    <figcaption>
      <div><strong>{photo.title}</strong><span>{photographerName(photo)} 摄{creator && ` · 作品创作 ${creator.name}`}</span></div>
      {young && <button className="exhibit-inspect" type="button" aria-pressed={detail} onClick={() => setDetail(value => !value)}>
        <Focus size={15} aria-hidden="true"/>观察细节
      </button>}
      <time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time>
    </figcaption>
    {open && <PhotoViewer photos={works} initialId={photo.id} onClose={() => setOpen(false)}/>}
  </figure>
}

function ViewSelector({ layout, change }: { layout: GalleryLayout; change: (view: GalleryLayout) => void }) {
  const modes = [
    { key: 'depth', name: '空间视图', icon: Layers3 },
    { key: 'grid', name: '网格视图', icon: LayoutGrid },
    { key: 'list', name: '列表视图', icon: List },
  ] as const
  return <div className="exhibit-views" role="group" aria-label="浏览方式">
    {modes.map(({ key, name, icon: Icon }) => <button type="button" key={key} aria-label={name} title={name}
      aria-pressed={layout === key} onClick={() => change(key)}><Icon size={18} aria-hidden="true"/></button>)}
  </div>
}

function Exhibition({ young = false, layout, works, filters, filtered, clear, setLayout }: {
  young?: boolean; layout: GalleryLayout; works: Photo[]; filters: ReactNode; filtered: boolean
  clear: () => void; setLayout: (layout: GalleryLayout) => void
}) {
  const section = useRef<HTMLElement>(null)
  const room = useRef<HTMLElement>(null)
  const footsteps = useRef(0)
  const kind = young ? 'young' : 'teacher'
  const field = galleryOptics.roomColors[kind]
  const hanging = works.map(photo => photo.id).join('/')
  const moods = useMemo(() => hanging.split('/').slice(0, 12).map(id => {
    const colors = galleryOptics.galleryColors[id]
    return colors ? { background: field.background, blob1: colors[0], blob2: colors[1] } : field
  }), [hanging, field])
  useScrollScene(room, (scope, { ScrollTrigger }) => {
    ScrollTrigger.create({
      trigger: scope, start: 'top top', end: 'bottom bottom',
      onUpdate: trigger => { footsteps.current = trigger.progress },
      onRefresh: trigger => { footsteps.current = trigger.progress },
    })
  }, [hanging, layout])
  const cover = layout === 'depth' && !filtered ? works[0] : undefined
  const ambient = works[0]?.ambientSrc
  const title = young ? '小小摄影师' : '周老师的镜头'
  useScrollScene(section, (scope, {gsap, compact}) => {
    if (!cover) return
    const photography = gsap.timeline({
      defaults: { ease: 'sine.inOut' },
      scrollTrigger: {
        trigger: scope, start: 'top 34%', end: 'bottom 8%', scrub: compact ? .24 : .55,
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
  }, [cover?.id, young])
  return <article ref={room} className={`exhibit ${young ? 'exhibit-young' : 'exhibit-teacher'}`} data-mode={layout} style={{
    '--exhibit-light': ambient ? `url("${ambient}")` : 'none',
  } as CSSProperties}>
    <Atmosphere mood={field} moods={moods} progress={footsteps} className="exhibit-atmosphere"/>
    <div className="exhibit-air" aria-hidden="true"/>
    <header className="exhibit-intro">
      <h1>{title}</h1>
      <p>{young ? '把相机交给孩子。镜头离地近一点，世界就大一点。' : '拍下孩子，也拍下他们亲手做出的世界。'}</p>
    </header>
    <section id="works" tabIndex={-1} className="exhibit-index" aria-label={young ? '孩子拍摄的作品' : '教师摄影作品'}>
      <div className="exhibit-tools">
        {filters}
        <div className="exhibit-result">
          <span role="status">{works.length} 幅作品</span>
          {filtered && <button type="button" onClick={clear}>清除筛选</button>}
        </div>
        <ViewSelector layout={layout} change={setLayout}/>
      </div>
      {cover && <section ref={section} className="exhibit-prologue" aria-label="开场作品">
        <div className="exhibit-echo" aria-hidden="true" style={works[1]?.focusSrc ? {
          backgroundImage: `url("${works[1].focusSrc}")`,
        } : undefined}/>
        <Exposure key={cover.id} photo={cover} works={works} young={young}/>
      </section>}
      {works.length ? <PhotoGallery photos={cover ? works.slice(1) : works} viewerPhotos={works}
        layout={layout} kind={kind}/>
        : <p className="photo-empty">这个筛选组合还没有作品。可以更换条件，或清除筛选查看全部照片。</p>}
    </section>
  </article>
}

export function TeacherPage() {
  const { params, layout, setFilter, clearFilters } = useCollectionFilters()
  const theme = params.get('theme') || ''
  const group = params.get('group') || ''
  const selectedGroup = teacherGroups.find(item => item.id === group)
  const works = group && !selectedGroup ? [] : teacherPhotos(selectedGroup?.id)
  const visible = works.filter(photo => !theme || photo.theme === theme)
  const opening = visible.find(photo => photo.id === 'window') ?? visible[0]
  const ordered = layout !== 'depth' || !opening ? visible : [opening, ...visible.filter(photo => photo !== opening)]
  return <Exhibition works={ordered} layout={layout} setLayout={view => setFilter('view', view === 'depth' ? '' : view)} filtered={Boolean(group || theme)} clear={clearFilters} filters={<>
    <div className="exhibit-groups" role="group" aria-label="按作品类别筛选">
      {[{id:'', label:'全部作品'}, ...teacherGroups].map(item =>
        <button type="button" key={item.id} aria-pressed={group === item.id} onClick={() => setFilter('group', item.id)}>{item.label}</button>)}
    </div>
    <FilterSelect label="作品主题" allLabel="全部主题" value={theme} options={themes.map(value => ({value,label:value}))} change={value => setFilter('theme', value)}/>

  </>}/>
}

export function YoungPage() {
  const { params, layout, setFilter, clearFilters } = useCollectionFilters()
  const childPhotos = photos.filter(photo => photo.photographerType === 'child')
  const photographer = params.get('photographer') || ''
  const date = params.get('date') || ''
  const theme = params.get('theme') || ''
  const dates = [...new Set(childPhotos.map(photo => photo.takenAt))].sort().reverse()
  const childThemes = [...new Set(childPhotos.map(photo => photo.theme))]
  const visible = childPhotos.filter(photo => (!photographer || photo.photographerId === photographer) && (!date || photo.takenAt === date) && (!theme || photo.theme === theme))
  return <Exhibition young works={visible} layout={layout} setLayout={view => setFilter('view', view === 'depth' ? '' : view)} filtered={Boolean(photographer || date || theme)} clear={clearFilters} filters={
    <div className="exhibit-selects" role="group" aria-label="筛选孩子的摄影作品">
      <FilterSelect label="小摄影师" allLabel="全部孩子" value={photographer} options={children.filter(child => childPhotos.some(photo => photo.photographerId === child.id)).map(child => ({value:child.id,label:child.name}))} change={value => setFilter('photographer', value)}/>
      <FilterSelect label="拍摄日期" allLabel="全部日期" value={date} options={dates.map(value => ({value,label:value.replaceAll('-', '.')}))} change={value => setFilter('date', value)}/>
      <FilterSelect label="作品主题" allLabel="全部主题" value={theme} options={childThemes.map(value => ({value,label:value}))} change={value => setFilter('theme', value)}/>
    </div>}/>
}
