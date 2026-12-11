import { photoTitle } from '../../supabase/functions/_shared/photoTitle.ts'

export type UploadMetadata = {
  photographerType: 'teacher' | 'child'
  photographerLabel: string
  photographerId: string
  subjectIds: string[]
  activity: string
  category: string
  teacherGroup: string
  themes: string
}

export type UploadPreset = { id: string; name: string; fields: UploadMetadata }
export type UploadSettings = UploadMetadata & {
  date: string
  overrideDate: boolean
}

export const uploadDestinations = {
  teacher: '周老师的镜头',
  child: '小小摄影师',
} as const

export const blankUpload: UploadMetadata = {
  photographerType: 'teacher',
  photographerLabel: '',
  photographerId: '',
  subjectIds: [],
  activity: '',
  category: '',
  teacherGroup: 'daily',
  themes: '',
}

const templates = [
  { name: '体育活动', teacherGroup: 'activity', category: '体育活动' },
  { name: '户外游戏', teacherGroup: 'activity', category: '户外游戏' },
  { name: '绘画作品', teacherGroup: 'painting', category: '绘画' },
  { name: '日常生活', teacherGroup: 'daily', category: '日常生活' },
  { name: '小小摄影师', photographerType: 'child' as const },
]

export const suggestedPresets: UploadPreset[] = templates.map(({ name, ...fields }, i) => ({
  id: 'template-' + i,
  name,
  fields: { ...blankUpload, ...fields },
}))

export function templateFields(id: string): Partial<UploadMetadata> | undefined {
  const index = suggestedPresets.findIndex((preset) => preset.id === id)
  if (index < 0) return
  const { name: _, ...fields } = templates[index]
  return fields
}

export function readPresets(data: unknown): UploadPreset[] {
  if (!Array.isArray(data)) return []
  return data.flatMap((row) => {
    if (!row || typeof row.id !== 'string' || typeof row.name !== 'string' || !row.fields) return []
    const fields = { ...blankUpload }
    for (const key of [
      'photographerLabel',
      'photographerId',
      'activity',
      'category',
      'teacherGroup',
      'themes',
    ] as const) {
      if (typeof row.fields[key] === 'string') fields[key] = row.fields[key]
    }
    fields.photographerType = row.fields.photographerType === 'child' ? 'child' : 'teacher'
    fields.subjectIds = Array.isArray(row.fields.subjectIds)
      ? row.fields.subjectIds.filter((id: unknown) => typeof id === 'string')
      : []
    return [{ id: row.id, name: row.name, fields }]
  })
}

/** Presets and imports store roles separately. Never infer identities or publish original filenames. */
export function metadataForPhoto(settings: UploadMetadata, takenAt: string, sequence?: number) {
  const activity = settings.activity.trim()
  const themes = [
    ...new Set(
      settings.themes
        .split(/[,，、]/u)
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  ]
  const suffix = sequence === undefined ? '' : ' · ' + String(sequence).padStart(2, '0')
  return {
    activity,
    title: photoTitle('', activity, takenAt) + suffix,
    photographerType: settings.photographerType,
    photographerId: settings.photographerType === 'child' ? settings.photographerId : '',
    photographerLabel:
      settings.photographerType === 'teacher' ? settings.photographerLabel.trim() : '',
    subjectIds: [...new Set(settings.subjectIds)],
    teacherGroup: settings.teacherGroup,
    category: settings.category.trim(),
    theme: themes[0] || '',
    themes,
  }
}

type StoredMetadata = ReturnType<typeof metadataForPhoto> & { takenAt: string }
const editableFields: Record<keyof UploadSettings, (keyof StoredMetadata)[]> = {
  photographerType: ['photographerType', 'photographerId', 'photographerLabel'],
  photographerId: ['photographerId'],
  photographerLabel: ['photographerLabel'],
  activity: ['activity'],
  subjectIds: ['subjectIds'],
  category: ['category'],
  teacherGroup: ['teacherGroup'],
  themes: ['theme', 'themes'],
  date: ['takenAt'],
  overrideDate: ['takenAt'],
}
const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)

export function uploadSettingsFromPhoto(
  stored: Record<string, unknown>,
  date: string,
  overrideDate: boolean,
): UploadSettings {
  const text = (key: string) => (typeof stored[key] === 'string' ? stored[key] : '')
  const strings = (value: unknown) =>
    Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
  return {
    date,
    overrideDate,
    photographerType: stored.photographerType === 'child' ? 'child' : 'teacher',
    photographerId: text('photographerId'),
    photographerLabel: text('photographerLabel'),
    activity: text('activity'),
    category: text('category'),
    teacherGroup: text('teacherGroup'),
    themes: strings(stored.themes).join('、') || text('theme'),
    subjectIds: strings(stored.subjectIds),
  }
}

/** Retain EXIF precedence, source-specific attribution and other editors’ unrelated changes. */
export function batchMetadataPatch(
  stored: Record<string, unknown>,
  previous: UploadSettings,
  current: UploadSettings,
  edited: (keyof UploadSettings)[],
  takenAt: string,
  detectedDate: string | undefined,
  sequence: number,
  restoredFields?: Record<string, unknown>,
) {
  const fields = new Set(edited.flatMap((key) => editableFields[key]))
  const settings = { ...previous, ...Object.fromEntries(edited.map((key) => [key, current[key]])) }
  const nextDate = fields.has('takenAt')
    ? (settings.overrideDate ? settings.date : detectedDate || settings.date) || takenAt
    : takenAt
  const before = { ...metadataForPhoto(previous, takenAt, sequence), takenAt }
  const next = { ...metadataForPhoto(settings, nextDate, sequence), takenAt: nextDate }
  const patch: Record<string, unknown> = {}
  const conflicts: string[] = []
  for (const field of fields) {
    if (same(before[field], next[field]) || same(stored[field], next[field])) continue
    const expected = restoredFields ? restoredFields[field] : before[field]
    if (!same(stored[field], expected)) conflicts.push(field)
    else patch[field] = next[field]
  }
  if (
    (Object.hasOwn(patch, 'activity') || Object.hasOwn(patch, 'takenAt')) &&
    !restoredFields &&
    stored.title === before.title
  )
    patch.title = next.title
  return { patch, conflicts, settings, takenAt: nextDate }
}
