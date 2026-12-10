export const chapterNames = {
  opening: '序章',
  perspectives: '两种目光',
  'little-view': '小小摄影师',
  memories: '时光相册',
  'growth-moments': '成长小册',
  future: '写给未来',
} as const

export type ChapterId = keyof typeof chapterNames
export type Mood = {background: string; blob1: string; blob2: string}
export type HomeChapter = {
  id: ChapterId
  title?: string
  line?: string
  caption?: string
  echoCaption?: string
  foregroundCaption?: string
  imageId?: string
  echoId?: string
  foregroundId?: string
  action?: string
  href?: string
  mood?: Mood
}

const shortText = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) || undefined : undefined

/** Detail links may only point to records in the same projection. Never serialize raw URLs or query strings. */
export function chapterHref(input: unknown, photos: ReadonlySet<string>, albums: ReadonlySet<string>, children: ReadonlySet<string>) {
  if (typeof input !== 'string' || !input.startsWith('/') || /[\\\s]/.test(input)) return undefined
  if (/^\/(teacher|young-photographers|albums|growth|search|updates)?\/?$/.test(input) && !input.startsWith('//')) return input
  if (input.startsWith('/#') && Object.hasOwn(chapterNames, input.slice(2))) return input
  const detail = /^\/(albums|growth|photo)\/\?(date|child|id)=([^&#?]+)$/.exec(input)
  if (!detail) return undefined
  const [, route, key, encoded] = detail
  try {
    const id = decodeURIComponent(encoded)
    const allowed = route === 'albums' && key === 'date' && albums.has(id) ||
      route === 'growth' && key === 'child' && children.has(id) || route === 'photo' && key === 'id' && photos.has(id)
    return allowed ? '/' + route + '/?' + new URLSearchParams({[key]: id}) : undefined
  } catch { return undefined }
}

export function publicChapters(input: unknown, photos: ReadonlySet<string>, albums: ReadonlySet<string> = new Set(), children: ReadonlySet<string> = new Set()): HomeChapter[] {
  const chapters = new Map<ChapterId, HomeChapter>()
  const photoId = (value: unknown) => typeof value === 'string' && photos.has(value) ? value : undefined
  if (!Array.isArray(input)) return []
  for (const row of input) {
    if (!row || typeof row.id !== 'string' || !Object.hasOwn(chapterNames, row.id) || (row.visibility && row.visibility !== 'public')) continue
    const mood = row.mood
    const validColor = (value: unknown) => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)
    const opening = row.id === 'opening'
    chapters.set(row.id, {
      id: row.id, title: shortText(row.title, 80), line: shortText(row.line, 360), action: shortText(row.action, 40),
      href: chapterHref(row.href, photos, albums, children), imageId: photoId(row.imageId), echoId: photoId(row.echoId),
      foregroundId: opening ? photoId(row.foregroundId) : undefined, caption: shortText(row.caption, 120),
      echoCaption: shortText(row.echoCaption, 120), foregroundCaption: opening ? shortText(row.foregroundCaption,120) : undefined,
      mood: mood && [mood.background,mood.blob1,mood.blob2].every(validColor)
        ? { background: mood.background, blob1: mood.blob1, blob2: mood.blob2 } : undefined,
    })
  }
  return [...chapters.values()]
}
