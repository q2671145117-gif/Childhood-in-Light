import type { HomeChapter } from './chapters.ts'

export type PhotographerType = 'teacher' | 'child'
export type TeacherGroup = 'daily' | 'activity' | 'portrait' | 'painting' | 'handcraft'

export interface Publication {
  visibility?: 'public' | 'private' | 'draft'
  publishedAt?: string
  updatedAt?: string
}

export interface DocumentaryVideo {
  src: string
  poster?: string
  label: string
  captions?: { src: string; srcLang: string; label: string }
}

export interface Photo extends Publication {
  /** Built-in exhibition illustration, distinct from a catalog record. */
  exhibitionAsset?: true
  /** A public image displayed by a home chapter without a public archive record. */
  homeOnly?: true
  id: string
  src: string
  originalSrc?: string
  downloadSrc?: string
  thumbSrc?: string
  /** 响应式副本使用原生 srcset 格式，展示组件按容器提供 sizes。 */
  srcSet?: string
  /** 作者为沉浸式开场指定的取景中心（百分比）。未指定时展示完整原幅。 */
  openingCrop?: { x: number; y: number }
  /** 仅供环境与对焦过渡使用的派生图层。 */
  ambientSrc?: string
  focusSrc?: string
  video?: DocumentaryVideo
  width: number
  height: number
  takenAt: string
  photographerType: PhotographerType
  photographerId: string
  photographerLabel?: string
  creatorId?: string
  subjectIds: string[]
  theme: string
  themes?: string[]
  activity?: string
  category?: string
  galleryCover?: boolean
  downloadAllowed?: boolean
  teacherGroup?: TeacherGroup
  albumId: string
  featured: boolean
  home: boolean
  homeRank?: number
  homePerspective?: boolean
  title: string
  story: string
  alt: string
}

export type HomePhoto = Publication & Pick<Photo,
  'id' | 'width' | 'height' | 'src' | 'originalSrc' | 'thumbSrc' | 'srcSet' | 'ambientSrc' | 'focusSrc' | 'openingCrop'
>

export interface Album extends Publication {
  id: string
  date: string
  title: string
  coverId: string
  story: string
  homeStory?: boolean
}

export interface Child extends Publication {
  id: string
  name: string
  searchable?: boolean
  coverId: string
  wish: string
  letter: string
  entries: (Publication & { date: string; text: string })[]
  homeStory?: boolean
}

export interface ArchiveData {
  presentationVersion?: number
  siteAppearance?: import('../../supabase/functions/_shared/presentation.ts').SiteAppearance
  pageSettings?: import('../../supabase/functions/_shared/presentation.ts').PageSettingsMap
  homeStyle?: import('./chapters.ts').HomeStyleConfig
  chapters?: HomeChapter[]
  homePhotos?: HomePhoto[]
  futurePhotoId?: string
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
