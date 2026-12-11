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
    photographerLabel: settings.photographerType === 'teacher' ? settings.photographerLabel.trim() : '',
    subjectIds: [...new Set(settings.subjectIds)],
    teacherGroup: settings.teacherGroup,
    category: settings.category.trim(),
    theme: themes[0] || '',
    themes,
  }
}
