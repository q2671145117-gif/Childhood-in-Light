import { useEffect, useMemo, useState } from 'react'
import { client, type CmsItem } from './client'
import PhotoInspect from './PhotoInspect'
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
const sourceOf = (row: CmsItem): Source => (row.data.photographerType === 'child' ? 'child' : 'teacher')
const alreadyPrivate = (row: CmsItem) => row.data.visibility === 'private'
type Attempt = { approved: CmsItem[]; source: Source; remaining: string[] }
type Release = { id: number; created_at: string; targets: unknown }

function lostResponse(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const { code, message } = error as Record<string, unknown>
  return (
    !code &&
    typeof message === 'string' &&
    /failed to fetch|failed to load|networkerror|network request failed|load failed|connection (closed|reset)|request (aborted|timeout)|timed out/i.test(
      message,
    )
  )
}

async function checkPublication({ approved, source }: Attempt) {
  const { data, error: sessionError } = await client.auth.getSession()
  const actor = data.session?.user.id
  if (sessionError) throw sessionError
  if (!actor) throw new Error('登录已过期，请重新登录后核对发布记录。')
  const first = approved[0]
  const expected = new Map(approved.map((row) => [row.id, row]))
  const { data: releases, error } = await client
    .from('cms_releases')
    .select('id,created_at,targets')
    .eq('action', 'publish')
    .eq('status', 'success')
    .eq('actor', actor)
    .eq('consent_confirmed', true)
    // Search by one version in PostgREST to keep even a thousand-photo batch URL small.
    .contains(
      'targets',
      JSON.stringify([{ kind: 'photo', id: first.id, expected_updated_at: first.updated_at }]),
    )
    .order('id', { ascending: false })
    .limit(12)
  if (error) throw error
  const exact = (release: Release) => {
    if (!Array.isArray(release.targets) || release.targets.length !== expected.size) return false
    const ids = new Set<string>()
    for (const target of release.targets) {
      if (
        !target ||
        target.kind !== 'photo' ||
        Object.keys(target).length !== 3 ||
        typeof target.id !== 'string' ||
        !expected.has(target.id) ||
        target.expected_updated_at !== expected.get(target.id)?.updated_at
      )
        return false
      ids.add(target.id)
    }
    return ids.size === expected.size
  }
  const receipt = ((releases ?? []) as Release[]).find(exact)
  const current = await loadUploadPhotos([...expected.keys()])
  if (current.length !== expected.size) return {}
  if (!receipt) {
    const stillDrafts = current.every((row) => {
      const before = expected.get(row.id)
      return (
        before &&
        row.status === 'draft' &&
        !row.published_at &&
        row.updated_at === before.updated_at &&
        row.media_key === before.media_key &&
        row.checksum === before.checksum &&
        row.consented === before.consented &&
        row.data.visibility === before.data.visibility &&
        !row.data.homeOnly
      )
    })
    return { stillDrafts }
  }
  const matches = (row: CmsItem) => {
    const before = expected.get(row.id)
    return (
      before &&
      row.status === 'published' &&
      row.consented &&
      !!row.published_at &&
      row.updated_at === row.published_at &&
      row.updated_at !== before.updated_at &&
      Date.parse(row.published_at) >= Date.parse(receipt.created_at) &&
      row.data.visibility === 'public' &&
      !row.data.homeOnly &&
      sourceOf(row) === source &&
      row.media_key === before.media_key &&
      row.checksum === before.checksum
    )
  }
  return current.every(matches) ? { releaseId: receipt.id } : {}
}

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
  const [inspecting, setInspecting] = useState<CmsItem>()
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(0)
  const [consent, setConsent] = useState(false)
  const [selected, setSelected] = useState(new Set<string>())
  const [thumbs, setThumbs] = useState(new Map<string, string>())
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [excluded, setExcluded] = useState(0)
  const [unconfirmed, setUnconfirmed] = useState<Attempt>()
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
  const imagesReady = !loading && visible.every((row) => thumbs.has(row.media_key + '/thumb.webp'))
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

  function confirmed({ approved, source, remaining }: Attempt, releaseId: number) {
    const published = new Set(approved.map((row) => row.id))
    setUnconfirmed(undefined)
    setError('')
    setRows((previous) => previous.filter((row) => !published.has(row.id)))
    setPage(0)
    choose(new Set(remaining))
    onPublished(
      [...published],
      `已向${uploadDestinations[source]}发布 ${approved.length} 张照片，发布记录编号 ${releaseId}。`,
      remaining.length > 0,
    )
  }

  async function verify(attempt: Attempt) {
    try {
      const { releaseId, stillDrafts } = await checkPublication(attempt)
      if (releaseId) {
        confirmed(attempt, releaseId)
        return
      }
      if (stillDrafts) {
        setUnconfirmed(undefined)
        setConsent(false)
        setError('已核实所选照片仍为原草稿。请重新读取草稿并再次确认公开授权。')
        return
      }
      setError('发布回执未送达，暂未核实本次照片版本已公开。可重新核对发布结果。')
    } catch (error) {
      setError('暂时无法核对发布结果。' + errorText(error))
    }
    setUnconfirmed(attempt)
    setConsent(false)
  }

  async function publish(source: Source) {
    if (!imagesReady || busy || error || unconfirmed || !consent || !selected.size) return
    const approved = selectedRows.filter((row) => sourceOf(row) === source)
    if (!approved.length || approved.length > 1000) return
    const attempt = {
      approved,
      source,
      remaining: selectedRows.filter((row) => sourceOf(row) !== source).map((row) => row.id),
    }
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
      if (result?.ok === true && result.release_id) confirmed(attempt, result.release_id)
      else await verify(attempt)
    } catch (e) {
      if (lostResponse(e)) await verify(attempt)
      else {
        setError(errorText(e))
        setConsent(false)
      }
    } finally {
      setBusy(false)
    }
  }
  async function reread() {
    if (!unconfirmed) {
      setReload((n) => n + 1)
      return
    }
    setBusy(true)
    try {
      await verify(unconfirmed)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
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
                    <button
                      className="cms-review-zoom"
                      type="button"
                      disabled={busy}
                      aria-label={'放大核对' + labelOf(row)}
                      onClick={() => setInspecting(row)}
                    >
                      {url && (
                        <img
                          src={url}
                          alt=""
                          referrerPolicy="no-referrer"
                          onError={() => setError('私密缩略图读取失败，请重新读取草稿。')}
                        />
                      )}
                    </button>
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
                      <span>
                        <strong>{labelOf(row)}</strong>
                        {alreadyPrivate(row) && (
                          <small>当前为仅管理员可见，选中后可重新明确授权。</small>
                        )}
                        <small>
                          {!labelOf(row).includes(row.data.takenAt) && row.data.takenAt + ' · '}
                          {row.data.width} × {row.data.height}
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
                        {row.data.activity && !labelOf(row).includes(row.data.activity) && (
                          <small>活动 · {row.data.activity}</small>
                        )}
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
                disabled={busy || !imagesReady || !!error || !selected.size}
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
            <button disabled={busy} onClick={() => void reread()}>
              {unconfirmed ? '重新核对发布结果' : '重新读取草稿'}
            </button>
          </p>
        )}
        <footer>
          <button disabled={busy} onClick={onClose}>
            {unconfirmed ? '关闭检查' : '保留为草稿'}
          </button>
          {selectedDestinations.map(({ source, count }) => (
            <button
              key={source}
              className="cms-primary"
              disabled={!imagesReady || busy || !!error || !consent || count > 1000}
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
      {inspecting && (
        <PhotoInspect photo={inspecting} photos={rows} close={() => setInspecting(undefined)} />
      )}
    </>
  )
}
