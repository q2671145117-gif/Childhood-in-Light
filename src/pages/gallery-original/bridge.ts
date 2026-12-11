import type { Photo } from '../../data/types'

export interface ReadingPosition {
  top: number
  loaded: number
}
export interface RoomInput {
  kind: 'teacher' | 'young'
  title: string
  subtitle?: string
  background?: string
  ink?: string
  economy: boolean
  cover?: Photo
  opening: Photo[]
  works: Photo[]
  position?: ReadingPosition
  navigate(action: 'home' | 'grid' | 'list'): void
  open(photo: Photo, trigger: HTMLElement, selection: boolean): void
}
export interface FrameEdition {
  position(): ReadingPosition
  destroy(): void
}
export interface RoomWindow extends Window {
  mountOriginalGallery(input: RoomInput): FrameEdition
}
