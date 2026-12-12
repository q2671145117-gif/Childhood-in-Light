import { photoTitle } from '../../supabase/functions/_shared/photoTitle.ts'
import { chineseError, client, type CmsItem } from './client'

export const photoGroups: Record<string, string> = {
  daily: '日常纪实',
  activity: '活动现场',
  portrait: '人物肖像',
  painting: '绘画作品',
  handcraft: '手工作品',
}
export const itemTypes: Record<string, string> = {
  photo: '照片',
  child: '成长册',
  album: '日期相册',
  chapter: '首页章节',
  settings: '网站设置',
}

export function labelOf(item: CmsItem) {
  if (item.kind === 'settings' && item.id === 'home-style') return '首页全局样式'
  if (item.kind === 'photo') {
    const { title, activity, takenAt, captionIndex } = item.data
    return photoTitle(title, activity, String(takenAt ?? ''), captionIndex) || '摄影作品'
  }
  return String(item.data.title || item.data.name || item.data.date || item.id)
}

export function statusOf(item: CmsItem) {
  if (item.deleted_at) return '已移入回收站'
  if (item.kind === 'photo' && item.data.homeOnly === true && item.published_at && item.consented) {
    return item.status === 'draft' ? '有新草稿 · 旧版仅首页' : '仅首页'
  }
  if (item.status === 'published') return '已发布'
  return item.published_at ? '有新草稿 · 旧版已发布' : '私密草稿'
}

export function canUseArchivePhoto(row: CmsItem) {
  return (
    row.kind === 'photo' &&
    !row.deleted_at &&
    row.data.homeOnly !== true &&
    row.data.visibility !== 'private'
  )
}

export function hasArchivePublication(row: CmsItem) {
  return canUseArchivePhoto(row) && !!row.published_at && row.consented
}

export function errorText(error: unknown) {
  const msg =
    error && typeof error === 'object' && 'message' in error
      ? String(error.message)
      : String(error ?? '')
  if (/duplicate|unique|23505/i.test(msg)) return '已有相同的记录或文件，请重新选择。'
  if (/conflict|stale|PT409|40001/i.test(msg)) return '记录已在另一处更新，请关闭编辑器并刷新后重试。'
  return chineseError(error, '操作未能完成。请刷新核对记录或查看发布记录后重试。')
}

export async function runContentAction(name: string, params: Record<string, unknown>) {
  const { data, error } = await client.rpc(name, params)
  if (error) throw error
  if (data && data.ok === false) {
    const reference = data.release_id ? ' 可在发布记录中查看第 ' + data.release_id + ' 次操作。' : ''
    throw new Error(errorText(data.error || data.message) + reference)
  }
  return data
}

export function splitThemes(text: string) {
  return [
    ...new Set(
      text
        .split(/[,，、]/u)
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  ]
}
