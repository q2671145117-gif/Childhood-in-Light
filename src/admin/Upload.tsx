import { useEffect, useMemo, useRef, useState } from 'react'
import { Folder, ImagePlus, UploadCloud } from 'lucide-react'
import {
  checkImport,
  newUploadIdentity,
  photoAccept,
  prepareRestoredPhoto,
  supportedPhotoName,
  uploadPhoto,
} from './media'
import { client, type CmsItem } from './client'
import { errorText, runContentAction } from './contentActions'
import UploadBatchFields from './UploadBatchFields'
import UploadQueue, { type UploadEntry } from './UploadQueue'
import UploadReview, { loadUploadPhotos } from './UploadReview'
import PhotoMove from './PhotoMove'
import type { PhotoMoveResult } from './photoMoveActions'
import {
  batchMetadataPatch,
  blankUpload,
  metadataForPhoto,
  uploadSettingsFromPhoto,
  type UploadMetadata,
  type UploadSettings,
} from './uploadMetadata'
import { classifyImports, dateRequired, type ImportCheck } from './uploadPreflight'
import './upload.css'

type Checkpoint = {
  settings: UploadSettings
  revision: number
  takenAt: string
  restoredFields?: Record<string, unknown>
}
type Outcome = 'imported' | 'reused' | 'restored' | 'moved' | 'skipped' | 'repeated'
type Entry = Omit<UploadEntry, 'file'> & {
  file?: File
  filename: string
  checkpoint?: Checkpoint
  outcome?: Outcome
  mayAuthorize?: boolean
}
type SettingsKey = keyof UploadSettings
const distinct = <T,>(entries: T[]) => [...new Set(entries)]

function releaseCompletedFile(entry: Entry): Entry {
  if (
    !entry.file ||
    entry.state === 'waiting' ||
    entry.state === 'running' ||
    entry.state === 'failed' ||
    entry.state === 'duplicate'
  )
    return entry
  return { ...entry, file: undefined, duplicate: undefined }
}

