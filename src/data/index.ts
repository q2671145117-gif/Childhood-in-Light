import { mockArchive } from './mock.ts'
import type { Album, ArchiveData, ArchiveRepository, Child, HomePhoto, Photo, PhotographerType, TeacherGroup } from './types.ts'

export type { Album, ArchiveData, ArchiveRepository, Child, DocumentaryVideo, Photo, PhotographerType, PhotoStorage, TeacherGroup } from './types.ts'
export { themes } from './mock.ts'

export const teacherGroups = [
  { id: 'daily', label: '日常' },
  { id: 'activity', label: '活动' },
  { id: 'portrait', label: '人物' },
  { id: 'painting', label: '绘画' },
  { id: 'handcraft', label: '手工' },
] as const satisfies ReadonlyArray<{ id: TeacherGroup; label: string }>

export const mockRepository: ArchiveRepository = {
  async load() { return mockArchive },
}

function homeDisplayPhoto(photo: HomePhoto): Photo {
  return {
    ...photo, homeOnly: true, albumId: '', takenAt: '', photographerType: 'teacher', photographerId: '',
    subjectIds: [], theme: '', featured: false, home: true, title: '首页展览影像', story: '', alt: '首页展览影像',
  }
}

/** 页面共享这些查询，替换数据源后仍按拍摄日期及人物角色关联。 */
export function createArchive(data: ArchiveData) {
  const photos = [...data.photos].sort((a, b) => b.takenAt.localeCompare(a.takenAt))
  const homePhotos = data.homePhotos ?? []
  const albums = [...data.albums].sort((a, b) => b.date.localeCompare(a.date))
  const children = data.children
  const byAlbum = new Map(albums.map(album => [album.id, album]))
  const byChild = new Map(children.map(child => [child.id, child]))
  const byPhoto = new Map(photos.map(photo => [photo.id, photo]))
  const byHomePhoto = new Map(homePhotos.map(photo => [photo.id, homeDisplayPhoto(photo)]))
  const byDate = new Map<string, Photo[]>()
  const bySubject = new Map<string, Photo[]>()
  const byAuthor = new Map<string, Photo[]>()
  const getChild = (id: string) => byChild.get(id)
  function group(index: Map<string, Photo[]>, id: string, photo: Photo) {
    const list = index.get(id)
    if (list) list.push(photo)
    else index.set(id, [photo])
  }
  for (const photo of photos) {
    group(byDate, photo.albumId, photo)
    for (const id of photo.subjectIds) group(bySubject, id, photo)
    if (photo.photographerType === 'child' && photo.photographerId) group(byAuthor, photo.photographerId, photo)
  }
  const photosForAlbum = (id: string, type?: PhotographerType) => {
    const collection = byDate.get(id) ?? []
    return type ? collection.filter(photo => photo.photographerType === type) : collection
  }

  function homeExhibits(limit = photos.length) {
    const selected = photos.filter(photo => photo.home)
    const featured = photos.filter(photo => photo.featured)
    const exhibits = selected.length ? selected : featured.length ? featured : photos
    return [...exhibits].sort((a, b) => {
      const aRank = a.homeRank ?? Number.MAX_SAFE_INTEGER
      const bRank = b.homeRank ?? Number.MAX_SAFE_INTEGER
      return aRank - bRank || b.takenAt.localeCompare(a.takenAt) || a.id.localeCompare(b.id)
    }).slice(0, Math.max(0, limit))
  }

  function perspectiveFor(album: Album, type: PhotographerType) {
    const entries = photosForAlbum(album.id, type).filter(photo => photo.takenAt === album.date)
    return entries.find(photo => photo.homePerspective) ?? entries.find(photo => photo.featured) ?? entries[0]
  }

  function homePerspectives() {
    const storyAlbums = [...albums.filter(album => album.homeStory), ...albums.filter(album => !album.homeStory)]
    for (const album of storyAlbums) {
      const teacher = perspectiveFor(album, 'teacher')
      const child = perspectiveFor(album, 'child')
      if (teacher && child) return { album, teacher, child }
    }
    return undefined
  }

  return {
    siteAppearance: data.siteAppearance ?? {}, pageSettings: data.pageSettings ?? {}, homeStyle: data.homeStyle,
    photos, homePhotos, albums, children, chapters: data.chapters ?? [], getChild,
    getPhoto: (id: string) => byPhoto.get(id),
    getHomePhoto: (id: string) => byPhoto.get(id) ?? byHomePhoto.get(id),
    getAlbum: (id: string) => byAlbum.get(id),
    photosForAlbum,
    teacherPhotos: (group?: TeacherGroup) => photos.filter(photo => photo.photographerType === 'teacher' && (!group || photo.teacherGroup === group)),
    homeExhibits,
    homePerspectives,
    futurePhoto: () => (data.futurePhotoId && byPhoto.get(data.futurePhotoId)) || photos.find(photo => photo.photographerType === 'child' && photo.theme === '天空'),
    photosForChild: (id: string) => [...(bySubject.get(id) ?? [])].sort((a, b) => a.takenAt.localeCompare(b.takenAt)),
    photosByChild: (id: string) => byAuthor.get(id) ?? [],
    photographerName: (photo: Photo) => photo.photographerType === 'teacher' ? photo.photographerLabel || '周老师' : getChild(photo.photographerId)?.name ?? '未署名',
    recentAlbums: (limit = 3) => albums.slice(0, limit),
  }
}

