import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { ArrowDown, ChevronDown, Focus, LayoutGrid, List, Maximize2 } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { children, getChild, photographerName, photos, teacherGroups, teacherPhotos, themes, type Photo } from '../data'
import { openPhotoViewer, PhotoGallery, PhotoViewer } from '../components/PhotoGallery'
import { useScrollScene } from '../motion/useScrollScene'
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
    if (params.get('view') === 'list') next.set('view', 'list')
    setParams(next, { preventScrollReset: true })
  }
  return { params, setFilter, clearFilters }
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
        onClick={event => openPhotoViewer(event.currentTarget, () => setOpen(true))}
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

function Exhibition({ young = false, list = false, works, filters, filtered, clear }: {
  young?: boolean; list?: boolean; works: Photo[]; filters: ReactNode; filtered: boolean; clear: () => void
}) {
  const section = useRef<HTMLElement>(null)
  const cover = list || filtered ? undefined : works[0]
  const ambient = works[0]?.ambientSrc
  const title = young ? '小小摄影师' : '周老师的镜头'
  useScrollScene(section, (scope, {gsap, compact}) => {
    if (!cover) return
    const photography = gsap.timeline({
      defaults: { ease: 'sine.inOut' },
      scrollTrigger: {
        trigger: scope, start: 'top top', end: 'bottom 18%', scrub: compact ? .22 : .52,
      },
    })
    const soft = scope.querySelector('.exhibit-recede')
    photography.to('.exhibit-air', { yPercent: compact ? 3 : 7, scale: compact ? 1 : 1.065 }, 0)
    if (young) {
      photography.to('.exhibit-image-plane', { y: compact ? -8 : -28, scale: compact ? .99 : .968 }, 0)
        .to('.exhibit-lens-carriage', {
          xPercent: compact ? 9 : 22, yPercent: compact ? -5 : 15, scale: compact ? .88 : .76, opacity: .14,
        }, .08)
      if (soft) photography.to(soft, { opacity: .45 }, .11)
    } else {
      photography.to('.exhibit-image-plane', {
        x: compact ? 0 : 30, y: compact ? 5 : 23, scale: compact ? .98 : .938,
      }, 0)
        .to('.exhibit-intro', { y: compact ? -6 : -18 }, 0)
      if (soft) photography.to(soft, { opacity: .59 }, .1)
    }
  }, [cover?.id, young])
  return <article className={`exhibit ${young ? 'exhibit-young' : 'exhibit-teacher'}`} style={{
    '--exhibit-light': ambient ? `url("${ambient}")` : 'none',
  } as CSSProperties}>
    <section className="exhibit-prologue" ref={section} data-compact={!cover || undefined}>
      <div className="exhibit-air" aria-hidden="true"/>
      <div className="exhibit-stage">
        <header className="exhibit-intro">
          <h1>{title}</h1>
          {cover && <p>{young ? '“' + cover.story + '”' : '放慢脚步，和他们一起看。'}</p>}
        </header>
        {cover && <Exposure key={cover.id} photo={cover} works={works} young={young}/>}
        {cover && <a className="exhibit-continue" href="#works"><ArrowDown aria-hidden="true" size={16}/>作品索引</a>}
      </div>
    </section>
    <section id="works" tabIndex={-1} className="exhibit-index" aria-label={young ? '孩子拍摄的作品' : '教师摄影作品'}>
      <div className="exhibit-tools">
        {filters}
        <div className="exhibit-result"><span role="status">{works.length} 幅作品</span>
          {filtered && <button type="button" onClick={clear}>清除筛选</button>}
        </div>
      </div>
      {works.length ? <PhotoGallery photos={cover ? works.slice(1) : works} viewerPhotos={works}
        layout={list ? 'list' : young ? 'observations' : 'portfolio'}/>
        : <p className="photo-empty">这个筛选组合还没有作品。可以更换条件，或清除筛选查看全部照片。</p>}

    </section>
  </article>
}

export function TeacherPage() {
  const { params, setFilter, clearFilters } = useCollectionFilters()
  const theme = params.get('theme') || ''
  const group = params.get('group') || ''
  const list = params.get('view') === 'list'
  const selectedGroup = teacherGroups.find(item => item.id === group)
  const works = group && !selectedGroup ? [] : teacherPhotos(selectedGroup?.id)
  const visible = works.filter(photo => !theme || photo.theme === theme)
  const opening = visible.find(photo => photo.id === 'window') ?? visible[0]
  const ordered = list || !opening ? visible : [opening, ...visible.filter(photo => photo !== opening)]
  return <Exhibition works={ordered} list={list} filtered={Boolean(group || theme)} clear={clearFilters} filters={<>
    <div className="exhibit-groups" role="group" aria-label="按作品类别筛选">
      {[{id:'', label:'全部作品'}, ...teacherGroups].map(item =>
        <button type="button" key={item.id} aria-pressed={group === item.id} onClick={() => setFilter('group', item.id)}>{item.label}</button>)}
    </div>
    <FilterSelect label="作品主题" allLabel="全部主题" value={theme} options={themes.map(value => ({value,label:value}))} change={value => setFilter('theme', value)}/>
    <div className="exhibit-views" role="group" aria-label="浏览方式">
      <button type="button" aria-label="网格视图" aria-pressed={!list} onClick={() => setFilter('view','')}><LayoutGrid size={17}/></button>
      <button type="button" aria-label="列表视图" aria-pressed={list} onClick={() => setFilter('view','list')}><List size={19}/></button>
    </div>
  </>}/>
}

export function YoungPage() {
  const { params, setFilter, clearFilters } = useCollectionFilters()
  const childPhotos = photos.filter(photo => photo.photographerType === 'child')
  const photographer = params.get('photographer') || ''
  const date = params.get('date') || ''
  const theme = params.get('theme') || ''
  const dates = [...new Set(childPhotos.map(photo => photo.takenAt))].sort().reverse()
  const childThemes = [...new Set(childPhotos.map(photo => photo.theme))]
  const visible = childPhotos.filter(photo => (!photographer || photo.photographerId === photographer) && (!date || photo.takenAt === date) && (!theme || photo.theme === theme))
  return <Exhibition young works={visible} filtered={Boolean(photographer || date || theme)} clear={clearFilters} filters={
    <div className="exhibit-selects" role="group" aria-label="筛选孩子的摄影作品">
      <FilterSelect label="小摄影师" allLabel="全部孩子" value={photographer} options={children.filter(child => childPhotos.some(photo => photo.photographerId === child.id)).map(child => ({value:child.id,label:child.name}))} change={value => setFilter('photographer', value)}/>
      <FilterSelect label="拍摄日期" allLabel="全部日期" value={date} options={dates.map(value => ({value,label:value.replaceAll('-', '.')}))} change={value => setFilter('date', value)}/>
      <FilterSelect label="作品主题" allLabel="全部主题" value={theme} options={childThemes.map(value => ({value,label:value}))} change={value => setFilter('theme', value)}/>
    </div>}/>
}
