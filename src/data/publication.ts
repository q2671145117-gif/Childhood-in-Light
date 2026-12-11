import { photoTitle } from '../../supabase/functions/_shared/photoTitle.ts'
import { projectPresentation } from '../../supabase/functions/_shared/presentation.ts'
import { chapterPhotoIds, homeStyle, publicChapters } from './chapters.ts'
import { localDevelopmentUrl } from './localUrls.ts'
import type { Album, ArchiveData, Child, HomePhoto, Photo, Publication } from './types.ts'

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

const timestamp = (value: unknown) => typeof value === 'string' ? Date.parse(value) : NaN
const id = (value: unknown): value is string => typeof value === 'string' && /^[\p{L}\p{N}_-]{1,100}$/u.test(value)
const string = (value: unknown) => typeof value === 'string' ? value : ''

function published(record: Publication | undefined, now: number) {
  return record?.visibility === 'public' && timestamp(record.publishedAt) <= now
}

function asset(value: unknown) {
  if (typeof value !== 'string' || /[\s\\]/.test(value)) return undefined
  if (value.startsWith('/') && !value.startsWith('//')) return value
  try {
    const url = new URL(value)
    if ((url.protocol === 'https:' || localDevelopmentUrl(url)) && !url.username && !url.password) return url.href
  } catch { /* Invalid and non-public URLs are discarded. */ }
  return undefined
}

function sourceSet(value?: string) {
  if (typeof value !== 'string') return undefined
  return value.split(',').map(part => {
    const [url, width] = part.trim().split(/\s+/)
    const clean = asset(url)
    return clean && width && /^\d+w$/.test(width) ? `${clean} ${width}` : ''
  }).filter(Boolean).join(', ') || undefined
}

function unique<T extends { id: string }>(items: T[]) {
  return [...new Map(items.map(item => [item.id, item])).values()]
}

function cropPosition(crop: Photo['openingCrop']) {
  if (!crop || !Number.isFinite(crop.x) || !Number.isFinite(crop.y)) return undefined
  const clamp = (n: number) => Math.max(0, Math.min(n, 100))
  return { x: clamp(crop.x), y: clamp(crop.y) }
}

