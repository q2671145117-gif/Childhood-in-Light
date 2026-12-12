import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import type { CmsItem } from './client'
import { privateStorage } from './privateStorage'
import { ContentDialog } from './ContentDialog'
import {
  canUseArchivePhoto,
  errorText,
  hasArchivePublication,
  itemTypes,
  labelOf,
  photoGroups,
  runContentAction,
  splitThemes,
} from './contentActions'
import { relatesTo } from './libraryModel'
import PeoplePicker from './PeoplePicker'
import { replacePhoto } from './media'

type Entry = { date: string; text: string; visibility?: string; publishedAt?: string }
type Data = CmsItem['data']
type Props = {
  item?: CmsItem
  kind: string
  items: CmsItem[]
  close: () => void
  saved: (message: string) => void
  inline?: boolean
  onDirtyChange?: (dirty: boolean) => void
}
function localDate() {
  const date = new Date()
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export default function ItemEditor({
  item,
  kind,
  items,
  close,
  saved,
  inline = false,
  onDirtyChange,
}: Props) {
  const [values, setValues] = useState<Data>(() => ({
    ...(item?.data ??
      (kind === 'child'
        ? { name: '', entries: [], searchable: false, visibility: 'private' }
        : { date: localDate() })),
  }))
  const defaultTheme = String(
    (item?.data.themes as string[] | undefined)?.join('，') || item?.data.theme || '',
  )
  const [themeInput, setThemeInput] = useState(defaultTheme)
  const [preview, setPreview] = useState('')
  const [previewError, setPreviewError] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [personSearch, setPersonSearch] = useState<Record<string, string>>({})
  const [file, setFile] = useState<File | null>(null)
  const [activityNames, setActivityNames] = useState<Record<string, string>>({})
  const [childId] = useState(() => item?.id ?? crypto.randomUUID())
  const savedFields = useRef({ values, themeInput, file })
  useEffect(() => {
    if (!inline || !item) return
    const before = savedFields.current
    const dirty =
      file !== before.file ||
      themeInput !== before.themeInput ||
      JSON.stringify(values) !== JSON.stringify(before.values)
    onDirtyChange?.(dirty || busy)
    return () => onDirtyChange?.(false)
  }, [inline, item, values, themeInput, file, busy, onDirtyChange])
  const records = useMemo(() => items.filter((row) => !row.deleted_at), [items])
  const children = useMemo(
    () =>
      records
        .filter((row) => row.kind === 'child')
        .sort((a, b) => labelOf(a).localeCompare(labelOf(b), 'zh-CN')),
    [records],
  )
  const albumShots = useMemo(
    () => records.filter((row) => row.kind === 'photo' && row.data.takenAt === values.date),
    [records, values.date],
  )
  const activities = useMemo(
    () => [...new Set(albumShots.map((row) => String(row.data.activity || '')))],
    [albumShots],
  )
  const covers = useMemo(
    () =>
      (kind === 'album' ? albumShots : records.filter((row) => relatesTo(row, childId))).filter(
        canUseArchivePhoto,
      ),
    [records, kind, albumShots, childId],
  )
  const subjectIds: string[] = Array.isArray(values.subjectIds) ? values.subjectIds : []
  const unavailableSubjects = subjectIds.filter((id) => !children.some((child) => child.id === id))
  const entries: Entry[] = Array.isArray(values.entries) ? values.entries : []
  const media =
    kind === 'photo' ? item?.media_key : covers.find((row) => row.id === values.coverId)?.media_key
  const imageVariant = inline ? 'thumb.webp' : 'display.webp'
  useEffect(() => {
    let active = true
    setPreview('')
    setPreviewError('')
    if (file) {
      const objectUrl = URL.createObjectURL(file)
      setPreview(objectUrl)
      return () => URL.revokeObjectURL(objectUrl)
    }
    if (!media) return
    void privateStorage
      .createSignedUrl(media + '/' + imageVariant, 300)
      .then(({ data, error: cause }) => {
        if (!active) return
        if (cause || !data?.signedUrl) setPreviewError('私有预览暂时不可用。')
        else setPreview(data.signedUrl)
      })
      .catch(() => {
        if (active) setPreviewError('无法连接私有媒体库。')
      })
    return () => {
      active = false
    }
  }, [media, file, imageVariant])
  function field(key: string, value: unknown) {
    setValues((previous) => {
      const next = { ...previous, [key]: value }
      if (key === 'visibility' && value === 'pending') delete next.visibility
      return next
    })
  }
  function text(key: string) {
    return typeof values[key] === 'string' ? values[key] : ''
  }
  function input(key: string, label: string, type = 'text', required = false) {
    return (
      <label>
        {label}
        <input
          type={type}
          required={required}
          value={text(key)}
          onChange={(e) => field(key, e.target.value)}
        />
      </label>
    )
  }
  function area(key: string, label: string) {
    return (
      <label className="cms-wide">
        {label}
        <textarea value={text(key)} onChange={(e) => field(key, e.target.value)} rows={3} />
      </label>
    )
  }
  function bool(key: string, label: string) {
    return (
      <label className="cms-check">
        <input
          type="checkbox"
          checked={values[key] === true}
          onChange={(e) => field(key, e.target.checked)}
        />
        {label}
      </label>
    )
  }
  function childSelect(key: string, label: string) {
    return (
      <label>
        {label}
        <input
          type="search"
          aria-label={'搜索' + label}
          placeholder="按昵称过滤"
          value={personSearch[key] ?? ''}
          onChange={(e) => setPersonSearch({ ...personSearch, [key]: e.target.value })}
        />
        <select value={text(key)} onChange={(e) => field(key, e.target.value)}>
          <option value="">未指定</option>
          {text(key) && !children.some((row) => row.id === text(key)) && (
            <option value={text(key)}>旧档案已归入回收站，请重新选择</option>
          )}
          {children
            .filter(
              (row) => row.id === text(key) || labelOf(row).includes((personSearch[key] || '').trim()),
            )
            .map((row) => (
              <option key={row.id} value={row.id}>
                {labelOf(row)}
              </option>
            ))}
        </select>
      </label>
    )
  }
  function updateEntry(index: number, patch: Partial<Entry>) {
    field(
      'entries',
      entries.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)),
    )
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const data = { ...values }
      const id = item?.id || (kind === 'album' ? String(data.date) : childId)
      if (kind === 'photo') {
        data.themes = splitThemes(themeInput)
        data.theme = data.themes[0] || ''
        data.albumId = data.takenAt
      }
      if (kind === 'child' && !String(data.name || '').trim()) throw new Error('请填写成长册昵称。')
      if (file && item) {
        await replacePhoto(file, { id, data, updated_at: item.updated_at }, setProgress)
      } else {
        const updates: Record<string, unknown>[] = [
          { kind, id, data, expected_updated_at: item?.updated_at ?? null },
        ]
        if (kind === 'album') {
          for (const shot of albumShots) {
            const oldName = String(shot.data.activity || '')
            const next = activityNames[oldName]?.trim()
            if (next !== undefined && next !== oldName)
              updates.push({
                kind: 'photo',
                id: shot.id,
                expected_updated_at: shot.updated_at,
                data: { ...shot.data, activity: next },
              })
          }
        }
        await runContentAction('cms_save_items', { p_items: updates })
      }
      savedFields.current = { values, themeInput, file }
      onDirtyChange?.(false)
      saved(
        file
          ? '照片已替换，新的影像已存为私密草稿。'
          : '已保存草稿。新内容等待发布，已撤回的授权立即生效。',
      )
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }
  const fullTitle = (item ? '编辑' : '新建') + (itemTypes[kind] || '档案')
  const form = (
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="cms-fields">
        {preview && (
          <figure className="cms-preview cms-wide">
            <img
              src={preview}
              alt={kind === 'photo' ? '当前照片预览' : '当前封面预览'}
              referrerPolicy="no-referrer"
              onError={() => {
                setPreview('')
                setPreviewError('预览链接已失效，请重新打开编辑器。')
              }}
            />
            <figcaption>{file ? '待替换的照片' : '管理员预览'}</figcaption>
          </figure>
        )}
        {previewError && (
          <p role="status" className="cms-wide">
            {previewError}
          </p>
        )}
        {kind === 'photo' && (
          <>
            <label>
              照片标题
              <input value={text('title')} onChange={(e) => field('title', e.target.value)}
                placeholder={item ? labelOf({ ...item, data: { ...values, title: '' } }) : '自动命名'} />
              <small>留空时按活动和拍摄日期自动命名。</small>
            </label>
            {input('takenAt', '拍摄日期', 'date', true)}
            {input('activity', '活动名称')}
            <label>
              作品类别
              <select
                value={text('teacherGroup')}
                onChange={(e) => field('teacherGroup', e.target.value)}
              >
                <option value="">未分类</option>
                {Object.entries(photoGroups).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <details className="cms-wide cms-photo-more" open={!inline || undefined}>
              <summary>摄影来源、人物与其他信息</summary>
              <div className="cms-photo-extra">
                <label>
                  摄影来源
                  <select
                    value={values.photographerType || 'teacher'}
                    onChange={(e) =>
                      setValues({
                        ...values,
                        photographerType: e.target.value,
                        photographerId: '',
                        photographerLabel: '',
                      })
                    }
                  >
                    <option value="teacher">周老师的镜头</option>
                    <option value="child">小小摄影师</option>
                  </select>
                </label>
                {values.photographerType === 'child'
                  ? childSelect('photographerId', '摄影者昵称')
                  : input('photographerLabel', '摄影者署名')}
                {input('category', '摄影分类')}
                <label>
                  摄影主题（多个用逗号分隔）
                  <input value={themeInput} onChange={(e) => setThemeInput(e.target.value)} />
                </label>
                {childSelect('creatorId', '被摄绘画或手工的创作者')}
                {unavailableSubjects.length > 0 && (
                  <fieldset className="cms-subjects cms-wide">
                    <legend>旧关联</legend>
                    {unavailableSubjects.map((id) => (
                      <label key={id} className="cms-check">
                        <input
                          type="checkbox"
                          checked
                          onChange={() =>
                            field(
                              'subjectIds',
                              subjectIds.filter((value) => value !== id),
                            )
                          }
                        />
                        {items.find((row) => row.kind === 'child' && row.id === id)?.data.name ||
                          '旧档案'}
                        （在回收站中，取消勾选以解除关联）
                      </label>
                    ))}
                  </fieldset>
                )}
                <PeoplePicker
                  people={children}
                  selected={subjectIds}
                  onChange={(ids) => field('subjectIds', ids)}
                />
                {area('story', '照片故事')}
                {area('alt', '图片描述（供屏幕阅读器使用）')}
                {bool('featured', '设为精选作品')}
                {bool('downloadAllowed', '公开作品显示下载按钮')}
                <label className="cms-wide">
                  替换影像文件
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                  <small>保留这张照片的关联记录。保存后需重新确认发布。</small>
                </label>
              </div>
            </details>
          </>
        )}
        {kind === 'album' && (
          <>
            <label>
              拍摄日期
              <input
                type="date"
                value={text('date')}
                required
                disabled={!!item}
                onChange={(e) => field('date', e.target.value)}
              />
            </label>
            {input('title', '相册名称')}
            {area('story', '相册描述')}
            <fieldset className="cms-wide cms-entry-list">
              <legend>当天活动分组 · {albumShots.length} 张</legend>
              {activities.length ? (
                activities.map((name) => (
                  <label key={name}>
                    {name || '未分组'} ·{' '}
                    {albumShots.filter((row) => (row.data.activity || '') === name).length} 张
                    <input
                      value={activityNames[name] ?? name}
                      placeholder="填写活动名称"
                      onChange={(e) => setActivityNames({ ...activityNames, [name]: e.target.value })}
                    />
                  </label>
                ))
              ) : (
                <small>上传这个日期的照片后，会自动归入本相册。</small>
              )}
              {activities.length > 0 && <small>活动组名称会一并保存到组内照片的草稿。</small>}
            </fieldset>
          </>
        )}
        {kind === 'child' && (
          <>
            {input('name', '孩子昵称', 'text', true)}
            {bool('searchable', '发布后允许通过昵称检索本册')}
            {item?.published_at && (
              <small className="cms-wide">
                取消昵称检索授权并保存，会立即撤回本册与关联的公开照片。撤回或修改已公开手记时，旧文字也会先从公开目录中移除。
              </small>
            )}
            {area('wish', '小愿望')}
            {area('letter', '写给未来的话')}
            <fieldset className="cms-entry-list cms-wide">
              <legend>成长手记</legend>
              {entries.map((entry, index) => (
                <div className="cms-entry" key={index}>
                  <label>
                    记录日期
                    <input
                      type="date"
                      value={entry.date}
                      required
                      onChange={(e) => updateEntry(index, { date: e.target.value })}
                    />
                  </label>
                  <label>
                    手记内容
                    <textarea
                      required
                      rows={2}
                      value={entry.text}
                      onChange={(e) => updateEntry(index, { text: e.target.value })}
                    />
                  </label>
                  <label className="cms-check">
                    <input
                      type="checkbox"
                      checked={entry.visibility === 'public'}
                      onChange={(e) =>
                        updateEntry(index, { visibility: e.target.checked ? 'public' : 'private' })
                      }
                    />
                    允许随本册发布此条手记
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      field(
                        'entries',
                        entries.filter((_, i) => i !== index),
                      )
                    }
                  >
                    移除本条
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  field('entries', [...entries, { date: localDate(), text: '', visibility: 'private' }])
                }
              >
                添加成长手记
              </button>
            </fieldset>
          </>
        )}
        {(kind === 'album' || kind === 'child') && (
          <label className="cms-wide">
            封面照片
            <select value={text('coverId')} onChange={(e) => field('coverId', e.target.value)}>
              <option value="">由目录选择</option>
              {text('coverId') && !covers.some((row) => row.id === text('coverId')) && (
                <option value={text('coverId')}>旧封面已移除，请重新选择</option>
              )}
              {covers.map((row) => (
                <option key={row.id} value={row.id}>
                  {labelOf(row)} · {row.data.takenAt}
                  {hasArchivePublication(row)
                    ? row.status === 'draft' && ' · 使用当前公开版本'
                    : ' · 待授权发布'}
                </option>
              ))}
            </select>
            <small>
              {kind === 'child' ? '可选孩子拍摄、出镜或参与作品创作的照片。' : '可选择当天拍摄的照片。'}
              未公开的封面可在发布时统一确认授权。
            </small>
          </label>
        )}
        <label className="cms-wide">
          公开范围
          <select
            value={text('visibility') || (item?.consented ? 'public' : 'pending')}
            onChange={(e) => field('visibility', e.target.value)}
          >
            {!values.visibility && <option value="pending">草稿 · 发布时确认授权</option>}
            <option value="private">私密 · 仅管理员</option>
            <option value="public">可在授权确认后发布</option>
          </select>
          <small>将已公开内容改为私密并保存，会立即撤回其公开版本。</small>
        </label>
      </fieldset>
      {error && (
        <p role="alert" className="cms-record-error">
          {error}
        </p>
      )}
      <footer>
        <span>
          {busy && file
            ? '处理照片 ' + progress + '%'
            : item?.published_at
              ? '公开版本与编辑中的草稿分别保存。'
              : '草稿仅管理员可见。'}
        </span>
        <button type="button" disabled={busy} onClick={close}>
          取消
        </button>
        <button className="cms-primary" disabled={busy}>
          {busy ? '保存中…' : '保存草稿'}
        </button>
      </footer>
    </form>
  )
  return inline ? (
    <aside id="cms-photo-information" className="cms-photo-inspector" aria-label="照片信息">
      <header>
        <h2>照片信息</h2>
        <button
          type="button"
          disabled={busy}
          onClick={close}
          aria-label="收起照片信息"
          title="收起照片信息"
        >
          <X size={16} />
        </button>
      </header>
      {form}
    </aside>
  ) : (
    <ContentDialog title={fullTitle} close={close} busy={busy}>
      {form}
    </ContentDialog>
  )
}
