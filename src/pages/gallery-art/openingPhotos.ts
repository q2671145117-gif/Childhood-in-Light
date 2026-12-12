import type { Photo } from '../../data/types'
import type { PageSettings } from '../../../supabase/functions/_shared/presentation'

const capacity = 12

/** Input is the full, authorized collection for one room, independent of its search results. */
export function openingPhotos(room: Photo[], settings?: PageSettings) {
  const byId = new Map(room.map(photo => [photo.id, photo]))
  const selection: Photo[] = []
  const sources = new Set<string>()
  function add(photo?: Photo) {
    if (photo && selection.length < capacity && !sources.has(photo.src)) {
      selection.push(photo)
      sources.add(photo.src)
    }
  }
  add(byId.get(settings?.coverId ?? ''))
  const picks = (settings?.featuredIds ?? []).flatMap(id => byId.get(id) ?? [])
  if (picks.length) {
    picks.forEach(add)
    return selection
  }

  const chronological = [...room].sort((a, b) => b.takenAt.localeCompare(a.takenAt) || a.id.localeCompare(b.id))
  const featured = chronological.filter(photo => photo.galleryCover || photo.featured)
  if (featured.length) {
    featured.filter(photo => photo.galleryCover).forEach(add)
    featured.forEach(add)
  }

  // Keep explicit edits exclusive. Automatic selections can use the other
  // public photos in this room to complete the opening across its history.
  // Sample evenly from unique prints so a large recent upload cannot occupy every slot.
  const remaining = chronological.filter(photo => {
    if (sources.has(photo.src)) return false
    sources.add(photo.src)
    return true
  })
  const count = Math.min(capacity - selection.length, remaining.length)
  for (let i = 0; i < count; i++) {
    const offset = count === 1 ? 0 : Math.round(i * (remaining.length - 1) / (count - 1))
    selection.push(remaining[offset])
  }
  return selection
}
