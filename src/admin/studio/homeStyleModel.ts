import type {
  ChapterEnvironment,
  ChapterId,
  HomeChapter,
  HomeStyle,
  HomeStyleConfig,
  Mood,
} from '../../data/chapters'
import { chapterIds, type Book } from './model.ts'

export const colorFields = { background: '主背景色', blob1: '环境色一', blob2: '环境色二' } as const
export const environmentFields = {
  intensity: '环境光强度',
  warmth: '暖金光晕',
  brightness: '背景亮度',
  grain: '胶片颗粒',
  blur: '背景虚化',
} as const
export type StyleField = 'all' | keyof Mood | keyof ChapterEnvironment
export type ChapterStyle = HomeStyle & { useOwnStyle: boolean }

export function chapterStyle(config: HomeStyleConfig, chapter: HomeChapter): ChapterStyle {
  return (
    config.overrides?.[chapter.id] ?? {
      useOwnStyle: chapter.useOwnStyle === true,
      mood: chapter.mood,
      environment: chapter.environment,
    }
  )
}

export function setChapterStyle(
  config: HomeStyleConfig,
  id: ChapterId,
  value: ChapterStyle,
): HomeStyleConfig {
  return { ...config, overrides: { ...config.overrides, [id]: value } }
}

export function applyGlobalStyle(
  config: HomeStyleConfig,
  book: Book,
  fields: StyleField,
): HomeStyleConfig {
  const overrides = { ...config.overrides }
  for (const id of chapterIds) {
    const chapter = book[id]
    if (!overrides[id] && !chapter.mood && !chapter.environment && !chapter.useOwnStyle) continue
    const previous = chapterStyle(config, chapter)
    const mood = { ...previous.mood }
    const environment = { ...previous.environment }
    if (fields === 'all') {
      overrides[id] = { useOwnStyle: false }
      continue
    }
    if (Object.hasOwn(colorFields, fields)) delete mood[fields as keyof Mood]
    else delete environment[fields as keyof ChapterEnvironment]
    const ownsStyle =
      previous.useOwnStyle && !!(Object.keys(mood).length || Object.keys(environment).length)
    overrides[id] = { useOwnStyle: ownsStyle, mood, environment }
  }
  return { ...config, overrides }
}
