import { mockArchive } from './mock.ts'
import type { ArchiveData, ArchiveRepository, Photo, PhotographerType } from './types.ts'

export type { Album, ArchiveData, ArchiveRepository, Child, Photo, PhotographerType, PhotoStorage } from './types.ts'
export { themes } from './mock.ts'

export const mockRepository: ArchiveRepository = {
  async load() { return mockArchive },
}

/** 页面共享这些查询，替换数据源后仍按拍摄日期及人物角色关联。 */
export function createArchive(data: ArchiveData) {
  const photos = [...data.photos].sort((a, b) => b.takenAt.localeCompare(a.takenAt))
  const albums = [...data.albums].sort((a, b) => b.date.localeCompare(a.date))
  const children = data.children
  const getChild = (id: string) => children.find(child => child.id === id)
  return {
    photos, albums, children, getChild,
    getPhoto: (id: string) => photos.find(photo => photo.id === id),
    getAlbum: (id: string) => albums.find(album => album.id === id),
    photosForAlbum: (id: string, type?: PhotographerType) => photos.filter(photo => photo.albumId === id && (!type || photo.photographerType === type)),
    photosForChild: (id: string) => photos.filter(photo => photo.subjectIds.includes(id)).sort((a, b) => a.takenAt.localeCompare(b.takenAt)),
    photosByChild: (id: string) => photos.filter(photo => photo.photographerType === 'child' && photo.photographerId === id),
    photographerName: (photo: Photo) => photo.photographerType === 'teacher' ? '周老师' : getChild(photo.photographerId)?.name ?? '未署名',
    recentAlbums: (limit = 3) => albums.slice(0, limit),
  }
}

export const {
  photos, albums, children, getPhoto, getAlbum, getChild, photosForAlbum,
  photosForChild, photosByChild, photographerName, recentAlbums,
} = createArchive(mockArchive)
