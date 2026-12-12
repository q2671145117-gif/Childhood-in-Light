import { useState, type FormEvent } from 'react'
import type { CmsItem } from './client'
import { ContentDialog } from './ContentDialog'
import { errorText, labelOf, photoGroups } from './contentActions'
import {
  movePhotos,
  photoMoveLimit,
  type PhotoMoveResult,
  type PhotoMoveValues,
} from './photoMoveActions'
import './content.css'

export type { PhotoMoveValues } from './photoMoveActions'

type Destination = '' | 'teacher' | 'child'
const keep = '__keep__'

export default function PhotoMove({
  rows,
  items,
  initial,
  title,
  close,
  saved,
  continueWithoutChanges,
}: {
  rows: CmsItem[]
  items: CmsItem[]
  initial?: PhotoMoveValues
  title?: string
  close: () => void
  saved: (message: string, result: PhotoMoveResult) => void
  continueWithoutChanges?: () => void
}) {
  const [destination, setDestination] = useState<Destination>(() => initial?.photographerType ?? '')
  const [photographer, setPhotographer] = useState(initial?.photographerId ?? keep)
  const [signature, setSignature] = useState(initial?.photographerLabel ?? '')
  const [group, setGroup] = useState(initial?.teacherGroup ?? keep)
  const [category, setCategory] = useState(initial?.category ?? '')
  // A fallback date in the upload form must not silently refile a public photo.
  const [date, setDate] = useState('')
  const [activity, setActivity] = useState('')
  const publicCount = rows.filter((row) => row.consented && row.published_at).length
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const includesPublic = publicCount > 0
  const authorizedPhotographer = (row: CmsItem) =>
    row.consented && !!row.published_at && row.data.searchable === true
  const photographers = items
    .filter((row) => row.kind === 'child' && !row.deleted_at)
    .sort((a, b) => labelOf(a).localeCompare(labelOf(b), 'zh-CN'))
  const album = date ? items.find((row) => row.kind === 'album' && row.id === date) : undefined
  const oversized = rows.length > photoMoveLimit
  const validPhotographer =
    !photographer ||
    photographer === keep ||
    photographers.some(
      (row) => row.id === photographer && (!includesPublic || authorizedPhotographer(row)),
    )
  const values: PhotoMoveValues = {
    ...(destination && { photographerType: destination }),
    ...(destination === 'teacher' && signature.trim() && { photographerLabel: signature.trim() }),
    ...(destination === 'child' && photographer !== keep && { photographerId: photographer }),
    ...(date && { takenAt: date }),
    ...(group !== keep && { teacherGroup: group }),
    ...(category.trim() && { category: category.trim() }),
    ...(activity.trim() && { activity: activity.trim() }),
  }
  const ready =
    !oversized &&
    rows.length > 0 &&
    !album?.deleted_at &&
    (destination !== 'child' || validPhotographer) &&
    Object.keys(values).length > 0

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await movePhotos(rows, values)
      if (result.moved === 0) saved('所选照片已在这个位置。', result)
      else
        saved(
          '已移动 ' +
            result.moved +
            ' 张照片。' +
            (result.publicUpdated ? '已同步 ' + result.publicUpdated + ' 张公开作品。' : ''),
          result,
        )
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ContentDialog title={title || '移动到'} close={close} busy={busy} closeButton={false}>
      <form onSubmit={submit}>
        <fieldset className="cms-library-body cms-photo-move" disabled={busy}>
          <p>
            {rows.length === 1 ? labelOf(rows[0]) : '已选 ' + rows.length + ' 张照片'} · {publicCount}{' '}
            张已公开
          </p>
          <div className="cms-move-destinations" role="group" aria-label="目标展厅">
            {(['', 'teacher', 'child'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={destination === value}
                onClick={() => {
                  setDestination(value)
                  setError('')
                }}
              >
                {value === 'child' ? '小小摄影师' : value === 'teacher' ? '周老师的镜头' : '保留原展厅'}
              </button>
            ))}
          </div>
          {destination === 'child' && (
            <label>
              摄影者（可选）
              <select value={photographer} onChange={(event) => setPhotographer(event.target.value)}>
                <option value={keep}>保留已有摄影者</option>
                <option value="">暂不关联</option>
                {photographers.map((row) => {
                  const authorized = authorizedPhotographer(row)
                  return (
                    <option key={row.id} value={row.id} disabled={includesPublic && !authorized}>
                      {labelOf(row)}
                      {includesPublic && !authorized ? '（仅管理员）' : ''}
                    </option>
                  )
                })}
              </select>
              <small>
                {validPhotographer
                  ? '仅获授权公开的昵称会显示在网站。'
                  : '请选择获公开授权的摄影者，或暂不关联。'}
              </small>
            </label>
          )}
          {destination === 'teacher' && (
            <label>
              摄影者署名（可选）
              <input
                value={signature}
                onChange={(event) => setSignature(event.target.value)}
                maxLength={80}
                placeholder="留空沿用已有老师署名"
              />
            </label>
          )}
          <div className="cms-move-fields">
            <label>
              作品类别
              <select value={group} onChange={(event) => setGroup(event.target.value)}>
                <option value={keep}>保留作品类别</option>
                <option value="">未分类</option>
                {Object.entries(photoGroups).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              摄影分类（可选）
              <input
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                maxLength={80}
                placeholder="留空沿用原值"
              />
            </label>
            <label>
              活动名称
              <input
                value={activity}
                onChange={(event) => setActivity(event.target.value)}
                maxLength={160}
                placeholder="留空沿用原值"
              />
            </label>
            <label>
              移至日期相册
              <input
                type="date"
                aria-label="移至日期相册"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
          </div>
          {date ? (
            <small>
              拍摄日期将改为 {date}。
              {album?.deleted_at
                ? '请先从回收站恢复该日期相册。'
                : album
                  ? '目标相册 · ' + labelOf(album)
                  : '将建立对应相册。'}
            </small>
          ) : initial?.takenAt ? (
            <button type="button" onClick={() => setDate(initial.takenAt!)}>
              使用本批拍摄日 {initial.takenAt}
            </button>
          ) : null}
          {(date || activity.trim()) && rows.some((row) => row.data.title) && (
            <small>已填写的照片标题将保留原文，标题中的日期与活动不会自动改写。</small>
          )}
          <small>
            留空的项目保持原样。
            {includesPublic
              ? '公开作品会立即同步以上改动，其他草稿内容不会发布。'
              : '本次只整理草稿，不会公开照片。'}
          </small>
          {oversized && <p role="alert">每次最多移动 {photoMoveLimit} 张照片，请缩小选择范围。</p>}
          {error && (
            <p className="cms-record-error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            取消
          </button>
          {continueWithoutChanges && (
            <button type="button" disabled={busy} onClick={continueWithoutChanges}>
              保留原归类
            </button>
          )}
          <button className="cms-primary" type="submit" disabled={!ready || busy}>
            {busy ? '正在移动…' : '确认移动'}
          </button>
        </footer>
      </form>
    </ContentDialog>
  )
}
