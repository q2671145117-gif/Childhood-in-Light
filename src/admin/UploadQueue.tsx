import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Image, Maximize2, X } from 'lucide-react'
import { photoGroups } from './contentActions'
import {
  prepareUploadPreview,
  type newUploadIdentity,
  type PhotoMatch,
  type UploadPhase,
} from './media'
import './upload-queue.css'

export type UploadEntry = {
  identity: ReturnType<typeof newUploadIdentity> & { sequence: number }
  file: File
  state: 'waiting' | 'running' | 'saved' | 'reused' | 'published' | 'duplicate' | 'skipped' | 'failed'
  percent: number
  phase?: UploadPhase
  message?: string
  duplicate?: PhotoMatch
  savedId?: string
  checksum?: string
  detectedDate?: string
  takenAt?: string
}
type Action = 'retry' | 'reuse' | 'move' | 'restore' | 'skip' | 'remove'
type Props = {
  entries: UploadEntry[]
  scanning: number
  running: boolean
  date?: string
  overrideDate?: boolean
  clear: () => void
} & Record<Action, (entry: UploadEntry) => void>
type Preview = Awaited<ReturnType<typeof prepareUploadPreview>>
type Watch = (node: Element, update: (visible: boolean) => void) => () => void
type Dispatch = (action: Action, entry: UploadEntry) => void

const statuses: Record<Exclude<UploadEntry['state'], 'duplicate' | 'running'>, string> = {
  waiting: '待导入',
  saved: '已保存草稿',
  reused: '已沿用现有照片',
  published: '已发布',
  skipped: '已跳过',
  failed: '导入失败',
}
const duplicateStatuses: Record<PhotoMatch['state'], string> = {
  draft: '已有草稿',
  published: '已有公开版本',
  unpublished: '已取消发布',
  trash: '在回收站',
}
const phaseLabels: Record<UploadPhase, string> = {
  processing: '处理中',
  uploading: '上传中',
  saving: '保存中',
}

// Delay only full-resolution decodes; all file positions are available on the same scroll surface.
const previewJobs = new Set<() => Promise<void>>()
let activePreviews = 0
function processPreviews() {
  while (activePreviews < 2) {
    const job = previewJobs.values().next().value
    if (!job) return
    previewJobs.delete(job)
    activePreviews++
    void job().finally(() => {
      activePreviews--
      processPreviews()
    })
  }
}

function usePreview(file: File, visible: boolean) {
  const [result, setResult] = useState<Preview | 'error'>()
  useEffect(() => {
    if (!visible || result) return
    let active = true
    const job = async () => {
      const data = await prepareUploadPreview(file).catch(() => 'error' as const)
      if (active) setResult(data)
    }
    previewJobs.add(job)
    processPreviews()
    return () => {
      active = false
      previewJobs.delete(job)
    }
  }, [file, visible, result])
  return result
}

