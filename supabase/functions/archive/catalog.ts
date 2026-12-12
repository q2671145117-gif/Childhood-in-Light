import { photoTitle } from '../_shared/photoTitle.ts'
import {projectPresentation} from '../_shared/presentation.ts'
import { chapterPhotoIds, homeStyle, publicChapters } from '../_shared/chapters.ts'

type Fields = Record<string, unknown>
type LiveRow = { kind: string; id: string; data: Fields; published_at: string; media_key?: string | null }

export const mediaKeyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const recordId = /^[a-zA-Z0-9_-]{1,100}$/
const teacherGroups = new Set(['daily', 'activity', 'portrait', 'painting', 'handcraft'])

function fields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function text(value: unknown) {
  return typeof value === 'string' ? value : ''
}
function day(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(value)
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === value
}
function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}
function childrenIn(value: unknown, authorized: Set<string>): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string' && authorized.has(id)))] : []
}

function mediaFields(base: string, key: string, widths: unknown) {
  const prefix = base + '/media/' + key + '/'
  const sources = new Map<number, string>()
  if (fields(widths)) {
    for (const variant of ['thumb', 'medium', 'display']) {
      const width = widths[variant]
      if (positive(width)) sources.set(width, prefix + variant + '.webp')
    }
  }
  return {
    src: prefix + 'display.webp', originalSrc: prefix + 'display.webp', thumbSrc: prefix + 'thumb.webp',
    ambientSrc: prefix + 'ambient.webp', focusSrc: prefix + 'focus.webp',
    srcSet: [...sources].sort(([a], [b]) => a - b).map(([w, url]) => url + ' ' + w + 'w').join(', ') || undefined,
  }
}

function publication(row: LiveRow) {
  return { visibility: 'public' as const, publishedAt: row.published_at }
}

function openingCrop(value: unknown) {
  if (!fields(value) || typeof value.x !== 'number' || typeof value.y !== 'number' ||
      !Number.isFinite(value.x) || !Number.isFinite(value.y)) return undefined
  const clamp = (number: number) => Math.max(0, Math.min(100, number))
  return { x: clamp(value.x), y: clamp(value.y) }
}

