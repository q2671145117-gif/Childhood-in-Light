import { Camera, ChevronDown, RotateCcw } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { children, photos, themes } from '../data'
import { PhotoGallery } from '../components/PhotoGallery'

function GalleryHeading({ young }: { young?: boolean }) {
  return <header className="collection-heading">
    <p className="collection-kicker" lang="en"><Camera aria-hidden="true" size={17} strokeWidth={1.5} />{young ? 'LITTLE PHOTOGRAPHERS' : 'THROUGH THE TEACHER’S LENS'}</p>
    <h1>{young ? '小小摄影师' : '周老师的镜头'}</h1>
    <p className="collection-intro">{young ? '把相机交给孩子，看看他们眼里的世界。' : '从一个眼神，到一场奔跑。收藏孩子们自在生长的模样。'}</p>
  </header>
}

function Count({ total }: { total: number }) {
  return <span className="collection-count" role="status">{total} 幅作品</span>
}

export function TeacherPage() {
  const [params, setParams] = useSearchParams()
  const selected = params.get('theme') || ''
  const visible = photos.filter(photo => photo.photographerType === 'teacher' && photo.featured && (!selected || photo.theme === selected))
  return <div className="page-wrap collection-page">
    <GalleryHeading />
    <div className="collection-toolbar">
      <div className="collection-tabs" aria-label="按摄影主题筛选" role="group">
        {['', ...themes].map(theme => <button key={theme} type="button" aria-pressed={theme === selected} onClick={() => setParams(theme ? {theme} : {}, {preventScrollReset:true})}>{theme || '全部作品'}</button>)}
      </div>
      <Count total={visible.length} />
    </div>
    <PhotoGallery photos={visible} />
  </div>
}

function FilterSelect({ label, allLabel, value, options, change }: {
  label: string
  allLabel: string
  value: string
  options: { value: string; label: string }[]
  change: (value: string) => void
}) {
  return <label className="collection-select">
    <span>{label}</span>
    <span className="collection-select-box">
      <select value={value} onChange={event => change(event.target.value)}>
        <option value="">{allLabel}</option>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <ChevronDown size={15} aria-hidden="true"/>
    </span>
  </label>
}

export function YoungPage() {
  const [params, setParams] = useSearchParams()
  const childPhotos = photos.filter(photo => photo.photographerType === 'child')
  const photographer = params.get('photographer') || ''
  const date = params.get('date') || ''
  const theme = params.get('theme') || ''
  const dates = [...new Set(childPhotos.map(photo => photo.takenAt))].sort().reverse()
  const childThemes = [...new Set(childPhotos.map(photo => photo.theme))]
  const visible = childPhotos.filter(photo => (!photographer || photo.photographerId === photographer) && (!date || photo.takenAt === date) && (!theme || photo.theme === theme))
  const filtered = Boolean(photographer || date || theme)
  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { preventScrollReset: true })
  }
  return <div className="page-wrap collection-page young-page">
    <GalleryHeading young />
    <div className="collection-toolbar collection-young-toolbar">
      <div className="collection-filters">
        <FilterSelect label="小摄影师" allLabel="全部孩子" value={photographer} options={children.filter(child => childPhotos.some(photo => photo.photographerId === child.id)).map(child => ({value:child.id,label:child.name}))} change={value => setFilter('photographer', value)} />
        <FilterSelect label="拍摄日期" allLabel="全部日期" value={date} options={dates.map(value => ({value,label:value.replaceAll('-', '.')}))} change={value => setFilter('date', value)} />
        <FilterSelect label="作品主题" allLabel="全部主题" value={theme} options={childThemes.map(value => ({value,label:value}))} change={value => setFilter('theme', value)} />
        {filtered && <button type="button" className="collection-reset" onClick={() => setParams({}, {preventScrollReset:true})}><RotateCcw size={13} />清除筛选</button>}
      </div>
      <Count total={visible.length} />
    </div>
    {visible.length ? <PhotoGallery photos={visible} /> : <p className="photo-empty">这个筛选组合还没有作品。可以更换条件，或清除筛选查看全部照片。</p>}
  </div>
}
