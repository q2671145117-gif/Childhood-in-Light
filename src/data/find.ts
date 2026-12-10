import type { Album, Child, Photo } from './types.ts'

export function searchTerms(query: string) {
  return query.normalize('NFKC').trim().toLocaleLowerCase('zh-CN')
    .replace(/(\d{4})[年/.-](\d{1,2})(?:[月/.-](\d{1,2})日?)?月?/g,
      (_, year: string, month: string, day?: string) => `${year}-${month.padStart(2, '0')}${day ? '-' + day.padStart(2, '0') : ''}`)
    .split(/\s+/).filter(Boolean)
}

export interface SearchDocument {
  id: string
  title: string
  text: string
  searchTitle: string
  dates: string[]
}

type SearchInputs = {
  photos: Photo[]
  albums: Album[]
  children: Child[]
  authorName: (photo: Photo) => string
}

const normalized = (text: string) => text.normalize('NFKC').toLocaleLowerCase('zh-CN')
const entry = (id: string, title: string, terms: string[], dates: string[]): SearchDocument => ({
  id, title, dates, text: normalized(terms.join(' ')), searchTitle: normalized(title),
})

export function searchDocuments({ photos, albums, children, authorName }: SearchInputs) {
  const albumsById = new Map(albums.map(album => [album.id, album]))
  const datesByChild = new Map<string, Set<string>>()
  const photosForSearch = photos.map(photo => {
    for (const id of [...photo.subjectIds, photo.creatorId, photo.photographerType === 'child' ? photo.photographerId : undefined]) {
      if (!id) continue
      const dates = datesByChild.get(id) ?? new Set<string>()
      dates.add(photo.takenAt)
      datesByChild.set(id, dates)
    }
    const album = albumsById.get(photo.albumId)
    return entry(photo.id, photo.title,
      [photo.title, photo.theme, ...(photo.themes ?? []), photo.activity ?? '', album?.title ?? '', authorName(photo)], [photo.takenAt])
  })
  return {
    photos: photosForSearch,
    albums: albums.map(album => entry(album.id, album.title, [album.title], [album.date])),
    children: children.filter(child => child.searchable === true).map(child => entry(child.id, child.name, [child.name],
      [...new Set([...(datesByChild.get(child.id) ?? []), ...child.entries.map(note => note.date)])])),
  }
}

export function findDocuments(documents: SearchDocument[], tokens: string[], from = '', to = '') {
  const matches: { item: SearchDocument; score: number }[] = []
  const dateTerms = tokens.filter(token => /^\d{4}(?:-\d{2}){0,2}$/.test(token))
  const words = tokens.filter(token => !dateTerms.includes(token))
  for (const item of documents) {
    if (!words.every(token => item.text.includes(token))) continue
    const dates = item.dates.filter(date => (!from || date >= from) && (!to || date <= to))
    if ((from || to) && !dates.length) continue
    if (dateTerms.length && !dates.some(date => dateTerms.every(token => date.includes(token)))) continue
    const title = item.searchTitle
    const score = tokens.reduce((points, token) => points + (title === token ? 8 : title.startsWith(token) ? 4 : title.includes(token) ? 2 : 0), 0)
    matches.push({ item, score })
  }
  return matches.sort((a, b) => b.score - a.score).map(match => match.item)
}