const configuredEndpoint = import.meta.env?.VITE_PUBLIC_ARCHIVE_URL?.trim()
export const publicArchiveEndpoint: string | undefined = configuredEndpoint || undefined
export let usingSampleContent = !publicArchiveEndpoint
let activeArchive = createArchive(publicArchiveEndpoint ? { photos: [], albums: [], children: [] } : mockArchive)
export let { photos, homePhotos, albums, children, chapters, pageSettings, siteAppearance, homeStyle } = activeArchive

export function setPublicArchive(data: ArchiveData) {
  usingSampleContent = false
  activeArchive = createArchive(data)
  pageSettings = activeArchive.pageSettings
  siteAppearance = activeArchive.siteAppearance
  homeStyle = activeArchive.homeStyle
  chapters = activeArchive.chapters
  photos = activeArchive.photos
  homePhotos = activeArchive.homePhotos
  albums = activeArchive.albums
  children = activeArchive.children
}

export const getPhoto = (id: string) => activeArchive.getPhoto(id)
export const getHomePhoto = (id: string) => activeArchive.getHomePhoto(id)
export const getAlbum = (id: string) => activeArchive.getAlbum(id)
export const getChild = (id: string): Child | undefined => activeArchive.getChild(id)
export const photosForAlbum = (id: string, type?: PhotographerType) => activeArchive.photosForAlbum(id, type)
export const photosForChild = (id: string) => activeArchive.photosForChild(id)
export const photosByChild = (id: string) => activeArchive.photosByChild(id)
export const photographerName = (photo: Photo) => activeArchive.photographerName(photo)
export const recentAlbums = (limit?: number) => activeArchive.recentAlbums(limit)
export const teacherPhotos = (group?: TeacherGroup) => activeArchive.teacherPhotos(group)
export const homeExhibits = (limit?: number) => activeArchive.homeExhibits(limit)
export const homePerspectives = () => activeArchive.homePerspectives()
export const futurePhoto = () => activeArchive.futurePhoto()

function archivePath(route: string, parameter: string, id: string, params?: URLSearchParams) {
  const query = new URLSearchParams(params)
  query.delete(parameter)
  if (publicArchiveEndpoint) query.set(parameter, id)
  const path = publicArchiveEndpoint ? `/${route}/` : `/${route}/${encodeURIComponent(id)}`
  return query.size ? `${path}?${query}` : path
}

// Stable query URLs for records a CMS publishes after the static Pages build.
export const archiveAlbumPath = (id: string, params?: URLSearchParams) => archivePath('albums', 'date', id, params)
export const archiveChildPath = (id: string, params?: URLSearchParams) => archivePath('growth', 'child', id, params)
export const publicPhotoPath = (id: string) => '/photo/?' + new URLSearchParams({ id })
