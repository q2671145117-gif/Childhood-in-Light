import type { Photo } from '../../data/types'

// The upstream timelines target every image position. Leave the catalogue and
// viewer unique, but keep all source file keys populated on a short last page.
// Only previously seen photos from this exact filtered selection can recur.
export function editionSlots(capacity: number) {
  let previous: Photo[] = []
  return (batch: Photo[]) => {
    if (!batch.length) return []
    const available = batch.concat(previous.slice(0, capacity - batch.length))
    previous = available
    return Array.from({ length: capacity }, (_, i) => available[i % available.length])
  }
}
