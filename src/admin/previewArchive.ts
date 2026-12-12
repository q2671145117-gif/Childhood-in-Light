import type { Photo } from '../data'
import type { CmsItem } from './client'
import { labelOf } from './contentActions'
import { loadImages } from './studio/privateImages'

/** Keep at most the current chapter book's immutable asset paths in memory.
 * The caller owns the object URLs; signed URLs never leave the loader. */
export async function previewMedia(
  items: CmsItem[],
  ids: Set<string>,
  signal: AbortSignal,
  created: string[],
  links: Map<string, string>,
): Promise<Photo[]> {
  const rows = items.filter((i) => i.kind === 'photo' && ids.has(i.id) && !i.deleted_at && i.media_key)
  const files = ['display', 'focus', 'ambient']
  const paths = new Set(rows.flatMap((row) => files.map((file) => row.media_key + '/' + file + '.webp')))
  for (const [path, url] of links) {
    if (!paths.has(path)) {
      URL.revokeObjectURL(url)
      links.delete(path)
    }
  }
  const missing = [...paths].filter((path) => !links.has(path))
  const loaded = await loadImages(missing, signal, created)
  signal.throwIfAborted()
  for (const [path, url] of loaded) links.set(path, url)
  created.length = 0
  return rows.map((row) => {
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
      title: labelOf(row),
      alt: d.alt || labelOf(row),
      featured: false,
      home: false,
      story: d.story ?? '',
      theme: d.theme ?? '',
    }
  })
}
