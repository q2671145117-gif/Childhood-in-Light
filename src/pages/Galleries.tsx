import { ChevronDown, LayoutGrid, List, RotateCcw } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { children, homeExhibits, photos, teacherGroups, teacherPhotos, themes, type Photo } from '../data'
import { PhotoGallery } from '../components/PhotoGallery'
import { InteriorScene } from '../components/InteriorScene'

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
  label: string
  allLabel: string
  value: string
  options: { value: string; label: string }[]
  change: (value: string) => void
}) {
  return <label className="collection-select">
    <span className="collection-select-label">{label}</span>
    <span className="collection-select-box">
      <select value={value} onChange={event => change(event.target.value)}>
        <option value="">{allLabel}</option>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <ChevronDown size={13} aria-hidden="true"/>
    </span>
  </label>
}

function Count({ total }: { total: number }) {
  return <span className="collection-count" role="status">{total} 幅作品</span>
}

function ClearFilters({ clear }: { clear: () => void }) {
  return <button type="button" className="collection-reset" onClick={clear}><RotateCcw size={13} aria-hidden="true" />清除筛选</button>
}

// Open the portfolio with a recent work outside the home programme and a different perspective.
// The list and the remainder of the wall retain the archive's capture-date ordering.
function hangingOrder(works: Photo[]) {
  const homeIds = new Set(homeExhibits(4).map(work => work.id))
  const lead = works.find(work => !homeIds.has(work.id)) ?? works[0]
  if (!lead) return []
  const companion = works.find(work => work.teacherGroup !== lead.teacherGroup && work.takenAt === lead.takenAt)
  const opening = companion ? [lead, companion] : [lead]
  return [...opening, ...works.filter(work => !opening.includes(work))]
}

export function TeacherPage() {
  const { params, setFilter, clearFilters } = useCollectionFilters()
  const theme = params.get('theme') || ''
  const group = params.get('group') || ''
  const list = params.get('view') === 'list'
  const selectedGroup = teacherGroups.find(item => item.id === group)
  const works = group && !selectedGroup ? [] : teacherPhotos(selectedGroup?.id)
  const visible = works.filter(photo => !theme || photo.theme === theme)
  const ordered = list ? visible : hangingOrder(visible)
  return <InteriorScene className="exhibition teacher-exhibition" room={list ? 'list' : 'portfolio'}
    lead={ordered[0]} echo={ordered.at(-1)} contentKey={params.toString()}><div className="collection-page teacher-page">
    <aside className="teacher-index" aria-label="教师作品索引">
      <h1>周老师的镜头</h1>
      <p className="teacher-intro">放慢脚步，和他们一起看。</p>
      <div className="teacher-groups" role="group" aria-label="按作品类别筛选">
        {[{ id: '', label: '全部作品' }, ...teacherGroups].map(item =>
          <button key={item.id} type="button" aria-pressed={item.id === group} onClick={() => setFilter('group', item.id)}>{item.label}</button>
        )}
      </div>
      <div className="teacher-theme">
        <FilterSelect label="作品主题" allLabel="全部主题" value={theme} options={themes.map(value => ({value, label:value}))} change={value => setFilter('theme', value)} />
        {(group || theme) && <ClearFilters clear={clearFilters} />}
      </div>
    </aside>
    <section className="teacher-works" aria-label="教师摄影作品">
      <div className="collection-view-bar">
        <Count total={visible.length} />
        <div className="collection-view-switch" role="group" aria-label="浏览方式">
          <button type="button" aria-label="网格视图" aria-pressed={!list} onClick={() => setFilter('view', '')}><LayoutGrid size={15} /><span>网格</span></button>
          <button type="button" aria-label="列表视图" aria-pressed={list} onClick={() => setFilter('view','list')}><List size={17} /><span>列表</span></button>
        </div>
      </div>
      {visible.length ? <PhotoGallery photos={ordered} layout={list ? 'list' : 'portfolio'} /> : <p className="photo-empty">这组条件下还没有作品。可以更换类别，或清除筛选查看全部照片。</p>}
    </section>
  </div></InteriorScene>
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
  return <InteriorScene className="exhibition young-exhibition" room="observations" lead={visible[0]}
    echo={visible.at(-1)} contentKey={params.toString()}><div className="collection-page young-page">
    <header className="observer-heading">
      <h1>小小摄影师</h1>
      <p>蹲下来，世界换了一个角度。</p>
    </header>
    <div className="observer-toolbar" role="group" aria-label="筛选孩子的摄影作品">
      <div className="observer-filters">
        <FilterSelect label="小摄影师" allLabel="全部孩子" value={photographer} options={children.filter(child => childPhotos.some(photo => photo.photographerId === child.id)).map(child => ({value:child.id,label:child.name}))} change={value => setFilter('photographer', value)} />
        <FilterSelect label="拍摄日期" allLabel="全部日期" value={date} options={dates.map(value => ({value,label:value.replaceAll('-', '.')}))} change={value => setFilter('date', value)} />
        <FilterSelect label="作品主题" allLabel="全部主题" value={theme} options={childThemes.map(value => ({value,label:value}))} change={value => setFilter('theme', value)} />
        {(photographer || date || theme) && <ClearFilters clear={clearFilters} />}
      </div>
      <Count total={visible.length} />
    </div>
    {visible.length ? <PhotoGallery photos={visible} layout="observations" /> : <p className="photo-empty">这个筛选组合还没有作品。可以更换条件，或清除筛选查看全部照片。</p>}
  </div></InteriorScene>
}
