import { mockArchive } from './mock.ts'
import type { Album, ArchiveData, ArchiveRepository, Photo, PhotographerType, TeacherGroup } from './types.ts'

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

/** 页面共享这些查询，替换数据源后仍按拍摄日期及人物角色关联。 */
export function createArchive(data: ArchiveData) {
  const photos = [...data.photos].sort((a, b) => b.takenAt.localeCompare(a.takenAt))
  const albums = [...data.albums].sort((a, b) => b.date.localeCompare(a.date))
  const children = data.children
  const getChild = (id: string) => children.find(child => child.id === id)
  const photosForAlbum = (id: string, type?: PhotographerType) => photos.filter(photo => photo.albumId === id && (!type || photo.photographerType === type))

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
    photos, albums, children, getChild,
    getPhoto: (id: string) => photos.find(photo => photo.id === id),
    getAlbum: (id: string) => albums.find(album => album.id === id),
    photosForAlbum,
    teacherPhotos: (group?: TeacherGroup) => photos.filter(photo => photo.photographerType === 'teacher' && (!group || photo.teacherGroup === group)),
    homeExhibits,
    homePerspectives,
    futurePhoto: () => photos.find(photo => photo.id === data.futurePhotoId) ?? photos.find(photo => photo.photographerType === 'child' && photo.theme === '天空'),
    photosForChild: (id: string) => photos.filter(photo => photo.subjectIds.includes(id)).sort((a, b) => a.takenAt.localeCompare(b.takenAt)),
    photosByChild: (id: string) => photos.filter(photo => photo.photographerType === 'child' && photo.photographerId === id),
    photographerName: (photo: Photo) => photo.photographerType === 'teacher' ? '周老师' : getChild(photo.photographerId)?.name ?? '未署名',
    recentAlbums: (limit = 3) => albums.slice(0, limit),
  }
}

export const {
  photos, albums, children, getPhoto, getAlbum, getChild, photosForAlbum,
  photosForChild, photosByChild, photographerName, recentAlbums, teacherPhotos,
  homeExhibits, homePerspectives, futurePhoto,
} = createArchive(mockArchive)
