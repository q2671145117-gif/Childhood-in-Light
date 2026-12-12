import { getAlbum, getChild, photographerName, teacherGroups, type Photo } from '../data/index.ts'
import { isDate } from '../data/publication.ts'

export const filterKeys = ['q', 'group', 'category', 'theme', 'date', 'after', 'before', 'activity', 'photographer', 'subject'] as const
type FilterKey = typeof filterKeys[number]
export type GalleryFilters = Record<FilterKey, string>
export type Option = { value: string; label: string }

const groupLabels = new Map<string, string>(teacherGroups.map(({id, label}) => [id, label]))
const collator = new Intl.Collator('zh-Hans-CN', { numeric: true })
// The public CMS uses one ID ("teacher") for every teacher. A colon cannot
// occur in a catalog ID, so old ID links stay distinct from public bylines.
const bylinePrefix = 'teacher:'
function photographerKey({ photo, author }: { photo: Photo; author: string }) {
  return photo.photographerType === 'teacher' ? bylinePrefix + author.trim() : photo.photographerId
}

export function readGalleryFilters(params: URLSearchParams): GalleryFilters {
  function read(key: FilterKey) {
    const raw = params.get(key)?.trim() ?? ''
    if (key === 'photographer' && raw.startsWith(bylinePrefix)) return raw
    const value = raw.slice(0, 120)
    return ['date', 'after', 'before'].includes(key) && !isDate(value) ? '' : value
  }
  return Object.fromEntries(filterKeys.map(key => [key, read(key)])) as GalleryFilters
}

export function galleryMetadata(photos: Photo[]) {
  return photos.map(photo => ({
    photo,
    category: photo.category || (photo.teacherGroup ? groupLabels.get(photo.teacherGroup) ?? '' : '摄影作品'),
    activity: photo.activity || getAlbum(photo.albumId)?.title || '',
    author: photographerName(photo),
    themes: [...new Set([photo.theme, ...(photo.themes ?? [])])].filter(Boolean),
    subjects: photo.subjectIds.flatMap(id => {
      const child = getChild(id)
      return child ? [{ value: child.id, label: child.name }] : []
    }),
  }))
}

type GalleryMetadata = ReturnType<typeof galleryMetadata>
export function optionsForGallery(entries: GalleryMetadata) {
  function options(pairs: Option[]) {
    return Array.from(new Map(pairs.filter(pair => pair.value).map(pair => [pair.value, pair])).values())
      .sort((a, b) => collator.compare(a.label, b.label))
  }
  const named = (values: string[]) => options(values.map(value => ({ value, label: value })))
  const dates = [...new Set(entries.map(({ photo }) => photo.takenAt))].sort().reverse()
  return {
    dates: dates.map(value => ({ value, label: value.replaceAll('-', '.') })),
    themes: named(entries.flatMap(entry => entry.themes)),
    activities: named(entries.map(entry => entry.activity)),
    categories: named(entries.map(entry => entry.category)),
    photographers: options(entries
      .filter(entry => entry.author !== '未署名')
      .map(entry => ({ value: photographerKey(entry), label: entry.author }))),
    subjects: options(entries.flatMap(entry => entry.subjects)),
  }
}

export function filterGallery(entries: GalleryMetadata, filters: GalleryFilters, sort: string) {
  const { q, group, theme, date, after, before, activity, category, photographer, subject } = filters
  const words = q.normalize('NFKC').toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const matched = entries.filter(entry => {
    const shot = entry.photo
    if (group && shot.teacherGroup !== group || theme && !entry.themes.includes(theme) ||
        date && shot.takenAt !== date || after && shot.takenAt < after || before && shot.takenAt > before ||
        activity && entry.activity !== activity || category && entry.category !== category ||
        photographer && shot.photographerId !== photographer && photographerKey(entry) !== photographer ||
        subject && !entry.subjects.some(item => item.value === subject)) return false
    if (!words.length) return true
    const text = [shot.title, entry.activity, entry.author, entry.category, ...entry.themes, shot.takenAt]
      .join(' ').normalize('NFKC').toLocaleLowerCase()
    return words.every(word => text.includes(word))
  }).map(entry => entry.photo)
  const direction = sort === 'oldest' ? 1 : -1
  return matched.sort((a, b) => {
    return (sort === 'featured' ? Number(b.featured) - Number(a.featured) : 0)
      || direction * a.takenAt.localeCompare(b.takenAt)
  })
}
