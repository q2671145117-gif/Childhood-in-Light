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
export type LayerKey = 'main' | 'echo' | 'foreground' | 'background'
export type CurationDevice = 'desktop' | 'mobile'
export type TextKey = 'title' | 'subtitle' | 'line' | 'caption' | 'action'
const layerRanges = {
  x:[-30,30], y:[-30,30], scale:[0.5,1.5], rotation:[-16,16], opacity:[0,1],
  depth:[-0.4,0.4], blur:[0,1], focusX:[0,100], focusY:[0,100], zoom:[1,2], z:[-5,5],
} as const
const textRanges = {x:[-30,30], y:[-30,30], size:[0.65,1.45], weight:[300,700], tracking:[-0.05,0.25], leading:[0.95,2]} as const
const environmentRanges = {warmth:[0,1], brightness:[0.5,1.45], grain:[0,1], blur:[0,1], intensity:[0,1.5]} as const
export type LayerStyle = Partial<Record<keyof typeof layerRanges, number>> & {hidden?: boolean}
export type TextStyle = Partial<Record<keyof typeof textRanges, number>> & {
  hidden?:boolean; font?:'sans'|'serif'|'system'; align?:'left'|'center'|'right'; color?:string
}
export type ChapterEnvironment = Partial<Record<keyof typeof environmentRanges, number>>
export type HomeStyle = { mood?: Partial<Mood>; environment?: ChapterEnvironment }
export type HomeStyleConfig = HomeStyle & {
  overrides?: Partial<Record<ChapterId, HomeStyle & {useOwnStyle:boolean}>>
}
type Responsive<T> = Partial<Record<CurationDevice, T>>

export type HomeChapter = HomeStyle & {
  version?: 2
  subtitle?: string
  backgroundId?: string
  layers?: Partial<Record<LayerKey, Responsive<LayerStyle>>>
  typography?: Partial<Record<TextKey, Responsive<TextStyle>>>
  useOwnStyle?: boolean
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
}

const shortText = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) || undefined : undefined

const validColor = (value: unknown): value is string => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)
const object = (value: unknown): value is Record<string,unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

function numbers<K extends string>(input: unknown, ranges: Record<K,readonly [number,number]>): Partial<Record<K,number>> {
  const result: Partial<Record<K,number>> = {}
  if (object(input)) for (const key of Object.keys(ranges) as K[]) {
    const n = input[key]
    if (typeof n === 'number' && Number.isFinite(n)) result[key] = Math.min(ranges[key][1],Math.max(ranges[key][0],n))
  }
  return result
}

function normalizedStyle(input: Record<string,unknown>): HomeStyle {
  const mood: Partial<Mood> = {}
  const source = input.mood
  if (object(source)) for (const key of ['background','blob1','blob2'] as const) {
    const color = source[key]
    if (validColor(color)) mood[key] = color.toLowerCase()
  }
  const environment = numbers(input.environment,environmentRanges)
  return {
    ...(Object.keys(mood).length > 0 && {mood}),
    ...(Object.keys(environment).length > 0 && {environment}),
  }
}

/** Preserve style values separately from whether a chapter is permitted to use them. */
export function homeStyle(input: unknown): HomeStyleConfig | undefined {
  if (!object(input)) return
  const style: HomeStyleConfig = normalizedStyle(input)
  const overrides: NonNullable<HomeStyleConfig['overrides']> = {}
  if (object(input.overrides)) for (const id of Object.keys(chapterNames) as ChapterId[]) {
    const entry = input.overrides[id]
    if (!object(entry) || typeof entry.useOwnStyle !== 'boolean') continue
    overrides[id] = {...normalizedStyle(entry),useOwnStyle:entry.useOwnStyle}
  }
  if (Object.keys(overrides).length) style.overrides = overrides
  return Object.keys(style).length ? style : undefined
}

function layerStyle(input: Record<string,unknown>): LayerStyle {
  return {...numbers(input,layerRanges), ...(typeof input.hidden === 'boolean' && {hidden:input.hidden})}
}
function textStyle(input: Record<string,unknown>): TextStyle {
  return {...numbers(input,textRanges), ...(typeof input.hidden === 'boolean' && {hidden:input.hidden}),
    ...(validColor(input.color) && {color:input.color}),
    ...((input.font === 'sans' || input.font === 'serif' || input.font === 'system') && {font:input.font}),
    ...((input.align === 'left' || input.align === 'center' || input.align === 'right') && {align:input.align})}
}
function responsiveStyles<K extends string,T extends object>(
  input: unknown, keys: readonly K[], normalize: (row:Record<string,unknown>) => T,
): Partial<Record<K,Responsive<T>>> | undefined {
  if (!object(input)) return
  const result: Partial<Record<K,Responsive<T>>> = {}
  for (const key of keys) {
    const entry = input[key]
    if (!object(entry)) continue
    const screen: Responsive<T> = {}
    for (const device of ['desktop','mobile'] as const) {
      if (!object(entry[device])) continue
      const settings = normalize(entry[device])
      if (Object.keys(settings).length) screen[device] = settings
    }
    if (Object.keys(screen).length) result[key] = screen
  }
  return Object.keys(result).length ? result : undefined
}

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

export function chapterPhotoIds(chapters: readonly HomeChapter[]) {
  return new Set(chapters.flatMap(chapter => [chapter.imageId, chapter.echoId, chapter.foregroundId, chapter.backgroundId]
    .filter((id): id is string => id !== undefined)))
}

export function publicChapters(
  input: unknown,
  photos: ReadonlySet<string>,
  albums: ReadonlySet<string> = new Set(),
  children: ReadonlySet<string> = new Set(),
  homePhotos?: ReadonlySet<string>,
): HomeChapter[] {
  const chapters = new Map<ChapterId, HomeChapter>()
  const photoId = (value: unknown) =>
    typeof value === 'string' && (photos.has(value) || homePhotos?.has(value)) ? value : undefined
  if (!Array.isArray(input)) return []
  for (const row of input) {
    if (!row || typeof row.id !== 'string' || !Object.hasOwn(chapterNames, row.id) || (row.visibility && row.visibility !== 'public')) continue
    const opening = row.id === 'opening'
    const layers = responsiveStyles(row.layers, opening ? ['main','echo','foreground','background'] as const : ['main','echo','background'] as const, layerStyle)
    const typography = responsiveStyles(row.typography,['title','subtitle','line','caption','action'] as const,textStyle)
    chapters.set(row.id, {
      ...(row.version === 2 && {version:2 as const}), subtitle:shortText(row.subtitle,80),
      ...(layers && {layers}), ...(typography && {typography}), ...normalizedStyle(row),
      ...(typeof row.useOwnStyle === 'boolean' && {useOwnStyle:row.useOwnStyle}),
      backgroundId:photoId(row.backgroundId),
      id: row.id, title: shortText(row.title, 80), line: shortText(row.line, 360), action: shortText(row.action, 40),
      href: chapterHref(row.href, photos, albums, children), imageId: photoId(row.imageId), echoId: photoId(row.echoId),
      foregroundId: opening ? photoId(row.foregroundId) : undefined, caption: shortText(row.caption, 120),
      echoCaption: shortText(row.echoCaption, 120), foregroundCaption: opening ? shortText(row.foregroundCaption,120) : undefined,
    })
  }
  return [...chapters.values()]
}
