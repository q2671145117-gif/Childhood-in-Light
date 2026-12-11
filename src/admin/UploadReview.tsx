import { useEffect, useMemo, useState } from 'react'
import { client, type CmsItem } from './client'
import { ContentDialog } from './ContentDialog'
import { errorText, labelOf, runContentAction } from './contentActions'
import { privateStorage } from './privateStorage'
import './content.css'

const perPage = 12
async function loadRows(ids: string[]) {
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
    return row && row.status === 'draft' && row.data.visibility !== 'private' ? [row] : []
  })
}

type Props = {
  ids: string[]
  items: CmsItem[]
  onClose: () => void
  onPublished: (ids: string[], receipt: string) => void
}
export default function UploadReview({ ids, items, onClose, onPublished }: Props) {
  const [rows, setRows] = useState<CmsItem[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(0)
  const [consent, setConsent] = useState(false)
  const [selected, setSelected] = useState(new Set<string>())
  const [thumbs, setThumbs] = useState(new Map<string, string>())
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const pages = Math.max(1, Math.ceil(rows.length / perPage))
  const visible = useMemo(() => rows.slice(page * perPage, (page + 1) * perPage), [rows, page])
  const names = useMemo(
    () =>
      new Map(items.filter((i) => i.kind === 'child' && !i.deleted_at).map((i) => [i.id, labelOf(i)])),
    [items],
  )
  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setConsent(false)
    void loadRows(ids)
      .then((result) => {
        if (active) {
          setRows(result)
          setSelected(new Set(result.map((item) => item.id)))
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
  }, [ids, reload])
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
                data.flatMap((i) => (i.path && i.signedUrl ? [[i.path, i.signedUrl] as const] : [])),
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
  async function publish() {
    if (busy || error || !consent || !selected.size) return
    setBusy(true)
    setError('')
    try {
      const approved = rows.filter((row) => selected.has(row.id))
      const result = await runContentAction('cms_change', {
        p_action: 'publish',
        p_consent: true,
        p_targets: approved.map((row) => ({
          kind: 'photo',
          id: row.id,
          expected_updated_at: row.updated_at,
        })),
      })
      if (result?.ok !== true || !result.release_id)
        throw new Error('尚未收到发布回执，请在发布记录中核对。')
      onPublished(
        approved.map((i) => i.id),
        '已发布 ' + approved.length + ' 张照片，发布记录编号 ' + result.release_id + '。',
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
          {rows.length < ids.length && <p>部分记录已移除、已发布或设为仅管理员，已从本次发布中排除。</p>}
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
                      <small>
                        {row.data.takenAt} · {row.data.width} × {row.data.height}
                      </small>
                      <small>
                        {row.data.photographerType === 'child' ? '小小摄影师' : '周老师的镜头'}
                        {row.data.photographerType === 'child' && names.has(row.data.photographerId)
                          ? ' · ' + names.get(row.data.photographerId)
                          : row.data.photographerLabel
                            ? ' · ' + row.data.photographerLabel
                            : ''}
                      </small>
                      {row.data.category && <small>分类 · {row.data.category}</small>}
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
        <button
          className="cms-primary"
          disabled={loading || busy || !!error || !consent || !selected.size || selected.size > 1000}
          onClick={() => void publish()}
        >
          {busy ? '正在发布…' : '确认发布所选（' + selected.size + '）'}
        </button>
      </footer>
      {selected.size > 1000 && <p role="alert">每次最多可发布 1000 张，请减少本次选择。</p>}
    </ContentDialog>
  )
}