// Input is the committed, consent-checked database snapshot. Never serialize its mutable JSON directly.
export function projectCatalog(input: unknown, base: string, now = Date.now()) {
  if (!Array.isArray(input)) throw new Error('公开快照不可读')
  const rows = input.filter((r): r is LiveRow => fields(r) && typeof r.kind === 'string' &&
    typeof r.id === 'string' && recordId.test(r.id) && fields(r.data) && r.data.visibility === 'public' &&
    typeof r.published_at === 'string' && Date.parse(r.published_at) <= now)
  const albums = rows.filter(r => r.kind === 'album' && day(r.id) && r.data.date === r.id)
  const albumIds = new Set(albums.map(r => r.id))
  const children = rows.filter(r => r.kind === 'child' && r.data.searchable === true && text(r.data.name).trim())
  const childIds = new Set(children.map(r => r.id))
  const albumCovers = new Map<string, string>()
  const homePhotos = rows.flatMap(row => {
    const d = row.data
    if (row.kind !== 'photo' || d.homeOnly !== true || !row.media_key || !mediaKeyPattern.test(row.media_key) ||
        !positive(d.width) || !positive(d.height)) return []
    // The published chapter provides the public caption. The underlying photo record remains private.
    return [{
      ...publication(row), id: row.id, width: d.width, height: d.height,
      ...mediaFields(base, row.media_key, d.variantWidths), openingCrop: openingCrop(d.openingCrop),
    }]
  })

  const photos = rows.flatMap(row => {
    const d = row.data
    if (row.kind !== 'photo' || d.homeOnly === true || !row.media_key || !mediaKeyPattern.test(row.media_key) ||
        !day(d.takenAt) || d.albumId !== d.takenAt || !albumIds.has(d.takenAt) ||
        !positive(d.width) || !positive(d.height) || !['child','teacher'].includes(text(d.photographerType))) return []
    if (!albumCovers.has(d.takenAt)) albumCovers.set(d.takenAt, row.id)
    const teacher = d.photographerType === 'teacher'
    const title = photoTitle(d.title, d.activity, d.takenAt, d.captionIndex)
    return [{
      ...publication(row), id: row.id, takenAt: d.takenAt, albumId: d.takenAt, width: d.width, height: d.height,
      ...mediaFields(base, row.media_key, d.variantWidths),
      downloadSrc: d.downloadAllowed === true ? base + '/media/' + row.media_key + '/display.webp?download=1' : undefined,
      openingCrop: openingCrop(d.openingCrop),
      title, story: text(d.story), alt: text(d.alt) || title || '摄影作品',
      photographerType: teacher ? 'teacher' : 'child', photographerId: teacher ? 'teacher' : childIds.has(text(d.photographerId)) ? text(d.photographerId) : '',
      photographerLabel: teacher ? text(d.photographerLabel) : undefined,
      subjectIds: childrenIn(d.subjectIds, childIds), creatorId: childIds.has(text(d.creatorId)) ? text(d.creatorId) : undefined,
      teacherGroup: teacherGroups.has(text(d.teacherGroup)) ? text(d.teacherGroup) : undefined,
      activity: text(d.activity), category: text(d.category), theme: text(d.theme),
      themes: Array.isArray(d.themes) ? d.themes.filter(t => typeof t === 'string') : undefined,
      downloadAllowed: d.downloadAllowed === true, featured: d.featured === true, galleryCover: d.galleryCover === true,
      home: d.home === true, homeRank: typeof d.homeRank === 'number' && Number.isFinite(d.homeRank) ? d.homeRank : undefined,
      homePerspective: d.homePerspective === true,
    }]
  })
  const byPhoto = new Map(photos.map(p => [p.id, p]))
  const photoIds = new Set(byPhoto.keys())
  const chapters = publicChapters(rows.filter(r => r.kind === 'chapter').map(r => ({ ...r.data, id: r.id })),
    photoIds, albumIds, childIds, new Set(homePhotos.map(photo => photo.id)))
  const homeIds = chapterPhotoIds(chapters)
  const future = rows.find(r => r.kind === 'settings' && r.id === 'site')?.data.futurePhotoId
  return {
    ...projectPresentation(Object.fromEntries(rows.filter(r=>r.kind==='settings' && r.id.startsWith('page-')).map(r=>[r.id.slice(5),r.data])),rows.find(r=>r.kind==='settings' && r.id==='site-appearance')?.data,byPhoto),
    homeStyle: homeStyle(rows.find(row => row.kind === 'settings' && row.id === 'home-style')?.data),
    photos, homePhotos: homePhotos.filter(photo => homeIds.has(photo.id)), chapters,
    futurePhotoId: photoIds.has(text(future)) ? text(future) : undefined,
    albums: albums.map(r => {
      const cover = byPhoto.get(text(r.data.coverId))
      return { ...publication(r), id: r.id, date: r.id, title: text(r.data.title) || r.id, story: text(r.data.story),
        coverId: cover?.albumId === r.id ? cover.id : albumCovers.get(r.id) ?? '', homeStory: r.data.homeStory === true }
    }),
    children: children.map(r => {
      const cover = byPhoto.get(text(r.data.coverId))
      const entries = Array.isArray(r.data.entries) ? r.data.entries.filter(e => fields(e) && e.visibility === 'public' &&
        day(e.date) && text(e.text) && (e.publishedAt === undefined || Date.parse(text(e.publishedAt)) <= now))
        .map(e => ({ date: text(e.date), text: text(e.text), visibility: 'public' })) : []
      return { ...publication(r), id: r.id, name: text(r.data.name), searchable: true, wish: text(r.data.wish),
        letter: text(r.data.letter), entries, homeStory: r.data.homeStory === true,
        coverId: cover && (cover.subjectIds.includes(r.id) || cover.creatorId === r.id || (cover.photographerType === 'child' && cover.photographerId === r.id)) ? cover.id : '' }
    }),
  }
}
