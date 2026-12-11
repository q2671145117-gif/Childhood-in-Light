import type { CmsItem } from './client'
import { runContentAction } from './contentActions'

export type PhotoMoveValues = {
  photographerType?: 'teacher' | 'child'
  photographerId?: string
  photographerLabel?: string
  teacherGroup?: string
  category?: string
  takenAt?: string
  activity?: string
  theme?: string
  themes?: string[]
}

export type PhotoMoveResult = { moved: number; publicUpdated: number }
export const photoMoveLimit = 1000

export async function movePhotos(rows: CmsItem[], values: PhotoMoveValues): Promise<PhotoMoveResult> {
  if (rows.length === 0 || rows.length > photoMoveLimit || rows.some((row) => row.kind !== 'photo' || row.deleted_at))
    throw new Error('请选择仍在档案中的照片，每次最多移动 1000 张。')

  const report = await runContentAction('cms_move_photos', {
    p_items: rows.map(({ id, updated_at }) => ({ id, expected_updated_at: updated_at, changes: values })),
  })
  if (report?.ok !== true || !Number.isSafeInteger(report.moved) || !Number.isSafeInteger(report.published) ||
      report.moved < 0 || report.moved > rows.length || report.published < 0 || report.published > report.moved)
    throw new Error('服务尚未确认本次移动，请刷新核对照片位置。')
  return { moved: report.moved, publicUpdated: report.published }
}
