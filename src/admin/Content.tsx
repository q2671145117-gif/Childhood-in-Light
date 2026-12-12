import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCheck, FolderInput, LayoutGrid, List, Plus, Search, SlidersHorizontal } from 'lucide-react'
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
} from './contentActions'
import { BulkEditor } from './BulkEditor'
import ItemEditor from './ItemEditor'
import ChildImport from './ChildImport'
import PhotoInspect from './PhotoInspect'
import PhotoMove from './PhotoMove'
import PhotoUse from './PhotoUse'
import RecordViews from './RecordViews'
import { groupName, keyOf, relatesTo, selectRecord, type GroupBy } from './libraryModel'
import './content.css'

const pageSize = 30
const actionLabels = {
  publish: '发布',
  unpublish: '取消发布',
  trash: '移入回收站',
}
type Action = keyof typeof actionLabels
function isHomeRecord(row: CmsItem) {
  return row.kind === 'chapter' || (row.kind === 'settings' && row.id === 'home-style')
}
function homeRecordRoute(row: CmsItem) {
  return row.kind === 'chapter' ? 'home?chapter=' + row.id : 'home?style=global'
}
function matchesSection(row: CmsItem, section: string) {
  if (row.kind === 'settings' && ['upload', 'upload-presets', 'storage-budget'].includes(row.id))
    return false
  if (section === 'trash') return !!row.deleted_at
  if (row.deleted_at) return false
  switch (section) {
    case 'albums':
      return row.kind === 'album'
    case 'children':
      return row.kind === 'child'
    case 'drafts':
      return row.status === 'draft'
    case 'teacher':
      return row.kind === 'photo' && row.data.photographerType !== 'child'
    case 'young':
      return row.kind === 'photo' && row.data.photographerType === 'child'
    case 'art':
      return row.kind === 'photo' && ['painting', 'handcraft'].includes(row.data.teacherGroup)
    default:
      return row.kind === 'photo'
  }
}

