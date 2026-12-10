import { useEffect, useMemo, useState } from 'react'
import { CheckCheck, Image as ImageIcon, Plus, Search } from 'lucide-react'
import type { CmsItem } from './client'
import { privateStorage } from './privateStorage'
import { ContentDialog } from './ContentDialog'
import { errorText, itemTypes, labelOf, photoGroups, runContentAction, statusOf } from './contentActions'
import { BulkEditor } from './BulkEditor'
import ItemEditor from './ItemEditor'
import './content.css'

const pageSize = 30
const actionLabels = {
  publish: '发布',
  unpublish: '取消发布',
  trash: '移入回收站',
  restore: '恢复为草稿',
}
type Action = keyof typeof actionLabels
const keyOf = (item: CmsItem) => item.kind + ':' + item.id
function matchesSection(row: CmsItem, section: string) {
  if (row.kind === 'settings' && row.id === 'upload') return false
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
  close,
  saved,
}: {
  action: Action
  rows: CmsItem[]
  close: () => void
  saved: (message: string) => void
}) {
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit() {
    if (busy || (action === 'publish' && !consent)) return
    setBusy(true)
    setError('')
    try {
      const report = await runContentAction('cms_change', {
        p_action: action,
        p_targets: rows.map(({ kind, id, updated_at }) => ({
          kind,
          id,
          expected_updated_at: updated_at,
        })),
        p_consent: action === 'publish' && consent,
      })
      if (report?.ok !== true) throw new Error('服务尚未确认本次操作。请在发布记录中核对后再试。')
      saved(
        '已完成“' +
          actionLabels[action] +
          '”，共 ' +
          rows.length +
          ' 项。' +
          (report.release_id ? '发布记录编号 ' + report.release_id + '。' : ''),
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
        {action === 'restore' && <p>恢复后可在原栏目继续编辑，再次公开需要重新确认授权。</p>}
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
          disabled={busy || privateItems || privateProfiles || (action === 'publish' && !consent)}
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
  status: '',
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
  const [filters, setFilters] = useState(initialFilters)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<{ kind: string; item?: CmsItem } | null>(null)
  const [release, setRelease] = useState<{ action: Action; rows: CmsItem[] } | null>(null)
  const [bulk, setBulk] = useState<CmsItem[] | null>(null)
  const [notice, setNotice] = useState('')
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
          (filters.from && date < filters.from) ||
          (filters.to && date > filters.to)
        )
          return false
        if (
          (filters.source && data.photographerType !== filters.source) ||
          (filters.group && data.teacherGroup !== filters.group)
        )
          return false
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
  }, [filters, parents, sectionRows])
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
  const photoSection = ['photos', 'teacher', 'young', 'art'].includes(section)
  function filter(key: keyof typeof filters, value: string) {
    setFilters((old) => ({ ...old, [key]: value }))
    setPage(1)
    setSelected(new Set())
  }
  function pick(row: CmsItem) {
    setSelected((old) => {
      const copy = new Set(old)
      const key = keyOf(row)
      if (copy.has(key)) copy.delete(key)
      else copy.add(key)
      return copy
    })
  }
  function saved(message: string) {
    setNotice(message)
    setEditing(null)
    setRelease(null)
    setBulk(null)
    setSelected(new Set())
    onDone()
  }
  function edit(row: CmsItem) {
    if (row.kind === 'chapter') location.hash = 'home'
    else if (row.kind === 'settings') location.hash = row.id === 'future' ? 'future' : 'settings'
    else setEditing({ kind: row.kind, item: row })
  }
  return (
    <section className="cms-records">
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
        <select aria-label="排序" value={filters.sort} onChange={(e) => filter('sort', e.target.value)}>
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
        {photoSection && (
          <a className="cms-record-link" href="#upload">
            <Plus size={16} />
            上传照片
          </a>
        )}
      </div>
      <details className="cms-filter-box">
        <summary>筛选条件</summary>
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
                作品类别
                <select value={filters.group} onChange={(e) => filter('group', e.target.value)}>
                  <option value="">全部类别</option>
                  {Object.entries(photoGroups).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <button
            onClick={() => {
              setFilters(initialFilters)
              setPage(1)
              setSelected(new Set())
            }}
          >
            重置条件
          </button>
        </div>
      </details>
      {notice && (
        <p className="cms-record-notice" role="status">
          <CheckCheck size={18} />
          {notice}
        </p>
      )}
      <div className="cms-record-count">
        <span>
          共 {rows.length} 项{chosen.length > 0 && ' · 已选 ' + chosen.length + ' 项'}
        </span>
        {rows.length > pageSize && rows.length <= 1000 && chosen.length < rows.length && (
          <button onClick={() => setSelected(new Set(rows.map(keyOf)))}>
            选择全部 {rows.length} 项
          </button>
        )}
        {!!chosen.length && <button onClick={() => setSelected(new Set())}>取消选择</button>}
      </div>
      {!!chosen.length && (
        <div className="cms-record-actions" aria-label="所选项目操作">
          {section === 'trash' ? (
            <button onClick={() => setRelease({ action: 'restore', rows: chosen })}>恢复所选</button>
          ) : (
            <>
              {chosen.every((row) => row.kind === 'photo') && (
                <button onClick={() => setBulk(chosen)}>批量修改</button>
              )}
              <button onClick={() => setRelease({ action: 'publish', rows: chosen })}>发布所选</button>
              {chosen.some((row) => !!row.published_at || row.status === 'published') && (
                <button onClick={() => setRelease({ action: 'unpublish', rows: chosen })}>
                  取消发布
                </button>
              )}
              <button onClick={() => setRelease({ action: 'trash', rows: chosen })}>移入回收站</button>
            </>
          )}
        </div>
      )}
      {rows.length ? (
        <div className="cms-record-table-wrap">
          <table className="cms-record-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="选择本页所有项目"
                    checked={visible.every((row) => selected.has(keyOf(row)))}
                    onChange={(e) => {
                      const next = new Set(selected)
                      for (const row of visible) {
                        if (e.target.checked) next.add(keyOf(row))
                        else next.delete(keyOf(row))
                      }
                      setSelected(next)
                    }}
                  />
                </th>
                <th>档案</th>
                <th>日期 / 来源</th>
                <th>状态</th>
                <th>
                  <span className="cms-reader-only">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const media = row.media_key || photoKeys.get(row.data.coverId)
                const thumbnail = media ? thumbs[media] : ''
                const source =
                  row.kind === 'photo'
                    ? row.data.photographerType === 'child'
                      ? '小小摄影师'
                      : '周老师的镜头'
                    : itemTypes[row.kind]
                return (
                  <tr key={keyOf(row)}>
                    <td>
                      <input
                        aria-label={'选择' + labelOf(row)}
                        type="checkbox"
                        checked={selected.has(keyOf(row))}
                        onChange={() => pick(row)}
                      />
                    </td>
                    <td>
                      <div className="cms-record-identity">
                        <span className="cms-record-thumb">
                          {thumbnail ? (
                            <img src={thumbnail} loading="lazy" alt="" />
                          ) : (
                            <ImageIcon size={19} aria-hidden="true" />
                          )}
                        </span>
                        <div>
                          <strong>{labelOf(row)}</strong>
                          <small>{row.data.activity || row.data.category || itemTypes[row.kind]}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div>{row.data.takenAt || row.data.date || row.updated_at.slice(0, 10)}</div>
                      <small>{source}</small>
                    </td>
                    <td>
                      <span className="cms-state-label" data-live={row.status === 'published'}>
                        {statusOf(row)}
                      </span>
                    </td>
                    <td>
                      {section === 'trash' ? (
                        <button
                          onClick={() => {
                            setSelected(new Set([keyOf(row)]))
                            setRelease({ action: 'restore', rows: [row] })
                          }}
                        >
                          恢复
                        </button>
                      ) : (
                        <button onClick={() => edit(row)}>编辑</button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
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
          action={release.action}
          close={() => setRelease(null)}
          saved={saved}
        />
      )}
    </section>
  )
}
