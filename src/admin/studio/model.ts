import { chapterNames, type ChapterId, type HomeChapter } from '../../data/chapters.ts'
import type { CmsItem } from '../client'

export const chapterIds = Object.keys(chapterNames) as ChapterId[]
export const photoFields = {
  main: 'imageId',
  echo: 'echoId',
  foreground: 'foregroundId',
  background: 'backgroundId',
} as const
export type Slot = keyof typeof photoFields
export type TextPart = 'title' | 'subtitle' | 'line' | 'caption' | 'action'
export type ElementKey = Slot | TextPart
export type Device = 'desktop' | 'tablet' | 'mobile'
export const textNames: Record<TextPart, string> = {
  title: '标题',
  subtitle: '副标题',
  line: '章节说明',
  caption: '摄影图注',
  action: '按钮',
}
export function slots(chapter: ChapterId): Slot[] {
  return chapter === 'opening'
    ? ['main', 'foreground', 'echo', 'background']
    : ['main', 'echo', 'background']
}
export function slotName(slot: Slot, chapter: ChapterId) {
  return slot === 'main'
    ? '主图'
    : slot === 'background'
      ? '环境背景'
      : slot === 'foreground'
        ? '左侧副图'
        : chapter === 'opening'
          ? '右上副图'
          : '副图'
}
export function isSlot(key: ElementKey): key is Slot {
  return Object.hasOwn(photoFields, key)
}
export type Book = Record<ChapterId, HomeChapter>
export function bookFrom(items: CmsItem[]): Book {
  return Object.fromEntries(
    chapterIds.map((id) => {
      const item = items.find((row) => row.kind === 'chapter' && row.id === id && !row.deleted_at)
      const { visibility: _, ...data } = item?.data ?? {}
      return [id, { ...data, id }]
    }),
  ) as Book
}
export function equal(a: unknown, b: unknown): boolean {
  const ordered = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(ordered)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.entries(value)
              .filter(([, v]) => v !== undefined)
              .sort(([k], [j]) => k.localeCompare(j))
              .map(([k, v]) => [k, ordered(v)]),
          )
        : value
  return JSON.stringify(ordered(a)) === JSON.stringify(ordered(b))
}
/** Clearing an edited field restores its default. Don't create a new chapter
 * solely because typing and erasing text also set the document version. */
export function restoreUnchangedChapter(value: HomeChapter, saved: HomeChapter) {
  const fields = (chapter: HomeChapter) => Object.fromEntries(
    Object.entries(chapter).filter(([key, text]) => key !== 'version' && text !== ''),
  )
  return equal(fields(value), fields(saved)) ? saved : value
}
export function uses(book: Book) {
  const map = new Map<string, { chapter: ChapterId; slot: Slot }[]>()
  for (const chapter of chapterIds)
    for (const slot of slots(chapter)) {
      const id = book[chapter][photoFields[slot]]
      if (id) map.set(id, [...(map.get(id) ?? []), { chapter, slot }])
    }
  return map
}
export function checkCuration(book: Book, items: CmsItem[], targets: ChapterId[]) {
  const issues: { text: string; blocking: boolean }[] = []
  const photos = new Map(
    items.filter((row) => row.kind === 'photo' && !row.deleted_at).map((row) => [row.id, row]),
  )
  const usage = uses(book)
  for (const [id, positions] of usage) {
    if (!positions.some((p) => targets.includes(p.chapter))) continue
    const locations = positions
      .map((p) => chapterNames[p.chapter] + '·' + slotName(p.slot, p.chapter))
      .join('、')
    if (!photos.has(id))
      issues.push({ text: locations + ' 的照片已不存在。', blocking: true })
    if (positions.length > 1)
      issues.push({ text: '同一作品使用 ' + positions.length + ' 次：' + locations, blocking: false })
  }
  for (const id of targets) {
    const chapter = book[id]
    for (const device of ['desktop', 'mobile'] as const) {
      const prefs = chapter.layers?.main?.[device]
      const secondary = chapter.layers?.echo?.[device]
      const label = chapterNames[id] + ' · ' + (device === 'desktop' ? '电脑' : '手机')
      if (prefs?.hidden || prefs?.opacity === 0)
        issues.push({ text: label + ' 主图不可见。', blocking: false })
      if (
        prefs &&
        (prefs.scale ?? 1) > 1.3 &&
        (Math.abs(prefs.x ?? 0) > 19 || Math.abs(prefs.y ?? 0) > 19)
      )
        issues.push({ text: label + ' 主图放大并靠近画面边缘，请检查取景。', blocking: false })
      if (
        secondary &&
        prefs &&
        !secondary.hidden &&
        Math.abs((prefs.x ?? 0) - (secondary.x ?? 0)) > 25 &&
        (secondary.scale ?? 1) > 1.2
      )
        issues.push({ text: label + ' 副图靠近主图，请检查遮挡。', blocking: false })
    }
  }
  return issues
}
