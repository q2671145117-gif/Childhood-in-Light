import { useEffect, useMemo, useState } from 'react'
import { client, type CmsItem } from './client'
import { ContentDialog } from './ContentDialog'
import { errorText, labelOf, photoGroups, runContentAction } from './contentActions'
import { privateStorage } from './privateStorage'
import { uploadDestinations, type UploadMetadata } from './uploadMetadata'
import './content.css'

const perPage = 12
export async function loadUploadPhotos(ids: string[]) {
  const result = new Map<string, CmsItem>()
  for (let i = 0; i < ids.length; i += 70) {
    const { data, error } = await client
      .from('cms_items')
      .select('*')
      .eq('kind', 'photo')
      .is('deleted_at', null)
      .in('id', ids.slice(i, i + 70))
    if (error) throw error
    for (const row of data as CmsItem[]) result.set(row.id, row)
  }
  return ids.flatMap((id) => {
    const row = result.get(id)
    return row ? [row] : []
  })
}
type Source = UploadMetadata['photographerType']
const sourceOf = (row: CmsItem): Source =>
  row.data.photographerType === 'child' ? 'child' : 'teacher'
const alreadyPrivate = (row: CmsItem) => row.data.visibility === 'private'

type Props = {
  ids: string[]
  mayAuthorize: ReadonlySet<string>
  items: CmsItem[]
  onClose: () => void
  onPublished: (ids: string[], receipt: string, continueReview: boolean) => void
}
export default function UploadReview({ ids, mayAuthorize, items, onClose, onPublished }: Props) {
  const [rows, setRows] = useState<CmsItem[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(0)
  const [consent, setConsent] = useState(false)
  const [selected, setSelected] = useState(new Set<string>())
  const [thumbs, setThumbs] = useState(new Map<string, string>())
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [excluded, setExcluded] = useState(0)
  const pages = Math.max(1, Math.ceil(rows.length / perPage))
  const visible = useMemo(() => rows.slice(page * perPage, (page + 1) * perPage), [rows, page])
  const names = useMemo(
    () =>
      new Map(
        items.filter((i) => i.kind === 'child' && !i.deleted_at).map((i) => [i.id, labelOf(i)]),
      ),
    [items],
  )
  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setConsent(false)
    void loadUploadPhotos(ids)
      .then((fetched) => {
        if (active) {
          const result = fetched.filter(
            (row) =>
              row.status === 'draft' &&
              !row.published_at &&
              !row.data.homeOnly &&
              (!alreadyPrivate(row) || mayAuthorize.has(row.id)),
          )
          setExcluded(ids.length - result.length)
          setRows(result)
          setSelected(new Set(result.filter((row) => !alreadyPrivate(row)).map((item) => item.id)))
          setPage(0)
        }
      })
      .catch((e) => {
        if (active) setError(errorText(e))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [ids, mayAuthorize, reload])
  useEffect(() => {
    let active = true
    setThumbs(new Map())
    const paths = visible.map((i) => i.media_key + '/thumb.webp')
    if (paths.length)
      void privateStorage
        .createSignedUrls(paths, 240)
        .then(({ data }) => {
          if (active && data) {
            setThumbs(
              new Map(
                data.flatMap((i) =>
                  i.path && i.signedUrl ? [[i.path, i.signedUrl] as const] : [],
                ),
              ),
            )
            if (data.some((i) => !i.signedUrl)) setError('部分私密缩略图读取失败，请刷新后重试。')
          } else if (active) setError('私密缩略图读取失败，请刷新后重试。')
        })
        .catch(() => {
          if (active) setError('读取私密缩略图失败，请刷新后重试。')
        })
    return () => {
      active = false
    }
  }, [visible])
  function choose(next: Set<string>) {
    setSelected(next)
    setConsent(false)
  }
  const selectedRows = rows.filter((row) => selected.has(row.id))
  const selectedDestinations = (Object.keys(uploadDestinations) as Source[])
    .map((source) => ({
      source,
      count: selectedRows.filter((row) => sourceOf(row) === source).length,
    }))
    .filter(({ count }) => count > 0)
  async function publish(source: Source) {
    if (busy || error || !consent || !selected.size) return
    const approved = selectedRows.filter((row) => sourceOf(row) === source)
    if (!approved.length || approved.length > 1000) return
    setBusy(true)
    setError('')
    try {
      const result = await runContentAction('cms_publish_upload', {
        p_consent: true,
        p_targets: approved.map((row) => ({
          id: row.id,
          expected_updated_at: row.updated_at,
          ...(alreadyPrivate(row) && mayAuthorize.has(row.id) && { allowPrivate: true }),
        })),
      })
      if (result?.ok !== true || !result.release_id)
        throw new Error('尚未收到发布回执，请在发布记录中核对。')
      const published = new Set(approved.map((row) => row.id))
      const remaining = selectedRows.filter((row) => !published.has(row.id))
      setRows((previous) => previous.filter((row) => !published.has(row.id)))
      setPage(0)
      choose(new Set(remaining.map((row) => row.id)))
      onPublished(
        [...published],
        `已向${uploadDestinations[source]}发布 ${approved.length} 张照片，发布记录编号 ${result.release_id}。`,
        remaining.length > 0,
      )
    } catch (e) {
      setError(errorText(e))
      setConsent(false)
    } finally {
      setBusy(false)
    }
  }
  return (
    <ContentDialog title="检查本批照片" close={onClose} busy={busy}>
      {loading ? (
        <p role="status">正在读取实际保存的草稿…</p>
      ) : (
        <>
          <p>{rows.length} 张可供核对。取消选中的照片会保留为草稿。</p>
          {excluded > 0 && (
            <p>有 {excluded} 张已移除、已发布或公开范围与展厅不同，已从本次发布中排除。</p>
          )}
          {selectedDestinations.length > 0 && (
            <p aria-live="polite">
              {selectedDestinations
                .map(({ source, count }) => `${uploadDestinations[source]} ${count} 张`)
                .join(' · ')}
            </p>
          )}
          <div className="cms-upload-actions">
            <button disabled={busy} onClick={() => choose(new Set(rows.map((i) => i.id)))}>
              选中本批全部
            </button>
            <button disabled={busy} onClick={() => choose(new Set())}>
              取消全部选择
            </button>
          </div>
          <ul className="cms-upload-review">
            {visible.map((row) => {
              const url = thumbs.get(row.media_key + '/thumb.webp')
              const subjects = Array.isArray(row.data.subjectIds)
                ? row.data.subjectIds
                    .map((id: string) => names.get(id))
                    .filter(Boolean)
                    .join('、')
                : ''
              return (
                <li key={row.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.has(row.id)}
                      disabled={busy}
                      onChange={(e) => {
                        const next = new Set(selected)
                        if (e.target.checked) next.add(row.id)
                        else next.delete(row.id)
                        choose(next)
                      }}
                    />
                    {url && <img src={url} alt="" referrerPolicy="no-referrer" />}
                    <span>
                      <strong>{labelOf(row)}</strong>
                      {alreadyPrivate(row) && (
                        <small>当前为仅管理员可见，选中后可重新明确授权。</small>
                      )}
                      <small>
                        {row.data.takenAt} · {row.data.width} × {row.data.height}
                      </small>
                      <small>
                        {uploadDestinations[sourceOf(row)]}
                        {row.data.photographerType === 'child' && names.has(row.data.photographerId)
                          ? ' · ' + names.get(row.data.photographerId)
                          : row.data.photographerLabel
                            ? ' · ' + row.data.photographerLabel
                            : ''}
                      </small>
                      {row.data.category && <small>分类 · {row.data.category}</small>}
                      {photoGroups[row.data.teacherGroup] && (
                        <small>作品类别 · {photoGroups[row.data.teacherGroup]}</small>
                      )}
                      {row.data.activity && <small>活动 · {row.data.activity}</small>}
                      {Array.isArray(row.data.themes) && row.data.themes.length > 0 && (
                        <small>主题 · {row.data.themes.join('、')}</small>
                      )}
                      {subjects && <small>出镜 · {subjects}</small>}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
          {pages > 1 && (
            <div className="cms-upload-actions">
              <button disabled={!page} onClick={() => setPage(page - 1)}>
                上一页
              </button>
              <span>
                {page + 1} / {pages}
              </span>
              <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
                下一页
              </button>
            </div>
          )}
          <label className="cms-check cms-upload-consent">
            <input
              type="checkbox"
              disabled={busy || !selected.size}
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            已逐项核对本次所选影像、文字及关联人物的公开授权，包括所需的监护人授权。
          </label>
        </>
      )}
      {error && (
        <p className="cms-error" role="alert">
          {error}{' '}
          <button disabled={busy} onClick={() => setReload((n) => n + 1)}>
            重新读取草稿
          </button>
        </p>
      )}
      <footer>
        <button disabled={busy} onClick={onClose}>
          保留为草稿
        </button>
        {selectedDestinations.map(({ source, count }) => (
          <button
            key={source}
            className="cms-primary"
            disabled={loading || busy || !!error || !consent || count > 1000}
            onClick={() => void publish(source)}
          >
            发布至{uploadDestinations[source]}
          </button>
        ))}
      </footer>
      {busy && <p role="status">正在发布照片…</p>}
      {selectedDestinations.some(({ count }) => count > 1000) && (
        <p role="alert">每次最多可发布 1000 张，请减少本次选择。</p>
      )}
    </ContentDialog>
  )
}