/** Public projection used by publishing software and defensively by the browser. */
export function publicArchive(input: unknown, now = Date.now()): ArchiveData {
  const feed = input as ArchiveData | null
  if (!feed || !Array.isArray(feed.albums) || !Array.isArray(feed.photos) || !Array.isArray(feed.children)) {
    throw new Error('公开档案格式无效')
  }
  const albums = unique(feed.albums.filter(row => published(row, now) && id(row.id) && isDate(row.date)).map<Album>(row => ({
    id: row.id, date: row.date, title: string(row.title) || row.date, coverId: string(row.coverId), story: string(row.story),
    publishedAt: row.publishedAt, updatedAt: row.updatedAt, visibility: 'public', homeStory: row.homeStory === true,
  })))
  const dates = new Map(albums.map(row => [row.id, row.date]))
  const children = unique(feed.children.filter(row => published(row, now) && row.searchable === true && id(row.id) && string(row.name)).map<Child>(row => ({
    id: row.id, name: row.name, coverId: string(row.coverId), wish: string(row.wish), letter: string(row.letter),
    entries: Array.isArray(row.entries) ? row.entries
      .filter(entry => entry && isDate(entry.date) && string(entry.text) &&
        (!entry.visibility || entry.visibility === 'public') && (!entry.publishedAt || timestamp(entry.publishedAt) <= now))
      .map(entry => ({ date: entry.date, text: entry.text })) : [],
    publishedAt: row.publishedAt, updatedAt: row.updatedAt, visibility: 'public', searchable: true, homeStory: row.homeStory === true,
  })))
  const childIds = new Set(children.map(row => row.id))
  const firstByAlbum = new Map<string, string>()
  const photos = unique(feed.photos.flatMap<Photo>(row => {
    if (!published(row, now) || row.homeOnly === true || !id(row.id) ||
        !dates.has(row.albumId) || dates.get(row.albumId) !== row.takenAt ||
        (row.photographerType !== 'teacher' && row.photographerType !== 'child') ||
        !Number.isFinite(row.width) || !Number.isFinite(row.height) || row.width < 1 || row.height < 1) return []
    const src = asset(row.src)
    if (!src) return []
    const author = row.photographerType === 'teacher' || childIds.has(row.photographerId)
    const video = asset(row.video?.src)
    const captions = asset(row.video?.captions?.src)
    if (!firstByAlbum.has(row.albumId)) firstByAlbum.set(row.albumId, row.id)
    return [{
      id: row.id, takenAt: row.takenAt, albumId: row.albumId, width: row.width, height: row.height, src,
      srcSet: sourceSet(row.srcSet), thumbSrc: asset(row.thumbSrc), focusSrc: asset(row.focusSrc), ambientSrc: asset(row.ambientSrc),
      originalSrc: asset(row.originalSrc), downloadAllowed: row.downloadAllowed === true,
      downloadSrc: row.downloadAllowed === true ? asset(row.downloadSrc) : undefined,
      video: video ? { src: video, poster: asset(row.video?.poster), label: string(row.video?.label),
        captions: captions ? { src: captions, srcLang: string(row.video?.captions?.srcLang), label: string(row.video?.captions?.label) } : undefined } : undefined,
      openingCrop: cropPosition(row.openingCrop),
      title: photoTitle(row.title, row.activity, row.takenAt), story: string(row.story), alt: string(row.alt) || string(row.title),
      photographerType: row.photographerType, photographerId: author ? string(row.photographerId) : '',
      photographerLabel: row.photographerType === 'teacher' ? string(row.photographerLabel) : undefined,
      subjectIds: Array.isArray(row.subjectIds) ? row.subjectIds.filter(child => childIds.has(child)) : [],
      creatorId: row.creatorId && childIds.has(row.creatorId) ? row.creatorId : undefined,
      theme: string(row.theme), themes: Array.isArray(row.themes) ? row.themes.filter(theme => typeof theme === 'string') : undefined,
      activity: string(row.activity), category: string(row.category), teacherGroup: row.teacherGroup,
      featured: row.featured === true, home: row.home === true, homePerspective: row.homePerspective === true,
      homeRank: Number.isFinite(row.homeRank) ? row.homeRank : undefined, galleryCover: row.galleryCover === true,
      publishedAt: row.publishedAt, updatedAt: row.updatedAt, visibility: 'public',
    }]
  }))
  const byId = new Map(photos.map(row => [row.id, row]))
  const homePhotos = unique((Array.isArray(feed.homePhotos) ? feed.homePhotos : []).flatMap<HomePhoto>(row => {
    if (!published(row, now) || !id(row.id) || byId.has(row.id) || !Number.isFinite(row.width) ||
        !Number.isFinite(row.height) || row.width < 1 || row.height < 1) return []
    const src = asset(row.src)
    if (!src) return []
    return [{
      id: row.id, width: row.width, height: row.height, src, originalSrc: asset(row.originalSrc),
      thumbSrc: asset(row.thumbSrc), srcSet: sourceSet(row.srcSet), ambientSrc: asset(row.ambientSrc),
      focusSrc: asset(row.focusSrc), openingCrop: cropPosition(row.openingCrop), visibility: 'public',
      publishedAt: row.publishedAt,
    }]
  }))
  const chapters = publicChapters(feed.chapters, new Set(byId.keys()), new Set(dates.keys()), childIds,
    new Set(homePhotos.map(photo => photo.id)))
  const homeIds = chapterPhotoIds(chapters)
  return {
    ...projectPresentation(feed.pageSettings,feed.siteAppearance,byId),
    homeStyle: homeStyle(feed.homeStyle),
    photos, homePhotos: homePhotos.filter(photo => homeIds.has(photo.id)),
    albums: albums.map(row => ({ ...row, coverId: byId.get(row.coverId)?.albumId === row.id ? row.coverId : firstByAlbum.get(row.id) ?? '' })),
    children: children.map(row => {
      const cover=byId.get(row.coverId)
      const related=cover && (cover.subjectIds.includes(row.id) || cover.creatorId===row.id || (cover.photographerType==='child' && cover.photographerId===row.id))
      return {...row,coverId:related ? row.coverId : ''}
    }),
    chapters,
    futurePhotoId: feed.futurePhotoId && byId.has(feed.futurePhotoId) ? feed.futurePhotoId : undefined,
  }
}
