import { useState, type FormEvent } from 'react'
import type { CmsItem } from './client'
import { ContentDialog } from './ContentDialog'
import { errorText, labelOf, photoGroups } from './contentActions'
import { movePhotos, photoMoveLimit, type PhotoMoveResult, type PhotoMoveValues } from './photoMoveActions'
import './content.css'

export type { PhotoMoveValues } from './photoMoveActions'

type Destination = '' | 'teacher' | 'child' | 'category' | 'album'
const keep = '__keep__'

export default function PhotoMove({ rows, items, initial, title, close, saved, continueWithoutChanges }: {
  rows: CmsItem[]
  items: CmsItem[]
  initial?: PhotoMoveValues
  title?: string
  close: () => void
  saved: (message: string, result: PhotoMoveResult) => void
  continueWithoutChanges?: () => void
}) {
  const [destination, setDestination] = useState<Destination>(() =>
    initial?.photographerType ?? (initial?.teacherGroup || initial?.category ? 'category' : initial?.takenAt ? 'album' : ''),
  )
  const [photographer, setPhotographer] = useState(initial?.photographerId ?? keep)
  const [signature, setSignature] = useState(initial?.photographerLabel ?? '')
  const [group, setGroup] = useState(initial?.teacherGroup ?? keep)
  const [category, setCategory] = useState(initial?.category ?? '')
  const [date, setDate] = useState(initial?.takenAt ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const includesPublic = rows.some((row) => row.consented && !!row.published_at)
  const authorizedPhotographer = (row: CmsItem) => row.consented && !!row.published_at && row.data.searchable === true
  const photographers = items.filter((row) => row.kind === 'child' && !row.deleted_at)
    .sort((a, b) => labelOf(a).localeCompare(labelOf(b), 'zh-CN'))
  const album = date ? items.find((row) => row.kind === 'album' && row.id === date) : undefined
  const oversized = rows.length > photoMoveLimit
  const validPhotographer = !photographer || photographer === keep || photographers.some((row) =>
    row.id === photographer && (!includesPublic || authorizedPhotographer(row)),
  )
  const ready = Boolean(destination && !oversized && rows.length > 0 &&
    (destination !== 'child' || validPhotographer) && (destination !== 'album' || (date && !album?.deleted_at)) &&
    (destination !== 'category' || group !== keep || category.trim()))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || busy) return
    let values: PhotoMoveValues
    if (destination === 'teacher') values = { photographerType: 'teacher', ...(signature.trim() && { photographerLabel: signature.trim() }) }
    else if (destination === 'child') values = { photographerType: 'child', ...(photographer !== keep && { photographerId: photographer }) }
    else if (destination === 'album') values = { takenAt: date }
    else values = { ...(group !== keep && { teacherGroup: group }), ...(category.trim() && { category: category.trim() }) }

    setBusy(true)
    setError('')
    try {
      const result = await movePhotos(rows, values)
      if (result.moved === 0) saved('所选照片已在这个位置。', result)
      else saved('已移动 ' + result.moved + ' 张照片。' + (result.publicUpdated ? '已同步 ' + result.publicUpdated + ' 张公开作品。' : ''), result)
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
          <p>{rows.length === 1 ? labelOf(rows[0]) : '已选 ' + rows.length + ' 张照片'}</p>
          <label>
            目标位置
            <select autoFocus required value={destination} onChange={(event) => {
              setDestination(event.target.value as Destination)
              setError('')
            }}>
              <option value="">选择目的地</option>
              <option value="teacher">周老师的镜头</option>
              <option value="child">小小摄影师</option>
              <option value="category">摄影类别</option>
              <option value="album">指定日期相册</option>
            </select>
          </label>
          {destination === 'child' && (
            <label>
              摄影者（可选）
              <select value={photographer} onChange={(event) => setPhotographer(event.target.value)}>
                <option value={keep}>保留已有摄影者</option>
                <option value="">暂不关联</option>
                {photographers.map((row) => {
                  const authorized = authorizedPhotographer(row)
                  return <option key={row.id} value={row.id} disabled={includesPublic && !authorized}>
                    {labelOf(row)}{includesPublic && !authorized ? '（仅管理员）' : ''}
                  </option>
                })}
              </select>
              <small>{validPhotographer ? '仅获授权公开的昵称会显示在网站。' : '请选择获公开授权的摄影者，或暂不关联。'}</small>
            </label>
          )}
          {destination === 'teacher' && (
            <label>
              摄影者署名（可选）
              <input value={signature} onChange={(event) => setSignature(event.target.value)} maxLength={80} placeholder="留空沿用已有老师署名" />
            </label>
          )}
          {destination === 'category' && (
            <>
              <label>
                作品类别
                <select value={group} onChange={(event) => setGroup(event.target.value)}>
                  <option value={keep}>保留作品类别</option>
                  <option value="">未分类</option>
                  {Object.entries(photoGroups).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                </select>
              </label>
              <label>
                摄影分类（可选）
                <input value={category} onChange={(event) => setCategory(event.target.value)} maxLength={80} placeholder="留空沿用原值" />
              </label>
            </>
          )}
          {destination === 'album' && (
            <label>
              拍摄日期
              <input type="date" required value={date} onChange={(event) => setDate(event.target.value)} />
              {!date ? null : album && !album.deleted_at ? <small>目标相册 · {labelOf(album)}</small>
                : album?.deleted_at ? <small>该日期相册在回收站中。</small> : <small>将为所选日期建立相册。</small>}
            </label>
          )}
          {destination && <small>已有公开版本会同步更新归档，私密草稿仍为草稿。</small>}
          {oversized && <p role="alert">每次最多移动 {photoMoveLimit} 张照片，请缩小选择范围。</p>}
          {error && <p className="cms-record-error" role="alert">{error}</p>}
        </fieldset>
        <footer>
          <button type="button" disabled={busy} onClick={close}>取消</button>
          {continueWithoutChanges && <button type="button" disabled={busy} onClick={continueWithoutChanges}>保留原归类</button>}
          <button className="cms-primary" type="submit" disabled={!ready || busy}>{busy ? '正在移动…' : '确认移动'}</button>
        </footer>
      </form>
    </ContentDialog>
  )
}