function useLocalUrl(blob?: Blob) {
  const [preview, setPreview] = useState<{ blob: Blob; url: string }>()
  useEffect(() => {
    if (!blob) {
      setPreview(undefined)
      return
    }
    const url = URL.createObjectURL(blob)
    setPreview({ blob, url })
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return preview?.blob === blob ? preview?.url : undefined
}

function fileSize(bytes: number) {
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function statusFor(entry: UploadEntry) {
  if (entry.state === 'running') return phaseLabels[entry.phase ?? 'processing']
  if (entry.state === 'duplicate') {
    const match = entry.duplicate
    if (match?.state === 'published' && !match.live_media_matches) return '旧版已公开 · 本文件为草稿'
    return match ? duplicateStatuses[match.state] : '检测到重复'
  }
  if (entry.state === 'waiting' && !entry.checksum) return '核对中…'
  return statuses[entry.state]
}

function originalPlacement(match: PhotoMatch) {
  const data = match.placement ?? match.item.data
  const room = data.homeOnly === true ? '首页专用'
    : data.photographerType === 'child' ? '小小摄影师' : '周老师的镜头'
  const details = [room, photoGroups[data.teacherGroup ?? ''], data.category, data.activity, data.takenAt]
  return [...new Set(details.filter(Boolean))].join(' · ')
}

const QueueItem = memo(function QueueItem({ entry, running, date, overrideDate, watch, dispatch, open }: {
  entry: UploadEntry
  running: boolean
  date?: string
  overrideDate?: boolean
  watch: Watch
  dispatch: Dispatch
  open: (id: string) => void
}) {
  const tile = useRef<HTMLLIElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => tile.current ? watch(tile.current, setNear) : undefined, [watch])
  const preview = usePreview(entry.file, near)
  const metadata = preview && preview !== 'error' ? preview : undefined
  const src = useLocalUrl(near ? metadata?.thumb : undefined)
  const matched = entry.duplicate?.placement ?? entry.duplicate?.item.data
  const actualDate = entry.takenAt ?? matched?.takenAt ??
    (overrideDate ? date : entry.detectedDate ?? metadata?.date ?? date)
  const inTrash = entry.duplicate?.state === 'trash'
  return (
    <li className="cms-queue-card" ref={tile} data-upload-state={entry.state}>
      <div className="cms-queue-image">
        <button className="cms-queue-preview" type="button" aria-label={`放大预览 ${entry.file.name}`}
          onClick={() => open(entry.identity.id)}>
          {src ? <img src={src} alt="" decoding="async" /> : <Image size={24} aria-hidden="true" />}
          <Maximize2 className="cms-queue-zoom" size={15} aria-hidden="true" />
        </button>
        {(entry.state === 'waiting' || entry.state === 'failed') && <button className="cms-queue-remove" type="button" disabled={running}
          aria-label={`移除 ${entry.file.name}`} title="移除待导入照片" onClick={() => dispatch('remove', entry)}>
          <X size={16} aria-hidden="true" />
        </button>}
      </div>
      <div className="cms-queue-information">
        <strong title={entry.file.name}>{entry.file.name}</strong>
        <span>{actualDate || (near && !preview ? '正在读取拍摄日期' : '拍摄日期未设置')}</span>
        <span>{metadata ? `${metadata.width} × ${metadata.height} 像素 · ` : ''}{fileSize(entry.file.size)}</span>
        <span className="cms-queue-state">
          {statusFor(entry)}{entry.state === 'running' ? ` · ${entry.percent}%` : ''}
        </span>
        {entry.state === 'duplicate' && entry.duplicate && (
          <div className="cms-queue-placement">
            {matched?.title && <span>原作品 {matched.title}</span>}
            <span>{originalPlacement(entry.duplicate)}</span>
          </div>
        )}
        {entry.state === 'running' && <progress aria-label={`${entry.file.name} 导入进度`} max={100} value={entry.percent}/>}
        {(entry.message || preview === 'error') && <p className="cms-queue-error">{entry.message || '这张图片暂时无法预览。'}</p>}
        {entry.state === 'failed' && <button className="cms-queue-link" type="button" disabled={running} onClick={() => dispatch('retry', entry)}>重试此项</button>}
        {entry.state === 'duplicate' && <div className="cms-queue-duplicates">
          {entry.duplicate && (inTrash
            ? <button className="cms-queue-link" type="button" disabled={running} onClick={() => dispatch('restore', entry)}>恢复为草稿</button>
            : <>
              {entry.duplicate.state !== 'unpublished' &&
                <button className="cms-queue-link" type="button" disabled={running} onClick={() => dispatch('reuse', entry)}>沿用现有记录</button>}
              <button className="cms-queue-link" type="button" disabled={running} onClick={() => dispatch('move', entry)}>
                {entry.duplicate.state === 'unpublished' ? '编辑并重新发布' : '移至新分类'}
              </button>
            </>)}
          <button className="cms-queue-link" type="button" disabled={running} onClick={() => dispatch('skip', entry)}>跳过</button>
        </div>}
      </div>
    </li>
  )
})

function QueueLightbox({ entry, close, previous, next, position, count, discard }: {
  discard?: () => void
  entry: UploadEntry
  close: () => void
  previous: () => void
  next: () => void
  position: number
  count: number
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const src = useLocalUrl(entry.file)
  const [error, setError] = useState(false)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  useEffect(() => setError(false), [src])
  return (
    <dialog className="cms-queue-lightbox" aria-label="上传照片预览" ref={dialog}
      onCancel={event => { event.preventDefault(); close() }}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' && position > 0) { event.preventDefault(); previous() }
        if (event.key === 'ArrowRight' && position + 1 < count) { event.preventDefault(); next() }
      }}>
      <header>
        <h2>{entry.file.name}</h2>
        <button type="button" autoFocus aria-label="关闭预览" onClick={close}><X size={20} aria-hidden="true"/></button>
      </header>
      <div className="cms-queue-lightbox-stage"
        onTouchStart={(e) => {
          const first = e.touches[0]
          touch.current = e.touches.length === 1 ? { x: first.clientX, y: first.clientY } : null
        }}
        onTouchEnd={(e) => {
          if (!touch.current) return
          const point = e.changedTouches[0]
          const dx = point.clientX - touch.current.x
          const dy = point.clientY - touch.current.y
          touch.current = null
          if (Math.abs(dx) <= Math.max(55, Math.abs(dy) * 1.6)) return
          if (dx > 0 && position > 0) previous()
          if (dx < 0 && position + 1 < count) next()
        }}>
        {src && !error && <img src={src} alt={entry.file.name} onError={() => setError(true)}/>}
        {error && <p role="status">此图片无法打开。</p>}
      </div>
      <footer>
        {discard && <button type="button" className="cms-preview-remove" onClick={discard}>移出队列</button>}
        <button type="button" aria-label="上一张预览" disabled={position <= 0} onClick={previous}><ChevronLeft size={19} aria-hidden="true"/></button>
        <span>{position + 1} / {count}</span>
        <button type="button" aria-label="下一张预览" disabled={position + 1 >= count} onClick={next}><ChevronRight size={19} aria-hidden="true"/></button>
      </footer>
    </dialog>
  )
}

export default function UploadQueue(props: Props) {
  const { entries, scanning, running, clear, date, overrideDate } = props
  const [selected, setSelected] = useState<string>()
  const position = entries.findIndex(entry => entry.identity.id === selected)
  const queue = useRef<HTMLElement>(null)
  const nodes = useRef(new Map<Element, (visible: boolean) => void>())
  const observer = useRef<IntersectionObserver>(undefined)
  const latest = useRef(props)
  latest.current = props
  const dispatch = useCallback<Dispatch>((action, entry) => latest.current[action](entry), [])
  const watch = useCallback<Watch>((node, update) => {
    nodes.current.set(node, update)
    observer.current?.observe(node)
    if (!('IntersectionObserver' in window)) update(true)
    return () => {
      observer.current?.unobserve(node)
      nodes.current.delete(node)
    }
  }, [])
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return
    const instance = new IntersectionObserver(changes => {
      for (const { target, isIntersecting } of changes) nodes.current.get(target)?.(isIntersecting)
    }, { root: queue.current?.closest('.cms-upload-queue-preview'), rootMargin: '240px 0px' })
    observer.current = instance
    for (const node of nodes.current.keys()) instance.observe(node)
    return () => {
      observer.current = undefined
      instance.disconnect()
    }
  }, [])
  if (!entries.length) return null
  const active = entries.filter(entry => entry.state === 'waiting' || entry.state === 'running')
  const handled = entries.length - active.length
  const failures = entries.filter(entry => entry.state === 'failed').length
  const total = Math.round((handled * 100 + active.reduce((work, entry) => work + entry.percent, 0)) / entries.length)
  return (
    <section className="cms-thumbnail-queue" aria-label="照片导入队列" ref={queue}>
      <header className="cms-queue-heading">
        <div>
          <p>{running ? `已处理 ${handled} / ${entries.length} 张 · ${total}%` :
            scanning ? `正在核对 ${scanning} 张` : `待导入 ${active.length} 张`}{failures ? ` · ${failures} 项失败` : ''}</p>
        </div>
        <button type="button" disabled={running} onClick={clear}>清空队列</button>
      </header>
      {running && <progress className="cms-queue-total" aria-label="本批导入进度" max={100} value={total}/>}
      <ul className="cms-queue-grid">
        {entries.map(entry => <QueueItem key={entry.identity.id} entry={entry} running={running}
          date={date} overrideDate={overrideDate} open={setSelected} watch={watch} dispatch={dispatch}/>)}
      </ul>
      {position >= 0 && <QueueLightbox entry={entries[position]} close={() => setSelected(undefined)}
        discard={running ? undefined : () => {
          const current = entries[position]
          setSelected((entries[position + 1] ?? entries[position - 1])?.identity.id)
          dispatch(current.state === 'duplicate' ? 'skip' : 'remove', current)
        }}
        previous={() => setSelected(entries[position - 1]?.identity.id)}
        next={() => setSelected(entries[position + 1]?.identity.id)} position={position} count={entries.length}/>}
    </section>
  )
}