export default function Upload({
  onDone,
  defaults,
  suggestedSource,
  items,
}: {
  onDone: () => void | Promise<void>
  items: CmsItem[]
  suggestedSource?: UploadMetadata['photographerType']
  defaults?: {
    photographerLabel?: string
    activity?: string
    photographerType?: UploadMetadata['photographerType']
  }
}) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [running, setRunning] = useState(false)
  const pending = useRef<Entry[]>([])
  const checking = useRef(false)
  const fingerprints = useMemo(
    () => new Set(items.flatMap((row) => (row.kind === 'photo' && row.checksum ? [row.checksum] : []))),
    [items],
  )
  const hasReplacements = useMemo(
    () =>
      !items.length ||
      items.some((row) => row.kind === 'photo' && row.status === 'draft' && !!row.published_at),
    [items],
  )
  const [dragging, setDragging] = useState(false)
  const [date, setDate] = useState('')
  const [overrideDate, setOverrideDate] = useState(false)
  const [edited, setEdited] = useState<Partial<UploadMetadata>>({})
  const [explicitSource, setExplicitSource] = useState<UploadMetadata['photographerType']>()
  const [entrySource, setEntrySource] = useState(suggestedSource)
  const [formGeneration, restartForm] = useState(0)
  const [review, setReview] = useState<{ ids: string[]; mayAuthorize: Set<string> } | null>(null)
  const [move, setMove] = useState<{ entry: UploadEntry; republish: boolean } | null>(null)
  const [auditWarning, setAuditWarning] = useState('')
  const [notice, setNotice] = useState('')
  const [previousDrafts, setPreviousDrafts] = useState(0)
  const [stale, setStale] = useState<string[]>([])
  const sequence = useRef(0)
  const revision = useRef(0)
  const editedAt = useRef(new Map<SettingsKey, number>())
  const busy = useRef(false)
  const mounted = useRef(true)
  const folderInput = useRef<HTMLInputElement>(null)
  const finished = useRef(onDone)
  finished.current = onDone
  const values: UploadMetadata = {
    ...blankUpload,
    activity: defaults?.activity ?? '',
    photographerLabel: defaults?.photographerLabel ?? '',
    photographerType: entrySource ?? (defaults?.photographerType === 'child' ? 'child' : 'teacher'),
    ...edited,
    ...(explicitSource && { photographerType: explicitSource }),
  }
  const settings = { ...values, date, overrideDate }

  useEffect(() => {
    mounted.current = true
    folderInput.current?.setAttribute('webkitdirectory', '')
    function warn(event: BeforeUnloadEvent) {
      if (busy.current) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      mounted.current = false
      window.removeEventListener('beforeunload', warn)
    }
  }, [])

  function resetBatchForm() {
    setDate('')
    setOverrideDate(false)
    setEdited({})
    setExplicitSource(undefined)
    setStale([])
    setAuditWarning('')
    editedAt.current.clear()
    revision.current = 0
    restartForm((generation) => generation + 1)
  }
  useEffect(() => {
    if (entries.length || entrySource === suggestedSource) return
    setEntrySource(suggestedSource)
    resetBatchForm()
  }, [entries.length, entrySource, suggestedSource])

  function markEdits(keys: SettingsKey[]) {
    const nextRevision = ++revision.current
    for (const key of keys) editedAt.current.set(key, nextRevision)
  }
  function chooseSource(source: UploadMetadata['photographerType']) {
    setExplicitSource(source)
    if (source === 'child' && values.photographerType !== 'child') {
      markEdits(['photographerType', 'photographerId'])
      setEdited((previous) => ({ ...previous, photographerId: '' }))
    } else markEdits(['photographerType'])
  }
  function setBatchFields(next: Partial<UploadMetadata>) {
    const patch = { ...next }
    const lockedSource = explicitSource ?? entrySource
    if (lockedSource) {
      if (patch.photographerType && patch.photographerType !== lockedSource) {
        delete patch.photographerId
        delete patch.photographerLabel
      }
      delete patch.photographerType
    }
    markEdits(Object.keys(patch) as SettingsKey[])
    setEdited((previous) => ({ ...previous, ...patch }))
  }
  // Two local files at a time. A user can remove a file or append another folder during inspection.
  // The import still claims each checksum on the server to resolve races with another admin window.
  async function scan() {
    if (checking.current) return
    checking.current = true
    try {
      while (pending.current.length && mounted.current) {
        const batch = pending.current.splice(0, matchMedia('(max-width: 700px)').matches ? 1 : 2)
        const checks = new Map<string, ImportCheck | Error>()
        await Promise.all(
          batch.map(async ({ file, identity }) => {
            if (!file) return
            try {
              checks.set(identity.id, await checkImport(file, fingerprints, hasReplacements))
            } catch (error) {
              checks.set(identity.id, new Error(errorText(error)))
            }
          }),
        )
        if (!mounted.current) return
        setEntries((previous) => {
          const patches = classifyImports(previous, checks)
          return previous.map((entry, i) =>
            patches[i] ? releaseCompletedFile({ ...entry, ...patches[i] }) : entry,
          )
        })
      }
    } finally {
      checking.current = false
    }
  }

  async function addFiles(files: FileList | null) {
    if (!files || busy.current) return
    const list = Array.from(files)
    const accepted = list.filter(
      (file) => supportedPhotoName(file.name) || /^image\/(jpeg|png|webp)$/.test(file.type),
    )
    const skipped = list.length - accepted.length
    if (skipped) setNotice(`已略过 ${skipped} 个不支持的文件。`)
    if (!accepted.length) return
    const newBatch = entries.length > 0 && queueEntries.length === 0
    function enqueue() {
      if (!mounted.current) return
      if (newBatch) {
        sequence.current = 0
        setEntrySource(suggestedSource)
        resetBatchForm()
        setPreviousDrafts(savedIds.length)
      }
      const additions: Entry[] = accepted.map((file) => ({
        file,
        filename: file.name,
        identity: { ...newUploadIdentity(), sequence: ++sequence.current },
        state: 'waiting',
        percent: 0,
      }))
      setEntries((previous) => (newBatch ? additions : [...previous, ...additions]))
      pending.current.push(...additions)
      void scan()
      if (!skipped) setNotice('')
    }
    if (newBatch && unsynced.length) {
      await job(async () => {
        await syncDraftEdits()
        enqueue()
        void finished.current()
      })
    } else enqueue()
  }
  function update(entry: UploadEntry, patch: Partial<Entry>) {
    const retainFile = busy.current
    if (mounted.current)
      setEntries((previous) =>
        previous.map((item) => {
          if (item.identity.id !== entry.identity.id) return item
          const next = { ...item, ...patch }
          return retainFile ? next : releaseCompletedFile(next)
        }),
      )
  }
  async function job(work: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    setRunning(true)
    try {
      await work()
    } catch (error) {
      if (mounted.current) setNotice(errorText(error))
    } finally {
      busy.current = false
      if (mounted.current) {
        setEntries((previous) => previous.map(releaseCompletedFile))
        setRunning(false)
      }
    }
  }

  async function run(batch: UploadEntry[]) {
    if (!batch.length) return
    if (overrideDate && !date) {
      setNotice('请先选择统一使用的拍摄日期。')
      return
    }
    await job(async () => {
      setNotice('正在导入，请保持此页面打开。')
      const attempt = crypto.randomUUID(),
        startRevision = revision.current
      let cursor = 0,
        saved = 0,
        failed = 0
      const counts = { draft: 0, published: 0, unpublished: 0, trash: 0 }
      async function worker() {
        while (mounted.current && cursor < batch.length) {
          const entry = batch[cursor++]
          update(entry, { state: 'running', percent: 1, phase: 'processing', message: undefined })
          try {
            const result = await uploadPhoto(entry.file, entry.identity, settings, (percent, phase) =>
              update(entry, phase ? { percent, phase } : { percent }),
            )
            if (result.status === 'duplicate') {
              counts[result.match.state]++
              update(entry, {
                state: 'duplicate',
                duplicate: result.match,
                detectedDate: result.detectedDate,
                percent: 100,
              })
            } else {
              saved++
              update(entry, {
                state: 'saved',
                savedId: result.id,
                percent: 100,
                outcome: 'imported',
                detectedDate: result.detectedDate,
                takenAt: result.takenAt,
                checkpoint: { settings, revision: startRevision, takenAt: result.takenAt },
              })
            }
          } catch (error) {
            failed++
            update(entry, { state: 'failed', message: errorText(error) })
          }
        }
      }
      // Limit simultaneous decodes on small screens. Independent photographs still run in parallel on desktop.
      await Promise.all(
        Array.from(
          { length: Math.min(batch.length, matchMedia('(max-width: 700px)').matches ? 1 : 3) },
          worker,
        ),
      )
      const duplicateCount = Object.values(counts).reduce((total, count) => total + count, 0)
      try {
        const { error } = await client.rpc('cms_upload_result', {
          p_attempt: attempt,
          p_failed: failed,
          p_total: saved + duplicateCount + failed,
        })
        if (mounted.current) setAuditWarning(error ? '工作台暂未收到本批导入统计。' : '')
      } catch {
        if (mounted.current) setAuditWarning('工作台暂未收到本批导入统计。')
      }
      if (mounted.current) {
        const existing = counts.draft + counts.published
        if (
          saved &&
          saved === queueEntries.length &&
          !savedIds.length &&
          location.hash.split('?')[0] === '#upload'
        ) {
          // Review exactly the saved batch in selection order. Never open on another workspace.
          setReview({ ids: batch.map(({ identity }) => identity.id), mayAuthorize: new Set() })
        }
        setNotice(
          [
            saved && `已导入 ${saved} 张`,
            existing && `库中已有 ${existing} 张`,
            counts.trash && `回收站 ${counts.trash} 张`,
            counts.unpublished && `已撤回 ${counts.unpublished} 张`,
            failed && `失败 ${failed} 张`,
          ]
            .filter(Boolean)
            .join('，') + '。',
        )
        void finished.current()
      }
    })
  }

  function keysSince(checkpoint: Checkpoint) {
    return [...editedAt.current]
      .filter(([, version]) => version > checkpoint.revision)
      .map(([key]) => key)
  }
  const unsynced = entries.filter(
    (entry) =>
      entry.state === 'saved' && entry.savedId && entry.checkpoint && keysSince(entry.checkpoint).length,
  )
  async function syncDraftEdits() {
    if (!unsynced.length) return
    if (overrideDate && !date) throw new Error('请先选择统一使用的拍摄日期。')
    const checkpoint = revision.current
    const rows = new Map(
      (await loadUploadPhotos(unsynced.map((entry) => entry.savedId!))).map((row) => [row.id, row]),
    )
    const conflicts: Entry[] = []
    const revisions = unsynced.flatMap((entry) => {
      const baseline = entry.checkpoint!
      const row = rows.get(entry.savedId!)
      if (!row || row.status !== 'draft' || row.published_at || row.deleted_at) return []
      const next = batchMetadataPatch(
        row.data,
        baseline.settings,
        settings,
        keysSince(baseline),
        baseline.takenAt,
        entry.detectedDate,
        entry.identity.sequence,
        baseline.restoredFields,
      )
      if (next.conflicts.length) conflicts.push(entry)
      return [{ entry, row, ...next }]
    })
    if (conflicts.length) {
      setStale(conflicts.map((entry) => entry.identity.id))
      throw new Error(
        `「${conflicts[0].filename}」等 ${conflicts.length} 张的批量字段已在影像库修改，请重新核对。`,
      )
    }
    const p_items = revisions
      .filter(({ patch }) => Object.keys(patch).length > 0)
      .map(({ row, patch }) => ({
        kind: 'photo',
        id: row.id,
        data: { ...row.data, ...patch },
        expected_updated_at: row.updated_at,
      }))
    if (p_items.length) await runContentAction('cms_save_items', { p_items })
    if (mounted.current) {
      const updated = new Map(revisions.map((next) => [next.entry.identity.id, next]))
      const ignored = new Set(
        unsynced.filter(({ identity }) => !updated.has(identity.id)).map(({ identity }) => identity.id),
      )
      setEntries((previous) =>
        previous.map((entry) => {
          const next = updated.get(entry.identity.id)
          if (next)
            return {
              ...entry,
              takenAt: next.takenAt,
              checkpoint: {
                settings: next.settings,
                revision: checkpoint,
                takenAt: next.takenAt,
                restoredFields: entry.checkpoint?.restoredFields && {
                  ...next.row.data,
                  ...next.patch,
                },
              },
            }
          if (!ignored.has(entry.identity.id)) return entry
          const row = rows.get(entry.savedId!)
          return {
            ...entry,
            checkpoint: undefined,
            state: row ? 'reused' : 'skipped',
            message: row ? '影像库已有更新，保留库中版本。' : '这张照片已移出本次发布。',
          }
        }),
      )
      setStale([])
      if (ignored.size)
        setNotice(
          `已同步 ${p_items.length} 张；另有 ${ignored.size} 张在影像库中的状态已变化，原记录已保留。`,
        )
    }
  }

  function restoredCheckpoint(data: Record<string, unknown>): Checkpoint {
    return {
      settings: uploadSettingsFromPhoto(data, date, overrideDate),
      revision: revision.current,
      takenAt: String(data.takenAt ?? ''),
      restoredFields: data,
    }
  }

  async function keepLatest() {
    const targets = new Set(stale)
    const affected = entries.filter((entry) => targets.has(entry.identity.id))
    await job(async () => {
      const latest = new Map(
        (
          await loadUploadPhotos(affected.flatMap((entry) => (entry.savedId ? [entry.savedId] : [])))
        ).map((row) => [row.id, row]),
      )
      setEntries((previous) =>
        previous.map((entry) => {
          if (!targets.has(entry.identity.id)) return entry
          const row = entry.savedId && latest.get(entry.savedId)
          if (!row || row.status !== 'draft' || row.published_at)
            return { ...entry, checkpoint: undefined, state: row ? 'reused' : 'skipped' }
          return {
            ...entry,
            checkpoint: restoredCheckpoint(row.data),
            takenAt: String(row.data.takenAt ?? ''),
          }
        }),
      )
      setStale([])
      setNotice('已保留冲突照片的库中最新信息。可重新检查本批草稿。')
    })
  }

  async function restore(batch: UploadEntry[]) {
    const matches = new Map(
      batch.flatMap((entry) =>
        entry.duplicate?.state === 'trash' ? [[entry.duplicate.item.id, entry] as const] : [],
      ),
    )
    if (!matches.size) return
    await job(async () => {
      try {
        if (overrideDate && !date) throw new Error('请先选择统一使用的拍摄日期。')
        setNotice('正在恢复回收站照片…')
        const p_items = []
        const changed = editedAt.current
        for (const entry of matches.values()) {
          const item = entry.duplicate!.item
          const target = await prepareRestoredPhoto(entry.file, item, (percent) =>
            update(entry, { percent }),
          )
          const retainedDate = String(item.data.takenAt ?? '')
          const correctedDate = overrideDate ? date : entry.detectedDate || date
          const values = metadataForPhoto(settings, retainedDate)
          const hasSource = changed.has('photographerType') || !!entrySource
          const source = hasSource ? values.photographerType : (item.data.photographerType ?? 'teacher')
          const changes: Record<string, unknown> = {
            ...(hasSource && { photographerType: source }),
            ...(source === 'child' &&
              changed.has('photographerId') && {
                photographerId: values.photographerId,
              }),
            ...(source === 'teacher' &&
              changed.has('photographerLabel') && {
                photographerLabel: values.photographerLabel,
              }),
            ...(changed.has('teacherGroup') && { teacherGroup: values.teacherGroup }),
            ...(changed.has('category') && { category: values.category }),
            ...(changed.has('activity') && { activity: values.activity }),
            ...(changed.has('themes') && { themes: values.themes, theme: values.theme }),
            ...((changed.has('date') || changed.has('overrideDate')) &&
              correctedDate && { takenAt: correctedDate }),
          }
          p_items.push({
            ...target,
            changes,
            ...(changed.has('subjectIds') && { subjectIds: values.subjectIds }),
          })
        }
        const readCurrent = () => loadUploadPhotos([...matches.keys()]).catch(() => [])
        let current: CmsItem[]
        try {
          const result = await runContentAction('cms_restore_photos', { p_items })
          if (!result?.ok) throw new Error('尚未收到恢复回执，请核对后重试。')
          current = await readCurrent()
        } catch (error) {
          // A missing reply can follow a committed transaction. Recover only the verified private outcome.
          current = await readCurrent()
          const actual = new Map(current.map((row) => [row.id, row]))
          const confirmed = p_items.every((target) => {
            const before = matches.get(target.id)?.duplicate?.item
            const row = actual.get(target.id)
            return (
              before &&
              row &&
              !row.deleted_at &&
              !row.consented &&
              !row.published_at &&
              row.status === 'draft' &&
              row.data.visibility === 'private' &&
              row.updated_at !== target.expected_updated_at &&
              row.checksum === before.checksum &&
              row.media_key === before.media_key &&
              (target.subjectIds === undefined ||
                JSON.stringify(row.data.subjectIds) === JSON.stringify(target.subjectIds)) &&
              Object.entries(target.changes).every(
                ([key, value]) => JSON.stringify(row.data[key]) === JSON.stringify(value),
              )
            )
          })
          if (!confirmed) throw error
        }
        const restoredData = new Map(current.map((row) => [row.id, row.data]))
        const restored = new Set(matches.values())
        const ids = new Set([...restored].map((entry) => entry.identity.id))
        if (mounted.current) {
          setEntries((previous) =>
            previous.map((entry) => {
              if (
                entry.state !== 'duplicate' ||
                !entry.duplicate ||
                !matches.has(entry.duplicate.item.id)
              )
                return entry
              const row = restoredData.get(entry.duplicate.item.id)
              return {
                ...entry,
                state: ids.has(entry.identity.id) ? 'saved' : 'reused',
                savedId: entry.duplicate.item.id,
                outcome: ids.has(entry.identity.id) ? 'restored' : 'reused',
                mayAuthorize: ids.has(entry.identity.id),
                message: undefined,
                percent: 100,
                takenAt: String(row?.takenAt ?? entry.duplicate.item.data.takenAt ?? ''),
                checkpoint: row && ids.has(entry.identity.id) ? restoredCheckpoint(row) : undefined,
              }
            }),
          )
          setNotice(`已恢复 ${matches.size} 张照片为草稿，并应用本批明确设置的拍摄信息。`)
          void finished.current()
        }
      } catch (error) {
        const message = errorText(error)
        for (const entry of batch) update(entry, { state: 'duplicate', message })
        throw error
      }
    })
  }

  async function markMoved(message?: string, result?: PhotoMoveResult) {
    if (!move || !move.entry.duplicate) return
    const { entry, republish } = move
    const existing = entry.duplicate!.item
    setMove(null)
    const current = (await loadUploadPhotos([existing.id]).catch(() => []))[0]
    update(entry, {
      state: republish ? 'saved' : 'reused',
      savedId: existing.id,
      outcome: result?.moved ? 'moved' : 'reused',
      mayAuthorize: republish,
      message: undefined,
      takenAt: String(current?.data.takenAt ?? existing.data.takenAt ?? ''),
      checkpoint: current && republish ? restoredCheckpoint(current.data) : undefined,
    })
    setNotice(message || '已保留原归类，可继续核对并重新发布。')
    void finished.current()
  }

  function useExisting(entry: UploadEntry) {
    const match = entry.duplicate
    if (!match || match.state === 'trash' || match.state === 'unpublished') return
    const draft = match.state === 'draft' && !match.matched_live
    update(entry, {
      state: draft ? 'saved' : 'reused',
      savedId: match.item.id,
      outcome: 'reused',
      takenAt: String(match.item.data.takenAt ?? ''),
      mayAuthorize: draft,
      message: draft ? '已加入本批核对。保留这张照片在库中的信息。' : '继续使用已公开版本。',
    })
    setNotice(draft ? '已沿用库中草稿，可在本页核对并发布。' : '已沿用库中照片。')
  }

  const queueEntries = entries.filter((item): item is Entry & UploadEntry => item.file !== undefined)
  const waiting = queueEntries.filter((item) => item.state === 'waiting')
  const failed = queueEntries.filter((item) => item.state === 'failed')
  const duplicates = queueEntries.filter((item) => item.state === 'duplicate')
  const trash = duplicates.filter((item) => item.duplicate?.state === 'trash')
  const restorable = new Set(trash.map((item) => item.duplicate!.item.id)).size
  const savedIds = distinct(
    entries.flatMap((item) => (item.state === 'saved' && item.savedId ? [item.savedId] : [])),
  )
  const queued = waiting.length > 0
  const scanning = waiting.filter((entry) => !entry.checksum).length
  const missing = waiting.filter((entry) => entry.checksum && !entry.detectedDate).length
  const dateWarning = dateRequired(overrideDate, date, missing)
  const skipMatches = duplicates.filter((entry) => entry.duplicate?.state !== 'trash')
  const canReview = savedIds.length > 0 && !running
  const repeated = entries.filter((entry) => entry.outcome === 'repeated').length
  const counts = [
    ['已导入', entries.filter((entry) => entry.outcome === 'imported').length],
    ['已发布', entries.filter((entry) => entry.state === 'published').length],
    ['待处理重复', duplicates.length],
    ['使用现有', entries.filter((entry) => entry.outcome === 'reused').length],
    ['已恢复', entries.filter((entry) => entry.outcome === 'restored').length],
    ['已移动', entries.filter((entry) => entry.outcome === 'moved').length],
    ['已跳过', entries.filter((entry) => entry.outcome === 'skipped').length],
    ['失败', failed.length],
  ]

  return (
    <section className="cms-upload" aria-label="照片批量导入">
      <div className="cms-upload-files">
        <div
          className={dragging ? 'cms-drop dragging' : 'cms-drop'}
          data-selected={queueEntries.length > 0}
          onDragOver={(e) => {
            e.preventDefault()
            if (!busy.current) setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            void addFiles(e.dataTransfer.files)
          }}
        >
          <div className="cms-upload-source">
            <ImagePlus size={24} aria-hidden="true" />
            <div>
              <h2 aria-live="polite">
                {queueEntries.length
                  ? `已选择 ${queueEntries.length} 张`
                  : savedIds.length
                    ? `已保存 ${savedIds.length} 张草稿`
                    : '把照片拖到这里'}
              </h2>
              <p>
                {savedIds.length && !queueEntries.length
                  ? '选择新一批会将本批留在草稿箱。'
                  : 'JPG、PNG、WebP · 每张最多 64 MB'}
              </p>
            </div>
          </div>
          <div className="cms-upload-actions">
            <label className="cms-upload-picker">
              选择照片
              <input
                type="file"
                aria-label="选择照片"
                multiple
                accept={photoAccept}
                disabled={running}
                onChange={(e) => {
                  void addFiles(e.currentTarget.files)
                  e.currentTarget.value = ''
                }}
              />
            </label>
            <label className="cms-upload-picker alternate">
              <Folder size={16} aria-hidden="true" /> 选择文件夹
              <input
                type="file"
                aria-label="选择文件夹"
                multiple
                ref={folderInput}
                disabled={running}
                onChange={(e) => {
                  void addFiles(e.currentTarget.files)
                  e.currentTarget.value = ''
                }}
              />
            </label>
          </div>
        </div>
        {previousDrafts > 0 && (
          <p className="cms-upload-previous" role="status">
            上批已保存 {previousDrafts} 张草稿，可前往<a href="#drafts">草稿箱</a>查看。
          </p>
        )}
        {queueEntries.length > 0 && (
          <section aria-label="所选照片预览" className="cms-upload-queue-preview" tabIndex={0}>
            <UploadQueue
              entries={queueEntries}
              running={running}
              scanning={scanning}
              date={date}
              overrideDate={overrideDate}
              retry={(entry) => void run([entry])}
              reuse={useExisting}
              move={(entry) => setMove({ entry, republish: entry.duplicate?.state === 'unpublished' })}
              restore={(entry) => void restore([entry])}
              skip={(entry) => update(entry, { state: 'skipped', outcome: 'skipped' })}
              remove={(entry) => {
                pending.current = pending.current.filter(
                  (item) => item.identity.id !== entry.identity.id,
                )
                setEntries((previous) =>
                  previous.filter(
                    (item) =>
                      item.identity.id !== entry.identity.id ||
                      !['waiting', 'failed'].includes(item.state),
                  ),
                )
              }}
              clear={() => {
                pending.current = []
                setEntries((previous) => previous.filter((entry) => !entry.file))
                setNotice('已移除队列中的待处理照片。')
              }}
            />
          </section>
        )}
        {repeated > 0 && (
          <p className="cms-upload-dedupe" role="status">
            已自动略过本批中 {repeated} 份内容相同的副本。
          </p>
        )}
      </div>
      <aside className="cms-upload-panel" aria-label="本批归档">
        <UploadBatchFields
          key={formGeneration}
          items={items}
          values={values}
          update={setBatchFields}
          explicitSource={explicitSource ?? entrySource}
          dateWarning={dateWarning}
          restoring={!!trash.length && !waiting.length}
          sourceChanged={editedAt.current.has('photographerType') || !!entrySource}
          groupChanged={editedAt.current.has('teacherGroup')}
          chooseSource={chooseSource}
          running={running}
          onDone={onDone}
          date={date}
          setDate={(value) => {
            markEdits(['date'])
            setDate(value)
          }}
          overrideDate={overrideDate}
          setOverrideDate={(value) => {
            markEdits(['overrideDate'])
            setOverrideDate(value)
          }}
        />
        <section className="cms-upload-next" aria-label="导入与发布操作">
          <div className="cms-upload-actions">
            {queued && (
              <button
                className="primary"
                type="button"
                disabled={running || !!scanning || !!dateWarning}
                onClick={() => void run(waiting)}
              >
                <UploadCloud size={17} aria-hidden="true" /> 开始导入
                {queued ? `（${waiting.length}）` : ''}
              </button>
            )}
            {failed.length > 0 && (
              <button type="button" disabled={running} onClick={() => void run(failed)}>
                重试失败项（{failed.length}）
              </button>
            )}
            {restorable > 1 && (
              <button type="button" disabled={running} onClick={() => void restore(trash)}>
                批量恢复并导入（{restorable}）
              </button>
            )}
            {skipMatches.length > 1 && (
              <button
                type="button"
                disabled={running || !!scanning}
                onClick={() => {
                  const ids = new Set(skipMatches.map((entry) => entry.identity.id))
                  setEntries((previous) =>
                    previous.map((entry) =>
                      ids.has(entry.identity.id)
                        ? releaseCompletedFile({ ...entry, state: 'skipped', outcome: 'skipped' })
                        : entry,
                    ),
                  )
                  setNotice(`已跳过 ${ids.size} 张已有记录，库中照片保持原样。`)
                }}
              >
                跳过库中已有（{skipMatches.length}）
              </button>
            )}
            {savedIds.length > 0 && (
              <button
                type="button"
                className={queued ? '' : 'primary'}
                disabled={!canReview}
                onClick={() =>
                  void job(async () => {
                    await syncDraftEdits()
                    if (mounted.current)
                      setReview({
                        ids: savedIds,
                        mayAuthorize: new Set(
                          entries.flatMap((entry) =>
                            entry.savedId && entry.mayAuthorize ? [entry.savedId] : [],
                          ),
                        ),
                      })
                  })
                }
              >
                预览并发布本批照片
              </button>
            )}
            {stale.length > 0 && (
              <button type="button" disabled={running} onClick={() => void keepLatest()}>
                保留库中最新信息
              </button>
            )}
            {unsynced.length > 0 && (
              <button
                type="button"
                disabled={running}
                onClick={() =>
                  void job(async () => {
                    await syncDraftEdits()
                    if (mounted.current) {
                      setNotice('本批草稿已同步拍摄信息。')
                      void finished.current()
                    }
                  })
                }
              >
                保存本批修改（{unsynced.length}）
              </button>
            )}
          </div>
          <p role="status">
            {notice ||
              (scanning
                ? `正在核对拍摄日与重复文件，还剩 ${scanning} 张…`
                : '导入后先存为草稿，确认授权后才会公开。')}
          </p>
          {auditWarning && <p role="status">{auditWarning}</p>}
          {counts.some(([, count]) => count) && (
            <ul className="cms-upload-counts" aria-label="本批导入统计">
              {counts.map(([label, count]) =>
                count ? (
                  <li key={label}>
                    {label} <strong>{count}</strong>
                  </li>
                ) : null,
              )}
            </ul>
          )}
        </section>
      </aside>
      {review && (
        <UploadReview
          ids={review.ids}
          mayAuthorize={review.mayAuthorize}
          items={items}
          onClose={() => setReview(null)}
          onPublished={(ids, receipt, continueReview) => {
            const released = new Set(ids)
            if (!queueEntries.length && savedIds.every((id) => released.has(id))) {
              setEntries([])
              sequence.current = 0
              setEntrySource(suggestedSource)
              resetBatchForm()
            } else {
              setEntries((previous) =>
                previous.map((entry) =>
                  entry.savedId && released.has(entry.savedId) && entry.state === 'saved'
                    ? { ...entry, state: 'published' }
                    : entry,
                ),
              )
            }
            if (!continueReview) setReview(null)
            setNotice(receipt)
            void onDone()
          }}
        />
      )}
      {move?.entry.duplicate && (
        <PhotoMove
          rows={[move.entry.duplicate.item]}
          items={items}
          title={move.republish ? '编辑现有照片归类' : '移动照片归类'}
          initial={{
            photographerType: explicitSource ?? entrySource,
            photographerId: values.photographerId || undefined,
            teacherGroup: editedAt.current.has('teacherGroup') ? values.teacherGroup : undefined,
            category: editedAt.current.has('category') ? values.category : undefined,
            takenAt: date || undefined,
          }}
          close={() => setMove(null)}
          saved={markMoved}
          continueWithoutChanges={move.republish ? () => markMoved() : undefined}
        />
      )}
    </section>
  )
}