function ReleaseDialog({
  action,
  rows,
  items,
  close,
  saved,
}: {
  action: Action
  rows: CmsItem[]
  items: CmsItem[]
  close: () => void
  saved: (message: string) => void
}) {
  const [completed, setCompleted] = useState(0)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [covers] = useState(() => {
    const pending = new Map<string, CmsItem>()
    const unavailable: CmsItem[] = []
    if (action === 'publish') {
      const photos = new Map(items.filter((row) => row.kind === 'photo').map((row) => [row.id, row]))
      const included = new Set(rows.filter((row) => row.kind === 'photo').map((row) => row.id))
      for (const row of rows) {
        if ((row.kind !== 'album' && row.kind !== 'child') || !row.data.coverId) continue
        const cover = photos.get(row.data.coverId)
        if (!cover || !canUseArchivePhoto(cover)) unavailable.push(row)
        else if (!hasArchivePublication(cover) && !included.has(cover.id)) pending.set(cover.id, cover)
      }
    }
    return { pending: [...pending.values()], unavailable }
  })
  const targets = [...rows, ...covers.pending]
  // Every covering photo and the archive that refers to it must be committed together.
  const atomicCovers =
    action === 'publish' &&
    rows.some((row) => (row.kind === 'album' || row.kind === 'child') && row.data.coverId)
  const oversized = atomicCovers && targets.length > 1000
  async function submit() {
    if (busy || oversized || covers.unavailable.length || (action === 'publish' && !consent)) return
    setBusy(true)
    setError('')
    try {
      let lastRelease
      for (let start = completed; start < targets.length; start += 1000) {
        const batch = targets.slice(start, start + 1000)
        const report = await runContentAction('cms_change', {
          p_action: action,
          p_targets: batch.map(({ kind, id, updated_at }) => ({
            kind,
            id,
            expected_updated_at: updated_at,
          })),
          p_consent: action === 'publish' && consent,
        })
        if (report?.ok !== true) throw new Error('服务尚未确认本次操作。请在发布记录中核对后再试。')
        lastRelease = report.release_id
        setCompleted(start + batch.length)
      }
      saved(
        '已完成“' +
          actionLabels[action] +
          '”，共 ' +
          targets.length +
          ' 项。' +
          (lastRelease ? '发布记录编号 ' + lastRelease + '。' : ''),
      )
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }
  const privateProfiles =
    action === 'publish' && rows.some((row) => row.kind === 'child' && row.data.searchable !== true)
  const privateItems = action === 'publish' && rows.some((row) => row.data.visibility === 'private')
  const changesArchive = rows.some(({ kind }) => kind === 'child' || kind === 'album')
  return (
    <ContentDialog title={actionLabels[action] + ' · ' + rows.length + ' 项'} close={close} busy={busy}>
      <div className="cms-confirm-body">
        {action === 'publish' && (
          <>
            <p>发布后，任何人都可以在公开网站查看获准的影像、图注和档案文字。</p>
            {covers.pending.length > 0 && (
              <div>
                <strong>随相册或成长册公开的封面</strong>
                <ul>
                  {covers.pending.map((photo) => (
                    <li key={photo.id}>{labelOf(photo)}</li>
                  ))}
                </ul>
              </div>
            )}
            <label className="cms-check">
              <input
                type="checkbox"
                checked={consent}
                disabled={busy}
                onChange={(e) => setConsent(e.target.checked)}
              />
              我已逐项核对公开范围，并取得摄影者、作品创作者和出镜儿童监护人所需的公开授权。
            </label>
          </>
        )}
        {(action === 'trash' || action === 'unpublish') && (
          <p>
            公开目录和媒体入口会撤回对应内容。
            {changesArchive && '撤回相册或成长册时，与其关联的已发布照片也会撤回。'}
            访客此前保存的副本仍可保留。
          </p>
        )}
        {privateItems && (
          <p role="alert">所选项目含“仅管理员”档案。请先编辑公开范围并保存，或取消选择私密项目。</p>
        )}
        {privateProfiles && (
          <p role="alert">
            所选成长册中有未授权公开昵称的档案。请先在编辑页核对并勾选“发布后允许通过昵称检索本册”，或取消选择该档案。
          </p>
        )}
        {covers.unavailable.length > 0 && (
          <p role="alert">
            这些档案的封面不适用于摄影档案，请修改封面后再发布。
            {covers.unavailable.map(labelOf).join('、')}
          </p>
        )}
        {oversized && (
          <p role="alert">
            相册和封面必须一起发布。本次含封面共 {targets.length} 项，请分批选择，每批最多 1000 项。
          </p>
        )}
        <details>
          <summary>核对所选项目（{rows.length}）</summary>
          <ul>
            {rows.map((row) => (
              <li key={keyOf(row)}>
                {itemTypes[row.kind]} · {labelOf(row)}
              </li>
            ))}
          </ul>
        </details>
        {completed > 0 && (
          <p role="status">
            已处理 {completed} / {targets.length} 项。
          </p>
        )}
        {error && (
          <p role="alert" className="cms-record-error">
            {error}
          </p>
        )}
      </div>
      <footer>
        <button disabled={busy} onClick={close}>
          取消
        </button>
        <button
          className="cms-primary"
          disabled={
            busy ||
            privateItems ||
            privateProfiles ||
            oversized ||
            !!covers.unavailable.length ||
            (action === 'publish' && !consent)
          }
          onClick={() => void submit()}
        >
          {busy ? '正在处理…' : '确认' + actionLabels[action]}
        </button>
      </footer>
    </ContentDialog>
  )
}

const initialFilters = {
  query: '',
  child: '',
  status: '',
  date: '',
  from: '',
  to: '',
  source: '',
  group: '',
  sort: 'updated',
}
export default function Content({
  section,
  items,
  onDone,
}: {
  section: string
  items: CmsItem[]
  onDone: () => void
}) {
  const photoSection = ['photos', 'teacher', 'young', 'art'].includes(section)
  const uploadHref = section === 'teacher' ? '#upload?source=teacher' : section === 'young' ? '#upload?source=child' : '#upload'
  const [filters, setFilters] = useState(() => ({
    ...initialFilters,
    child:
      section === 'photos' ? new URLSearchParams(location.hash.split('?')[1]).get('child') || '' : '',
  }))
  const [mode, setMode] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem('cms-library-mode') === 'list' ? 'list' : 'grid'
    } catch {
      return 'grid'
    }
  })
  const [size, setSize] = useState(() => {
    try {
      const stored = Number(localStorage.getItem('cms-library-thumbnail-size'))
      return stored >= 116 && stored <= 260 ? stored : 176
    } catch {
      return 176
    }
  })
  const [groupBy, setGroupBy] = useState<GroupBy>('none')
  const [importing, setImporting] = useState(false)
  const [inspecting, setInspecting] = useState<CmsItem | null>(null)
  const [assigning, setAssigning] = useState<CmsItem | null>(null)
  const [moving, setMoving] = useState<CmsItem[] | null>(null)
  const linkedPhoto = useRef(section === 'photos' ? new URLSearchParams(location.hash.split('?')[1]).get('photo') : null)
  const anchor = useRef<string | undefined>(undefined)
  const dirtyPhoto = useRef(false)
  const [inspectorClosed, setInspectorClosed] = useState(false)
  const [inspectorReady, setInspectorReady] = useState(false)
  function canLeavePhoto() {
    return !dirtyPhoto.current || window.confirm('当前照片还有未保存的修改。放弃修改并继续？')
  }
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<{ kind: string; item?: CmsItem } | null>(null)
  const [release, setRelease] = useState<{ action: Action; rows: CmsItem[] } | null>(null)
  const [bulk, setBulk] = useState<CmsItem[] | null>(null)
  const [notice, setNotice] = useState('')
  const [restoreError, setRestoreError] = useState('')
  const [restoring, setRestoring] = useState(false)
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const parents = useMemo(
    () =>
      new Map(
        items.filter((row) => row.kind === 'child' && !row.deleted_at).map((row) => [row.id, row]),
      ),
    [items],
  )
  const photoKeys = useMemo(
    () =>
      new Map(
        items
          .filter((row) => row.kind === 'photo' && !row.deleted_at)
          .map((row) => [row.id, row.media_key]),
      ),
    [items],
  )
  const sectionRows = useMemo(
    () => items.filter((row) => matchesSection(row, section)),
    [items, section],
  )
  const rows = useMemo(() => {
    const query = filters.query.trim().toLocaleLowerCase()
    return sectionRows
      .filter((row) => {
        const data = row.data
        const date = String(data.takenAt || data.date || row.updated_at.slice(0, 10))
        if (
          (filters.status && row.status !== filters.status) ||
          (filters.date && date !== filters.date) ||
          (filters.from && date < filters.from) ||
          (filters.to && date > filters.to)
        )
          return false
        if (
          (filters.source && data.photographerType !== filters.source) ||
          (filters.group && data.teacherGroup !== filters.group)
        )
          return false
        if (filters.child && !relatesTo(row, filters.child)) return false
        if (!query) return true
        const people = [
          data.photographerId,
          data.creatorId,
          ...(Array.isArray(data.subjectIds) ? data.subjectIds : []),
        ].map((id) => parents.get(id)?.data.name)
        return [
          row.id,
          labelOf(row),
          data.title,
          data.name,
          data.activity,
          data.category,
          data.theme,
          ...(Array.isArray(data.themes) ? data.themes : []),
          data.photographerLabel,
          date,
          ...people,
        ]
          .join(' ')
          .toLocaleLowerCase()
          .includes(query)
      })
      .sort((a, b) => {
        if (photoSection && groupBy !== 'none') {
          const l = groupName(a, groupBy),
            r = groupName(b, groupBy)
          const grouping = groupBy === 'date' ? r.localeCompare(l) : l.localeCompare(r, 'zh-CN')
          if (grouping) return grouping
        }
        if (filters.sort === 'name')
          return labelOf(a).localeCompare(labelOf(b), 'zh-CN') || a.id.localeCompare(b.id)
        if (filters.sort === 'updated')
          return b.updated_at.localeCompare(a.updated_at) || a.id.localeCompare(b.id)
        const date = (row: CmsItem) => String(row.data.takenAt || row.data.date || row.updated_at)
        return (
          (filters.sort === 'old' ? date(a).localeCompare(date(b)) : date(b).localeCompare(date(a))) ||
          a.id.localeCompare(b.id)
        )
      })
  }, [filters, parents, sectionRows, photoSection, groupBy])
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const currentPage = Math.min(page, pages)
  const visible = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const requested = visible
    .map((row) => row.media_key || photoKeys.get(row.data.coverId))
    .filter((key): key is string => !!key)
    .join(',')
  useEffect(() => {
    let active = true
    const keys = [...new Set(requested.split(',').filter(Boolean))]
    setThumbs({})
    if (!keys.length) return
    const fetch = () => {
      void privateStorage
        .createSignedUrls(
          keys.map((key) => key + '/thumb.webp'),
          300,
        )
        .then(({ data }) => {
          if (active && data)
            setThumbs(
              Object.fromEntries(
                data
                  .filter((entry) => entry.path && entry.signedUrl)
                  .map((entry) => [entry.path!.split('/')[0], entry.signedUrl!]),
              ),
            )
        })
        .catch(() => {})
    }
    fetch()
    const timer = window.setInterval(fetch, 250_000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [requested])
  const chosen = rows.filter((row) => selected.has(keyOf(row)))
  const chaptersToReview = chosen.filter(isHomeRecord)
  const otherSelected = chosen.filter((row) => !isHomeRecord(row))
  const singlePhoto = photoSection && chosen.length === 1 ? chosen[0] : null
  const hasSinglePhoto = !!singlePhoto
  useEffect(() => {
    if (!hasSinglePhoto || inspectorClosed) {
      setInspectorReady(false)
      return
    }
    // Keep the first click from moving the image out from under a following double-click.
    const timer = window.setTimeout(() => setInspectorReady(true), 240)
    return () => window.clearTimeout(timer)
  }, [hasSinglePhoto, inspectorClosed])
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!dirtyPhoto.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])
  function clearSelection() {
    if (!canLeavePhoto()) return
    setSelected(new Set())
    anchor.current = undefined
  }
  const inspector = singlePhoto && inspectorReady && !inspectorClosed ? singlePhoto : null
  const canMove = section !== 'trash' && chosen.length > 0 && chosen.every((row) => row.kind === 'photo')
  const hasExtraFilters = !!(
    filters.child ||
    filters.status ||
    filters.source ||
    filters.from ||
    filters.to
  )
  useEffect(() => {
    if (section !== 'photos') return
    function byLinkedRecord() {
      if (location.hash.split('?')[0] !== '#photos') return
      const query = new URLSearchParams(location.hash.split('?')[1])
      linkedPhoto.current = query.get('photo')
      const child = query.get('child') || ''
      setFilters((previous) => ({ ...(linkedPhoto.current ? initialFilters : previous), child }))
      setPage(1)
      setSelected(new Set())
      setInspectorClosed(false)
      anchor.current = undefined
    }
    window.addEventListener('hashchange', byLinkedRecord)
    return () => window.removeEventListener('hashchange', byLinkedRecord)
  }, [section])
  useEffect(() => {
    if (!linkedPhoto.current) return
    const index = rows.findIndex((row) => row.id === linkedPhoto.current)
    if (index === -1) return
    const key = keyOf(rows[index])
    linkedPhoto.current = null
    anchor.current = key
    setPage(Math.floor(index / pageSize) + 1)
    setSelected(new Set([key]))
    setInspectorClosed(false)
    setInspectorReady(true)
  }, [rows])
  function filter(key: keyof typeof filters, value: string) {
    if (!canLeavePhoto()) return
    if (section === 'photos') {
      const query = new URLSearchParams(location.hash.split('?')[1])
      if (key === 'child' || query.has('photo')) {
        const child = key === 'child' ? value : filters.child
        history.replaceState(history.state, '', '#photos' + (child ? '?' + new URLSearchParams({ child }) : ''))
      }
    }
    linkedPhoto.current = null
    anchor.current = undefined
    setFilters((old) => ({ ...old, [key]: value }))
    setPage(1)
    setSelected(new Set())
  }
  function pick(row: CmsItem, modifier: { add?: boolean; range?: boolean }) {
    const key = keyOf(row),
      start = anchor.current
    if (singlePhoto && (singlePhoto.id !== row.id || modifier.add || modifier.range) && !canLeavePhoto())
      return
    // A checkbox starts a multi-selection. Keep the wall still while adding more photos.
    setInspectorClosed(!!modifier.add || !!modifier.range)
    setSelected((old) =>
      selectRecord(rows.map(keyOf), old, key, start, !!modifier.add, !!modifier.range),
    )
    if (!modifier.range || !start) anchor.current = key
  }
  function selectPage(add: boolean) {
    if (!canLeavePhoto()) return
    setInspectorClosed(true)
    setSelected((old) => {
      const next = new Set(old)
      for (const item of visible) {
        if (add) next.add(keyOf(item))
        else next.delete(keyOf(item))
      }
      return next
    })
  }
  // Photos use the same derivative checks and private reset as a re-import. Never restore consent.
  async function restoreSelection(targets: CmsItem[]) {
    if (restoring || targets.length === 0) return
    setRestoring(true)
    setNotice('')
    setRestoreError('')
    let restored = 0
    try {
      for (const photos of [true, false]) {
        const rows = targets.filter((row) => (row.kind === 'photo') === photos)
        for (let start = 0; start < rows.length; start += 1000) {
          const batch = rows.slice(start, start + 1000)
          const result = photos
            ? await runContentAction('cms_restore_photos', {
                p_items: batch.map(({ id, updated_at }) => ({ id, expected_updated_at: updated_at })),
              })
            : await runContentAction('cms_change', {
                p_action: 'restore',
                p_consent: false,
                p_targets: batch.map(({ kind, id, updated_at }) => ({ kind, id, expected_updated_at: updated_at })),
              })
          if (result?.ok !== true || (photos && result.moved !== batch.length)) {
            throw new Error('未收到完整恢复回执，请刷新后核对。')
          }
          restored += batch.length
        }
      }
      setSelected(new Set())
      setNotice(`已恢复 ${restored} 项为草稿，未向访客公开。`)
    } catch (cause) {
      setRestoreError((restored ? `已恢复 ${restored} 项。其余记录请核对。` : '') + errorText(cause))
    } finally {
      await onDone()
      setRestoring(false)
    }
  }
  function saved(message: string) {
    setNotice(message)
    setEditing(null)
    setImporting(false)
    setAssigning(null)
    setMoving(null)
    setRelease(null)
    setBulk(null)
    setSelected(new Set())
    onDone()
  }
  function edit(row: CmsItem) {
    if (isHomeRecord(row)) location.hash = homeRecordRoute(row)
    else if (row.kind === 'settings') location.hash = row.id.startsWith('page-') ? 'pages' : 'settings'
    else if (photoSection && row.kind === 'photo') {
      pick(row, {})
      setInspectorReady(true)
    } else setEditing({ kind: row.kind, item: row })
  }
  return (
    <section className={photoSection ? 'cms-records cms-photo-library' : 'cms-records'}>
      <div className="cms-record-work" data-inspector={!!inspector}>
        <div className="cms-record-work-results">
          <div className="cms-record-tools">
            <label className="cms-record-search">
              <Search size={17} />
              <input
                type="search"
                aria-label="搜索当前栏目"
                placeholder={section === 'children' ? '查找孩子昵称' : '搜索标题、日期、活动或昵称'}
                value={filters.query}
                onChange={(e) => filter('query', e.target.value)}
              />
            </label>
            {photoSection && (
              <>
                <label className="cms-library-date">
                  <span>拍摄日期</span>
                  <input
                    type="date"
                    aria-label="按拍摄日期查找照片"
                    value={filters.date}
                    onChange={(e) => filter('date', e.target.value)}
                  />
                </label>
                <select
                  aria-label="作品类别"
                  value={filters.group}
                  onChange={(e) => filter('group', e.target.value)}
                >
                  <option value="">全部类别</option>
                  {Object.entries(photoGroups).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </>
            )}
            <select
              aria-label="排序"
              value={filters.sort}
              onChange={(e) => filter('sort', e.target.value)}
            >
              <option value="updated">最近修改</option>
              <option value="recent">日期从新到旧</option>
              <option value="old">日期从旧到新</option>
              <option value="name">按名称排序</option>
            </select>
            {(section === 'children' || section === 'albums') && (
              <button
                className="cms-primary"
                onClick={() => setEditing({ kind: section === 'children' ? 'child' : 'album' })}
              >
                <Plus size={16} />
                {section === 'children' ? '新建成长册' : '新建日期相册'}
              </button>
            )}
            {section === 'children' && <button onClick={() => setImporting(true)}>表格导入昵称</button>}
            {photoSection && (
              <a className="cms-record-link" href={uploadHref} onClick={(event) => {
                if (!canLeavePhoto()) event.preventDefault()
              }}>
                <Plus size={16} />
                上传照片
              </a>
            )}
          </div>
          {photoSection && (
            <div className="cms-library-bar">
              <div className="cms-mode-switch" aria-label="照片视图">
                {(['grid', 'list'] as const).map((key) => (
                  <button
                    aria-pressed={mode === key}
                    key={key}
                    onClick={() => {
                      setMode(key)
                      try {
                        localStorage.setItem('cms-library-mode', key)
                      } catch {}
                    }}
                  >
                    {key === 'grid' ? <LayoutGrid size={16} /> : <List size={16} />}{' '}
                    {key === 'grid' ? '网格' : '列表'}
                  </button>
                ))}
              </div>
              {mode === 'grid' && (
                <label>
                  缩略图
                  <input
                    aria-label="缩略图大小"
                    type="range"
                    min={116}
                    max={260}
                    step={12}
                    value={size}
                    onChange={(e) => {
                      setSize(+e.target.value)
                      try {
                        localStorage.setItem('cms-library-thumbnail-size', e.target.value)
                      } catch {}
                    }}
                  />
                </label>
              )}
              <select
                aria-label="照片分组"
                value={groupBy}
                onChange={(e) => {
                  setGroupBy(e.target.value as GroupBy)
                  setPage(1)
                  anchor.current = undefined
                }}
              >
                <option value="none">不分组</option>
                <option value="date">按拍摄日期分组</option>
                <option value="activity">按活动分组</option>
              </select>
            </div>
          )}
          <details className="cms-filter-box">
            <summary>
              <SlidersHorizontal size={15} aria-hidden="true" />
              {photoSection ? '更多筛选' : '筛选条件'}
              {hasExtraFilters && <span> · 已启用</span>}
            </summary>
            <div className="cms-filter-controls">
              <label>
                开始日期
                <input
                  type="date"
                  value={filters.from}
                  max={filters.to || undefined}
                  onChange={(e) => filter('from', e.target.value)}
                />
              </label>
              <label>
                结束日期
                <input
                  type="date"
                  value={filters.to}
                  min={filters.from || undefined}
                  onChange={(e) => filter('to', e.target.value)}
                />
              </label>
              {!['trash', 'drafts'].includes(section) && (
                <label>
                  发布状态
                  <select value={filters.status} onChange={(e) => filter('status', e.target.value)}>
                    <option value="">全部状态</option>
                    <option value="draft">草稿</option>
                    <option value="published">已发布</option>
                  </select>
                </label>
              )}
              {photoSection && (
                <>
                  <label>
                    摄影来源
                    <select value={filters.source} onChange={(e) => filter('source', e.target.value)}>
                      <option value="">全部来源</option>
                      <option value="teacher">周老师的镜头</option>
                      <option value="child">小小摄影师</option>
                    </select>
                  </label>
                  <label>
                    关联孩子
                    <select
                      aria-label="按关联孩子查找照片"
                      value={filters.child}
                      onChange={(e) => filter('child', e.target.value)}
                    >
                      <option value="">全部人物</option>
                      {[...parents.values()].map((c) => (
                        <option key={c.id} value={c.id}>
                          {labelOf(c)}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <button
                onClick={() => {
                  if (!canLeavePhoto()) return
                  if (section === 'photos') history.replaceState(history.state, '', '#photos')
                  setFilters(initialFilters)
                  setPage(1)
                  setSelected(new Set())
                  anchor.current = undefined
                }}
              >
                重置条件
              </button>
            </div>
          </details>
          {restoring && <p role="status">正在恢复草稿…</p>}
          {restoreError && <p className="cms-record-error" role="alert">{restoreError}</p>}
          {notice && (
            <p className="cms-record-notice" role="status">
              <CheckCheck size={18} />
              {notice}
              {section === 'trash' && <a className="cms-related" href="#drafts">查看草稿箱</a>}
            </p>
          )}
          <div className="cms-record-count">
            <span>
              共 {rows.length} 项{chosen.length > 0 && ' · 已选 ' + chosen.length + ' 项'}
            </span>
            {photoSection && mode === 'grid' && visible.length > 0 && (
              <button onClick={() => selectPage(!visible.every((row) => selected.has(keyOf(row))))}>
                {visible.every((row) => selected.has(keyOf(row))) ? '取消本页选择' : '本页全选'}
              </button>
            )}
            {rows.length > pageSize && chosen.length < rows.length && (
              <button onClick={() => canLeavePhoto() && setSelected(new Set(rows.map(keyOf)))}>
                选择全部 {rows.length} 项
              </button>
            )}
            {singlePhoto && (
              <button
                className={inspectorClosed ? undefined : 'cms-phone-inspector'}
                aria-controls="cms-photo-information"
                onClick={() => {
                  setInspectorClosed(false)
                  setInspectorReady(true)
                  requestAnimationFrame(() => {
                    if (matchMedia('(max-width: 920px)').matches) {
                      document
                        .getElementById('cms-photo-information')
                        ?.scrollIntoView({ block: 'start' })
                    }
                  })
                }}
              >
                {inspectorClosed ? '打开照片信息' : '查看照片信息'}
              </button>
            )}
          </div>
          {!!chosen.length && (
            <div className="cms-record-actions" aria-label="所选项目操作">
              <strong>已选 {chosen.length} 项</strong>
              {section === 'trash' ? (
                <button disabled={restoring} onClick={() => void restoreSelection(chosen)}>恢复为草稿</button>
              ) : (
                <>
                  {canMove && (
                    <button className="cms-move-trigger" onClick={() => {
                      if (!canLeavePhoto()) return
                      setInspectorClosed(true)
                      setMoving(chosen)
                    }}>
                      <FolderInput size={15} aria-hidden="true" /> 移动到
                    </button>
                  )}
                  {(!photoSection || chosen.length > 1) &&
                    chosen.every((row) => row.kind === 'photo') && (
                      <button onClick={() => setBulk(chosen)}>批量修改</button>
                    )}
                  {chosen.length === 1 && chosen[0].kind === 'photo' && (
                    <button
                      onClick={() => {
                        if (canLeavePhoto()) {
                          setInspectorClosed(true)
                          setAssigning(chosen[0])
                        }
                      }}
                    >
                      设置展示位置
                    </button>
                  )}
                  {chaptersToReview.length > 0 && (
                    <button
                      onClick={() => {
                        if (canLeavePhoto()) {
                          location.hash =
                            chaptersToReview.length === 1
                              ? homeRecordRoute(chaptersToReview[0])
                              : 'home'
                        }
                      }}
                    >
                      在首页编辑器发布
                    </button>
                  )}
                  {otherSelected.length > 0 && (
                    <button
                      onClick={() => {
                        if (canLeavePhoto()) {
                          setInspectorClosed(true)
                          setRelease({ action: 'publish', rows: otherSelected })
                        }
                      }}
                    >
                      {chaptersToReview.length > 0
                        ? '发布其他所选档案'
                        : singlePhoto
                          ? '发布照片'
                          : '发布所选'}
                    </button>
                  )}
                  {chosen.some((row) => !!row.published_at || row.status === 'published') && (
                    <button
                      onClick={() => {
                        if (canLeavePhoto()) {
                          setInspectorClosed(true)
                          setRelease({ action: 'unpublish', rows: chosen })
                        }
                      }}
                    >
                      取消发布
                    </button>
                  )}
                  <button
                    onClick={() => {
                      if (canLeavePhoto()) {
                        setInspectorClosed(true)
                        setRelease({ action: 'trash', rows: chosen })
                      }
                    }}
                  >
                    移入回收站
                  </button>
                </>
              )}
              <button className="cms-clear-picks" onClick={clearSelection}>取消选择</button>
            </div>
          )}
          {rows.length ? (
            <RecordViews
              rows={visible}
              thumbs={thumbs}
              media={(row) => row.media_key || photoKeys.get(row.data.coverId)}
              grid={photoSection && mode === 'grid'}
              size={size}
              selected={selected}
              group={photoSection ? groupBy : 'none'}
              choose={pick}
              selectPage={selectPage}
              inspect={setInspecting}
              trash={section === 'trash'}
              restoring={restoring}
              edit={(row) =>
                section === 'trash' ? void restoreSelection([row]) : edit(row)
              }
            />
          ) : (
            <p className="cms-record-empty">
              {sectionRows.length
                ? '没有找到匹配的档案。可调整搜索词或筛选条件。'
                : section === 'trash'
                  ? '回收站是空的。移入这里的档案可以恢复。'
                  : '这个栏目暂时没有档案。'}
            </p>
          )}
          {rows.length > pageSize && (
            <nav aria-label="档案分页" className="cms-pagination">
              <button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
                上一页
              </button>
              <span>
                第 {currentPage} / {pages} 页
              </span>
              <button disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>
                下一页
              </button>
            </nav>
          )}
        </div>
        {inspector && (
          <ItemEditor
            inline
            key={inspector.id + ':' + inspector.updated_at}
            kind="photo"
            item={inspector}
            items={items}
            close={() => {
              if (canLeavePhoto()) setInspectorClosed(true)
            }}
            onDirtyChange={(dirty) => {
              dirtyPhoto.current = dirty
            }}
            saved={(message) => {
              setNotice(message)
              onDone()
            }}
          />
        )}
      </div>
      {importing && (
        <ChildImport people={[...parents.values()]} close={() => setImporting(false)} saved={saved} />
      )}
      {assigning && (
        <PhotoUse photo={assigning} items={items} close={() => setAssigning(null)} saved={saved} />
      )}
      {moving && <PhotoMove rows={moving} items={items} close={() => setMoving(null)} saved={saved} />}
      {inspecting && (
        <PhotoInspect
          photo={inspecting}
          photos={visible.filter((row) => row.kind === 'photo')}
          close={() => setInspecting(null)}
          edit={section === 'trash' ? undefined : (current) => {
            edit(current)
            setInspecting(null)
          }}
        />
      )}
      {editing && <ItemEditor {...editing} items={items} close={() => setEditing(null)} saved={saved} />}
      {bulk && (
        <BulkEditor
          rows={bulk}
          children={[...parents.values()]}
          close={() => setBulk(null)}
          saved={saved}
        />
      )}
      {release && (
        <ReleaseDialog
          rows={release.rows}
          items={items}
          action={release.action}
          close={() => setRelease(null)}
          saved={saved}
        />
      )}
    </section>
  )
}
