import { useEffect, useMemo, useState } from 'react'
import { chapterNames, type ChapterId } from '../../data/chapters'
import type { ArchiveData } from '../../data'
import { ContentDialog } from '../ContentDialog'
import { client, type CmsItem } from '../client'
import { errorText, labelOf } from '../contentActions'
import Audit from './Audit'
import { equal, photoFields, slotName, slots } from './model'
import { loadImages } from './privateImages'
import {
  photosForRelease,
  promotedPhotos,
  promotionChoice,
  releaseLinks,
  releasePhotos,
  type ChapterWrite,
  type Choice,
  type HomeStyleWrite,
  type ReleasePhoto,
  type ReleasePlan,
} from './release'

type Props = {
  chapters: ChapterWrite[]
  style?: HomeStyleWrite
  available: ChapterId[]
  styleChanged: boolean
  changeTargets: (ids: ChapterId[], includeStyle: boolean) => void
  working: CmsItem[]
  archive: ArchiveData
  live: ArchiveData | null
  layoutReady: boolean
  layoutHints: string[]
  busy: boolean
  close: () => void
  publish: (photos: ReleasePhoto[]) => Promise<boolean>
}

export default function ReleaseDialog({
  chapters,
  style,
  available,
  styleChanged,
  changeTargets,
  working,
  archive,
  live,
  layoutReady,
  layoutHints,
  busy,
  close,
  publish,
}: Props) {
  const [plan, setPlan] = useState<ReleasePlan | null>(null)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [thumbnails, setThumbnails] = useState(new Map<string, string>())
  const locked = busy || submitting
  useEffect(() => {
    const abort = new AbortController()
    const load = async () => {
      try {
        const response = await client
          .rpc('cms_plan_home_release', { p_items: style ? [...chapters, style] : chapters })
          .abortSignal(abort.signal)
        if (response.error) throw response.error
        const value = response.data as ReleasePlan
        if (!Array.isArray(value?.photos) || !Array.isArray(value?.errors))
          throw new Error('无法核对照片发布状态。')
        if (!abort.signal.aborted) setPlan(value)
      } catch (issue) {
        if (!abort.signal.aborted) setError(errorText(issue))
      }
    }
    void load()
    return () => abort.abort()
  }, [chapters, style])
  const photos = useMemo(
    () => new Map(working.filter((row) => row.kind === 'photo').map((row) => [row.id, row])),
    [working],
  )
  const formalImages = useMemo(
    () =>
      new Map([...(live?.photos ?? []), ...(live?.homePhotos ?? [])].map((photo) => [photo.id, photo])),
    [live],
  )
  const draftImages = useMemo(
    () => new Map([...archive.photos, ...(archive.homePhotos ?? [])].map((photo) => [photo.id, photo])),
    [archive.photos, archive.homePhotos],
  )
  const takenAt = useMemo(
    () => new Map([...photos.values()].map((row) => [row.id, String(row.data.takenAt ?? '')])),
    [photos],
  )
  const targets = useMemo(() => chapters.map(({ id }) => id), [chapters])
  function selectTargets(ids: ChapterId[], includeStyle: boolean) {
    if (!ids.length || locked) return
    // Approval and the server's photo versions apply only to the exact reviewed set.
    setConsent(false)
    setChoices({})
    setPlan(null)
    setError('')
    changeTargets(ids, includeStyle)
  }
  const locations = useMemo(() => {
    const list = new Map<string, string[]>()
    for (const { id, data } of chapters) {
      for (const slot of slots(id)) {
        const photo = data[photoFields[slot]]
        if (!photo) continue
        const place = chapterNames[id] + ' · ' + slotName(slot, id)
        list.set(photo, [...(list.get(photo) ?? []), place])
      }
    }
    return list
  }, [chapters])
  const promotions = plan ? promotedPhotos(plan, choices) : []
  const exceptional = plan?.photos.filter((photo) => photo.status !== 'live' || photo.hasDraft) ?? []
  const previewKeys = exceptional
    .flatMap((photo) => [photo.mediaKey, photo.liveMediaKey])
    .filter((key): key is string => Boolean(key))
    .sort()
    .join(',')
  useEffect(() => {
    const abort = new AbortController()
    const created: string[] = []
    const keys = [...new Set(previewKeys ? previewKeys.split(',') : [])]
    void loadImages(
      keys.map((key) => key + '/thumb.webp'),
      abort.signal,
      created,
    )
      .then((images) => {
        if (!abort.signal.aborted) setThumbnails(images)
      })
      .catch(() => {
        if (!abort.signal.aborted) setThumbnails(new Map())
      })
    return () => {
      abort.abort()
      created.forEach(URL.revokeObjectURL)
    }
  }, [previewKeys])
  const carried = (plan?.photos.length ?? 0) - exceptional.length
  const auditArchive = useMemo(
    () => plan && photosForRelease(archive, live, plan, choices),
    [archive, live, plan, choices],
  )
  const changeList = chapters.map(({ id, data }) => {
    const before = live?.chapters?.find((chapter) => chapter.id === id)
    const reconcile = (values: typeof data) => {
      const group = values as Record<string, unknown>
      return {
        copy: [
          'title',
          'subtitle',
          'line',
          'caption',
          'echoCaption',
          'foregroundCaption',
          'action',
          'href',
        ].map((key) => group[key]),
        photos: slots(id).map((slot) => values[photoFields[slot]]),
        layout: [values.layers, values.typography, values.environment, values.mood],
      }
    }
    if (!live) return { id, message: '' }
    const current = reconcile(data)
    const previous = reconcile({ ...before, visibility: 'public' })
    const labels = [
      !equal(current.photos, previous.photos) && '选片',
      !equal(current.copy, previous.copy) && '文字与按钮',
      !equal(current.layout, previous.layout) && '构图与环境',
    ].filter(Boolean)
    return { id, message: labels.join('、') }
  })
  const auditKey = promotions.map(({ id, scope }) => id + ':' + scope).join('|')
  const links =
    plan && live
      ? releaseLinks(chapters, live.photos, live.albums, live.children, plan, promotions, takenAt)
      : []
  const failedPhotos = plan?.photos.some(
    (photo) =>
      photo.status === 'private' ||
      photo.status === 'missing' ||
      (photo.status === 'needs_publish' && !photo.version) ||
      (photo.status === 'live' && !photo.liveVersion),
  )
  const unverifiedLinks = !live && chapters.some(({ data }) => data.href)
  const blocked = !plan || !!plan.errors.length || !!failedPhotos || links.length > 0 || unverifiedLinks
  async function confirmRelease() {
    if (blocked || !consent || locked) return
    setSubmitting(true)
    setError('')
    try {
      await publish(releasePhotos(plan!, choices))
    } catch (issue) {
      setError(errorText(issue))
    } finally {
      setSubmitting(false)
    }
  }
  return (
    <ContentDialog title="发布首页" close={close} busy={locked} closeButton={false}>
      <div className="studio-release-body">
        <section aria-labelledby="home-release-chapters">
          <h3 id="home-release-chapters">本次发布 · {targets.length} 章</h3>
          <ul className="studio-release-chapters">
            {available.map((id) => (
              <li key={id}>
                <label className="studio-check">
                  {available.length > 1 && (
                    <input
                      type="checkbox"
                      checked={targets.includes(id)}
                      disabled={locked || (targets.length === 1 && targets.includes(id))}
                      aria-label={'发布' + chapterNames[id]}
                      onChange={(event) => selectTargets(
                        event.target.checked ? [...targets, id] : targets.filter((target) => target !== id),
                        !!style,
                      )}
                    />
                  )}
                  {chapterNames[id]}
                  <small>{targets.includes(id) ? changeList.find((item) => item.id === id)?.message : '保留现状'}</small>
                </label>
              </li>
            ))}
            {(styleChanged || style) && (
              <li className="studio-release-style">
                <label className="studio-check">
                  <input type="checkbox" checked={!!style} disabled={locked}
                    onChange={(event) => selectTargets(targets, event.target.checked)} />
                  同时发布首页全局样式 <small>会影响全部六章</small>
                </label>
              </li>
            )}
          </ul>
        </section>
        {plan ? (
          <section aria-labelledby="home-release-photos">
            <h3 id="home-release-photos">需要同步公开的照片</h3>
            {!exceptional.length && (
              <p>{carried ? '所选照片沿用已公开版本。' : '没有新增照片需要同步公开。'}</p>
            )}
            {exceptional.length > 0 && (
              <ul className="studio-release-photos">
                {exceptional.map((photo) => {
                  const row = photos.get(photo.id)
                  const title = photo.title || (row && labelOf(row)) || '摄影作品'
                  const chosen = promotionChoice(photo, choices[photo.id])
                  const isLive = photo.status === 'live'
                  const draftAllowed = photo.canPublishDraft !== false
                  const published = formalImages.get(photo.id)
                  const local = draftImages.get(photo.id)
                  const formalPreview = photo.liveMediaKey
                    ? thumbnails.get(photo.liveMediaKey + '/thumb.webp') ||
                      (published?.publishedAt === photo.liveVersion
                        ? published.thumbSrc || published.src
                        : undefined)
                    : published?.thumbSrc || published?.src
                  const draftPreview = photo.mediaKey
                    ? thumbnails.get(photo.mediaKey + '/thumb.webp') ||
                      (row?.updated_at === photo.version ? local?.src : undefined)
                    : local?.src
                  return (
                    <li key={photo.id} className="studio-release-photo">
                      <div>
                        <strong>{title}</strong>
                        {locations.has(photo.id) && <small>{locations.get(photo.id)!.join('、')}</small>}
                      </div>
                      {(photo.status === 'needs_publish' || (isLive && draftAllowed)) && (
                        <label>
                          {isLive ? '照片版本' : '发布范围'}
                          <select
                            aria-label={(isLive ? '照片版本：' : '发布范围：') + title}
                            value={chosen}
                            disabled={locked}
                            onChange={(event) => {
                              setConsent(false)
                              setChoices({ ...choices, [photo.id]: event.target.value as Choice })
                            }}
                          >
                            {isLive && <option value="reuse">沿用已公开版本</option>}
                            <option value="home">{isLive ? '公开照片草稿 · 仅首页' : '仅首页'}</option>
                            <option value="catalog" disabled={photo.canPublishCatalog === false}>
                              {isLive ? '公开照片草稿 · 首页和摄影档案' : '首页和摄影档案'}
                            </option>
                          </select>
                        </label>
                      )}
                      {isLive && !draftAllowed && <small>沿用已公开版本。最新草稿设为私密。</small>}
                      {(formalPreview || (draftPreview && draftAllowed)) && (
                        <div className="studio-release-previews">
                          {isLive && formalPreview && (
                            <figure data-use={chosen === 'reuse'}>
                              <img src={formalPreview} alt="" />
                              <figcaption>已公开版本</figcaption>
                            </figure>
                          )}
                          {draftPreview && draftAllowed && (
                            <figure data-use={chosen !== 'reuse'}>
                              <img src={draftPreview} alt="" />
                              {isLive && <figcaption>最新照片草稿</figcaption>}
                            </figure>
                          )}
                        </div>
                      )}
                      {isLive && draftAllowed && chosen === 'reuse' && (
                        <small>保留照片的现有公开版本。画布中的新照片草稿会继续保留为草稿。</small>
                      )}
                      {photo.status === 'private' && (
                        <small className="cms-error">此照片设为私密，请更换选片。</small>
                      )}
                      {photo.canPublishCatalog === false &&
                        photo.reason &&
                        (photo.status === 'needs_publish' || (isLive && draftAllowed)) && (
                          <small>{photo.reason}</small>
                        )}
                      {photo.status === 'missing' && (
                        <small className="cms-error">未找到可用照片，请更换选片。</small>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            {!!carried && !!exceptional.length && (
              <p>
                <small>另有 {carried} 张照片沿用已公开版本。</small>
              </p>
            )}
            {promotions.some((photo) => photo.scope === 'catalog') && (
              <p>
                <small>发布到摄影档案的照片也会进入适用的展厅、时光相册和最近更新。</small>
              </p>
            )}
          </section>
        ) : (
          !error && <p role="status">正在核对照片发布状态…</p>
        )}
        {unverifiedLinks && (
          <p className="cms-error" role="alert">尚未读取正式版，无法核对按钮去向。请返回画布重试。</p>
        )}
        {(!!plan?.errors.length || !!links.length) && (
          <ul className="studio-checks" role="alert">
            {[...new Set([...(plan?.errors ?? []), ...links])].map((issue) => (
              <li key={issue} data-block>
                {issue}
              </li>
            ))}
          </ul>
        )}
        {auditArchive && layoutReady && (
          <Audit key={auditKey} archive={style ? auditArchive : { ...auditArchive, homeStyle: live?.homeStyle }} targets={targets} hints={layoutHints} />
        )}
        <label className="studio-check studio-release-consent">
          <input
            type="checkbox"
            checked={consent}
            disabled={locked || blocked}
            onChange={(event) => setConsent(event.target.checked)}
          />
          我已确认本次发布的内容和照片已取得所选范围的公开授权。
        </label>
        {error && (
          <p className="cms-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <footer>
        <span role="status">
          {blocked ? (plan ? '请先处理发布提示' : '') :
            promotions.length ? '同时公开 ' + promotions.length + ' 张照片' : '不新增公开照片'}
        </span>
        <button type="button" disabled={locked} onClick={close}>
          取消
        </button>
        <button
          type="button"
          className="primary"
          disabled={blocked || !consent || locked}
          onClick={() => void confirmRelease()}
        >
          {locked ? '正在发布…' : '确认发布'}
        </button>
      </footer>
    </ContentDialog>
  )
}
