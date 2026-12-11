import { useState } from 'react'
import { relatesTo } from './libraryModel'
import { chapterNames } from '../data/chapters'
import { ContentDialog } from './ContentDialog'
import { errorText, hasArchivePublication, labelOf, runContentAction } from './contentActions'
import type { CmsItem, ItemKind } from './client'

export default function PhotoUse({
  photo,
  items,
  close,
  saved,
}: {
  photo: CmsItem
  items: CmsItem[]
  close: () => void
  saved: (message: string) => void
}) {
  const [usage, setUsage] = useState('hero'),
    [chapter, setChapter] = useState('opening'),
    [person, setPerson] = useState('')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const home = usage === 'hero' || usage === 'echo'
  const archivePhoto = hasArchivePublication(photo)
  const sourcePage = photo.data.photographerType === 'child' ? 'young' : 'teacher'
  const albumId = String(photo.data.takenAt)
  const album = items.find((i) => i.kind === 'album' && i.id === albumId && !i.deleted_at)
  const people = items.filter(
    (i) =>
      i.kind === 'child' &&
      !i.deleted_at &&
      i.consented &&
      !!i.published_at &&
      i.data.searchable === true &&
      relatesTo(photo, i.id),
  )
  const duplicates = items
    .filter((i) => i.kind === 'chapter' && !i.deleted_at)
    .flatMap((i) =>
      [
        ['imageId', '主图'],
        ['echoId', '副图'],
        ['foregroundId', '左侧副图'],
        ['backgroundId', '环境图'],
      ]
        .filter(([field]) => i.data[field] === photo.id)
        .map(([, name]) => (chapterNames[i.id as keyof typeof chapterNames] || i.id) + ' · ' + name),
    )
  async function submit() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (photo.deleted_at) throw Error('此照片已归入回收站。')
      if (!home && !archivePhoto) throw Error('此用途需要已向摄影档案公开的照片。')
      let kind: ItemKind = 'chapter',
        id = chapter,
        field = usage === 'hero' ? 'imageId' : 'echoId',
        value: string | boolean = photo.id
      if (usage === 'gallery') {
        kind = 'settings'
        id = 'page-' + sourcePage
        field = 'coverId'
      }
      if (usage === 'album') {
        if (!album) throw Error('对应日期相册暂不可用。')
        kind = 'album'
        id = albumId
        field = 'coverId'
      }
      if (usage === 'child') {
        if (!people.some((c) => c.id === person)) throw Error('请选择有授权且关联的成长册。')
        kind = 'child'
        id = person
        field = 'coverId'
      }
      if (usage === 'featured') {
        kind = 'photo'
        id = photo.id
        field = 'featured'
        value = true
      }
      const record = items.find((row) => row.kind === kind && row.id === id)
      if (record?.deleted_at) throw Error('目标已归入回收站，请先核对。')
      await runContentAction('cms_save_items', {
        p_items: [
          {
            kind,
            id,
            expected_updated_at: record?.updated_at ?? null,
            data: { ...record?.data, [field]: value },
          },
        ],
      })
      saved(home ? '已保存首页图位草稿。' : '已保存展示位置草稿。')
      if (home) location.hash = 'home?chapter=' + chapter
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <ContentDialog title="设置展示位置" close={close} busy={busy}>
      <div className="cms-library-body">
        <strong>{labelOf(photo)}</strong>
        <label>
          用途
          <select value={usage} onChange={(e) => setUsage(e.target.value)}>
            <option value="hero">首页章节主图</option>
            <option value="echo">首页章节副图</option>
            {archivePhoto && (
              <>
                <option value="gallery">
                  {sourcePage === 'young' ? '小小摄影师' : '周老师的镜头'} · 展厅封面
                </option>
                {album && <option value="album">{albumId} · 相册封面</option>}
                {people.length > 0 && <option value="child">已授权成长册封面</option>}
                <option value="featured">精选作品</option>
              </>
            )}
          </select>
        </label>
        {home && (
          <>
            <label>
              选择章节
              <select value={chapter} onChange={(e) => setChapter(e.target.value)}>
                {Object.entries(chapterNames).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {duplicates.length > 0 && <p>已用于 {duplicates.join('、')}。</p>}
            <p>图位会先保存在首页草稿中。可在首页编辑器内确认公开授权并一起发布。</p>
          </>
        )}
        {usage === 'child' && (
          <label>
            关联成长册
            <select value={person} onChange={(e) => setPerson(e.target.value)}>
              <option value="">选择昵称</option>
              {people.map((c) => (
                <option key={c.id} value={c.id}>
                  {labelOf(c)}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      <footer>
        <button disabled={busy} onClick={close}>
          取消
        </button>
        <button
          className="cms-primary"
          disabled={busy || (usage === 'child' && !person)}
          onClick={() => void submit()}
        >
          {home ? '保存并打开首页编辑器' : '保存展示草稿'}
        </button>
      </footer>
    </ContentDialog>
  )
}
