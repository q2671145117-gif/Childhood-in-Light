export type PhotographerType = 'teacher' | 'child'

export interface Photo {
  id: string
  src: string
  width: number
  height: number
  takenAt: string
  photographerType: PhotographerType
  photographerId: string
  creatorId?: string
  subjectIds: string[]
  theme: string
  albumId: string
  featured: boolean
  home: boolean
  title: string
  story: string
  alt: string
}

export interface Album {
  id: string
  date: string
  title: string
  coverId: string
  story: string
}

export interface Child {
  id: string
  name: string
  coverId: string
  wish: string
  letter: string
  entries: { date: string; text: string }[]
}

export interface ArchiveData {
  photos: Photo[]
  albums: Album[]
  children: Child[]
}

/** 数据库适配器可在路由挂载前取回同一份规范化数据。 */
export interface ArchiveRepository {
  load(): Promise<ArchiveData>
}

/** 云存储适配器接收已获授权的文件，返回可用于照片记录的图像引用。 */
export interface PhotoStorage {
  upload(file: File): Promise<{ src: string }>
}
