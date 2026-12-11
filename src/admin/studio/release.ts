import {
  chapterHref,
  chapterNames,
  type ChapterId,
  type HomeChapter,
  type HomeStyleConfig,
} from '../../data/chapters.ts'
import type { Album, ArchiveData, Child, Photo } from '../../data/types.ts'

export type ChapterWrite = {
  kind: 'chapter'
  id: ChapterId
  data: Omit<HomeChapter, 'id'> & { visibility: 'public' }
  expected_updated_at: string | null
}
export type HomeStyleWrite = {
  kind: 'settings'
  id: 'home-style'
  data: HomeStyleConfig & { visibility: 'public' }
  expected_updated_at: string | null
}
export type StudioWrite = ChapterWrite | HomeStyleWrite
export type Scope = 'home' | 'catalog'
export type Choice = Scope | 'reuse'
export type PhotoPlan = {
  id: string
  status: 'live' | 'needs_publish' | 'private' | 'missing'
  hasDraft: boolean
  canPublishDraft?: boolean
  canPublishCatalog?: boolean
  scope: Scope | null
  version: string | null
  liveVersion: string | null
  mediaKey?: string | null
  liveMediaKey?: string | null
  takenAt?: string | null
  title: string | null
  reason?: string
}
export type ReleasePlan = { photos: PhotoPlan[]; errors: string[] }
export type PhotoPromotion = { id: string; expected_updated_at: string; scope: Scope }
export type ReleasePhoto = PhotoPromotion | { id: string; reuse_live_version: string }

export function promotionChoice(photo: PhotoPlan, selected: Choice | undefined): Choice {
  if (photo.status === 'needs_publish')
    return selected === 'catalog' && photo.canPublishCatalog !== false ? 'catalog' : 'home'
  if (photo.status === 'live' && photo.hasDraft && photo.canPublishDraft !== false && selected) {
    return selected === 'catalog' && photo.canPublishCatalog === false ? 'reuse' : selected
  }
  return 'reuse'
}
export function promotedPhotos(
  plan: ReleasePlan,
  choices: Readonly<Record<string, Choice>>,
): PhotoPromotion[] {
  return plan.photos.flatMap((photo) => {
    const scope = promotionChoice(photo, choices[photo.id])
    return photo.version && scope !== 'reuse'
      ? [{ id: photo.id, expected_updated_at: photo.version, scope }]
      : []
  })
}
export function releasePhotos(
  plan: ReleasePlan,
  choices: Readonly<Record<string, Choice>>,
): ReleasePhoto[] {
  const promotions = promotedPhotos(plan, choices)
  const changed = new Set(promotions.map((photo) => photo.id))
  return [
    ...promotions,
    ...plan.photos.flatMap((photo) =>
      photo.status === 'live' && photo.liveVersion && !changed.has(photo.id)
        ? [{ id: photo.id, reuse_live_version: photo.liveVersion }]
        : [],
    ),
  ]
}

export function releaseLinks(
  items: ChapterWrite[],
  photos: Photo[],
  albums: Album[],
  children: Child[],
  plan: ReleasePlan,
  promotions: PhotoPromotion[],
  takenAt: ReadonlyMap<string, string>,
) {
  const publicPhotos = new Set(photos.map((photo) => photo.id))
  const publicAlbums = new Set(albums.map((album) => album.id))
  const publicChildren = new Set(children.map((child) => child.id))
  for (const photo of plan.photos) {
    if (photo.status === 'live' && photo.scope === 'catalog') publicPhotos.add(photo.id)
  }
  for (const photo of promotions) {
    if (photo.scope === 'home') publicPhotos.delete(photo.id)
    else {
      publicPhotos.add(photo.id)
      const day = plan.photos.find((entry) => entry.id === photo.id)?.takenAt || takenAt.get(photo.id)
      if (day) publicAlbums.add(day)
    }
  }
  return items
    .filter(
      ({ data }) => data.href && !chapterHref(data.href, publicPhotos, publicAlbums, publicChildren),
    )
    .map(({ id }) => chapterNames[id] + '的按钮需要指向公开页面或已公开的档案照片。')
}

export function photosForRelease(
  draft: ArchiveData,
  live: ArchiveData | null,
  plan: ReleasePlan,
  choices: Readonly<Record<string, Choice>>,
): ArchiveData {
  const latest = new Map(draft.photos.map((photo) => [photo.id, photo]))
  const homeOnly = new Map((draft.homePhotos ?? []).map((photo) => [photo.id, photo]))
  const formal = new Map((live?.photos ?? []).map((photo) => [photo.id, photo]))
  const formalHome = new Map((live?.homePhotos ?? []).map((photo) => [photo.id, photo]))
  for (const photo of plan.photos) {
    if (photo.status !== 'live' || promotionChoice(photo, choices[photo.id]) !== 'reuse') continue
    if (photo.scope === 'home') {
      const published = formalHome.get(photo.id)
      if (published) {
        latest.delete(photo.id)
        homeOnly.set(photo.id, published)
      }
    } else {
      const published = formal.get(photo.id)
      if (published) {
        homeOnly.delete(photo.id)
        latest.set(photo.id, published)
      }
    }
  }
  return { ...draft, photos: [...latest.values()], homePhotos: [...homeOnly.values()] }
}
