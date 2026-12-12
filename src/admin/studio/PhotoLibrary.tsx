import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import type { CmsItem } from '../client'
import { chapterNames, type ChapterId } from '../../data/chapters'
import { labelOf, photoGroups } from '../contentActions'
import { uses, slotName, photoFields, type Slot, type Book } from './model'
import { loadImages } from './privateImages'

type Props = {
  items: CmsItem[]
  book: Book
  chapter: ChapterId
  slot: Slot
  choose: (id: string) => void
}
export default function PhotoLibrary({ items, book, chapter, slot, choose }: Props) {
  const [q, query] = useState(''),
    [usage, filterUse] = useState(''),
    [shape, setShape] = useState(''),
    [date, setDate] = useState(''),
    [activity, setActivity] = useState(''),
    [source, setSource] = useState(''),
    [category, setCategory] = useState('')
  const [page, setPage] = useState(0),
    [images, setImages] = useState(new Map<string, string>()),
    [error, setError] = useState('')
  const refs = useMemo(() => uses(book), [book])
  const collection = useMemo(
    () =>
      items
        .filter((i) => i.kind === 'photo' && !i.deleted_at && i.media_key)
        .sort((a, b) => String(b.data.takenAt).localeCompare(String(a.data.takenAt))),
    [items],
  )
  const activities = [...new Set(collection.map((i) => i.data.activity).filter(Boolean))].sort()
  const categories = [
    ...new Set(collection.flatMap((i) => [i.data.teacherGroup, i.data.category]).filter(Boolean)),
  ].sort()
  const filtered = useMemo(
    () =>
      collection.filter((row) => {
        const d = row.data,
          positions = refs.get(row.id) ?? []
        return (
          (!q ||
            [labelOf(row), d.activity, d.photographerLabel, d.takenAt, row.id]
              .join(' ')
              .toLocaleLowerCase()
              .includes(q.trim().toLocaleLowerCase())) &&
          (!usage ||
            (usage === 'used'
              ? positions.length > 0
              : usage === 'free'
                ? positions.length === 0
                : positions.some((p) => p.chapter === chapter))) &&
          (!shape ||
            (shape === 'wide'
              ? d.width > d.height
              : shape === 'tall'
                ? d.height > d.width
                : d.width === d.height)) &&
          (!date || d.takenAt === date) &&
          (!activity || d.activity === activity) &&
          (!source || d.photographerType === source) &&
          (!category || d.teacherGroup === category || d.category === category)
        )
      }),
    [collection, refs, q, usage, shape, date, activity, source, category, chapter],
  )
  const count = Math.max(1, Math.ceil(filtered.length / 18)),
    index = Math.min(page, count - 1)
  function resetFilters() {
    query('')
    filterUse('')
    setShape('')
    setDate('')
    setActivity('')
    setSource('')
    setCategory('')
  }
  const visible = filtered.slice(index * 18, index * 18 + 18),
    pathKey = visible.map((i) => i.media_key + '/thumb.webp').join('|')
  useEffect(() => {
    const abort = new AbortController(),
      created: string[] = []
    setImages(new Map())
    setError('')
    void loadImages(pathKey ? pathKey.split('|') : [], abort.signal, created)
      .then((links) => {
        if (!abort.signal.aborted) setImages(links)
      })
      .catch(() => {
        if (!abort.signal.aborted) setError('缩略图暂时不可用，仍可按标题选片。')
      })
    return () => {
      abort.abort()
      created.forEach(URL.revokeObjectURL)
    }
  }, [pathKey])
  useEffect(() => setPage(0), [q, usage, shape, date, activity, source, category])
  return (
    <section className="studio-library" aria-label="策展作品库">
      <div className="studio-libtools">
        <label className="studio-search">
          <Search size={15} />
          <input
            aria-label="查找作品"
            type="search"
            placeholder="标题、日期或摄影者"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
        </label>
        <select aria-label="首页使用情况" value={usage} onChange={(e) => filterUse(e.target.value)}>
          <option value="">全部使用情况</option>
          <option value="used">已用于首页</option>
          <option value="free">未用于首页</option>
          <option value="here">本章已使用</option>
        </select>
        <select aria-label="照片比例" value={shape} onChange={(e) => setShape(e.target.value)}>
          <option value="">全部比例</option>
          <option value="wide">横幅</option>
          <option value="tall">竖幅</option>
          <option value="square">正方形</option>
        </select>
        <details className="studio-library-filters">
          <summary>更多筛选</summary>
          <div>
            <select aria-label="照片活动" value={activity} onChange={(e) => setActivity(e.target.value)}>
              <option value="">全部活动</option>
              {activities.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
            <select aria-label="摄影来源" value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">全部来源</option>
              <option value="teacher">周老师的镜头</option>
              <option value="child">小小摄影师</option>
            </select>
            <select aria-label="作品分类" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">全部分类</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {photoGroups[c] || c}
                </option>
              ))}
            </select>
            <input
              aria-label="按拍摄日期筛选"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </details>
        {(q || usage || shape || date || activity || source || category) && (
          <button type="button" onClick={resetFilters}>清除筛选</button>
        )}
        <div className="studio-pages">
          <span>{filtered.length} 张</span>
          {count > 1 && <>
            <button type="button" aria-label="上一页作品" disabled={!index} onClick={() => setPage(index - 1)}>
              <ChevronLeft size={16} />
            </button>
            <small>{index + 1} / {count}</small>
            <button type="button" aria-label="下一页作品" disabled={index + 1 >= count} onClick={() => setPage(index + 1)}>
              <ChevronRight size={16} />
            </button>
          </>}
        </div>
      </div>
      {error && <p role="status">{error}</p>}
      <div className="studio-library-grid">
        {visible.map((row) => {
          const places = refs.get(row.id) ?? [],
            link = images.get(row.media_key + '/thumb.webp')
          const current = book[chapter][photoFields[slot]] === row.id
          const privateImage = row.data.visibility === 'private'
          const status = privateImage ? '仅管理员可见' : row.published_at && row.consented
            ? row.data.homeOnly === true ? '首页专用' : '已公开'
            : '草稿'
          return (
            <button
              type="button"
              key={row.id}
              aria-pressed={current}
              title={privateImage ? '仅供构图预览，无法公开私密照片' : labelOf(row)}
              onClick={() => choose(row.id)}
              aria-label={'选用 ' + labelOf(row) + ' · ' + status + ' · ' + row.id.slice(-6)}
            >
              <span className="studio-thumb">{link && <img alt="" src={link} />}</span>
              <strong>{labelOf(row)}</strong>
              <small>
                {row.data.takenAt} · {status}
              </small>
              {places.length > 0 && (
                <small>
                  已用 {places.length} 次 ·{' '}
                  {places
                    .map((p) => chapterNames[p.chapter] + ' ' + slotName(p.slot, p.chapter))
                    .join('、')}
                </small>
              )}
            </button>
          )
        })}
      </div>
      {!visible.length && (
        <p>{collection.length ? '没有符合条件的作品。' : '照片库为空，六章继续使用默认展览素材。'}</p>
      )}
    </section>
  )
}
