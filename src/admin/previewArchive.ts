import type { ArchiveData, Photo } from '../data'
import type { CmsItem } from './client'
import { loadImages } from './studio/privateImages'

/** Only the selected visual assets, date IDs and authorized editing context enter the isolated frame. */
export async function previewMedia(
  items: CmsItem[],
  ids: Set<string>,
  signal: AbortSignal,
  created: string[],
): Promise<ArchiveData> {
  const rows = items.filter((i) => i.kind === 'photo' && ids.has(i.id) && !i.deleted_at && i.media_key)
  const files = ['display', 'focus', 'ambient']
  const paths = rows.flatMap((row) => files.map((file) => row.media_key + '/' + file + '.webp'))
  const links = await loadImages(paths, signal, created)
  const photos: Photo[] = rows.map((row) => {
    const url = (file: string) => links.get(row.media_key + '/' + file + '.webp') ?? ''
    const d = row.data
    return {
      id: row.id,
      src: url('display'),
      originalSrc: url('display'),
      ambientSrc: url('ambient'),
      focusSrc: url('focus'),
      width: d.width,
      height: d.height,
      takenAt: d.takenAt,
      albumId: d.takenAt,
      photographerType: d.photographerType ?? 'teacher',
      photographerId: d.photographerId ?? '',
      photographerLabel: d.photographerLabel,
      subjectIds: [],
      title: d.title ?? '',
      alt: d.alt || d.title || '摄影作品',
      featured: false,
      home: false,
      story: d.story ?? '',
      theme: d.theme ?? '',
    }
  })
  return {
    photos,
    albums: items
      .filter((i) => i.kind === 'album' && !i.deleted_at)
      .map((i) => ({ id: i.id, date: i.id, title: i.data.title || i.id, coverId: '', story: '' })),
    children: items
      .filter((i) => i.kind === 'child' && !i.deleted_at)
      .map((i) => ({
        id: i.id,
        name: i.data.name || '',
        coverId: '',
        wish: '',
        letter: '',
        entries: [],
      })),
  }
}
