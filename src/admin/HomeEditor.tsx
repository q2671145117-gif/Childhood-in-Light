import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Columns2,
  Eye,
  Image as Picture,
  Layers,
  Maximize2,
  Monitor,
  Pause,
  Play,
  Redo2,
  Save,
  Smartphone,
  Tablet,
  Undo2,
  X,
} from 'lucide-react'
import { publicArchiveEndpoint, type ArchiveData } from '../data'
import { publicArchive } from '../data/publication'
import { chapterHref, chapterNames, publicChapters, type ChapterId, type HomeChapter } from '../data/chapters'
import { projectUrl, type CmsItem } from './client'
import { ContentDialog } from './ContentDialog'
import { previewMedia } from './previewArchive'
import StudioCanvas from './StudioCanvas'
import { useStudioDrafts } from './studio/useStudioDrafts'
import {
  chapterIds,
  checkCuration,
  isSlot,
  photoFields,
  slotName,
  slots,
  textNames,
  uses,
  type Device,
  type ElementKey,
  type Slot,
  type TextPart,
} from './studio/model'
import Inspector from './studio/Inspector'
import Audit from './studio/Audit'
import PhotoLibrary from './studio/PhotoLibrary'
import './content.css'
import './home-editor.css'

type Props = { section: 'home' | 'future'; items: CmsItem[]; onDone: () => void }
const empty: ArchiveData = { photos: [], albums: [], children: [] }
const devices = {
  desktop: ['电脑', Monitor],
  tablet: ['平板', Tablet],
  mobile: ['手机', Smartphone],
} as const
const clamp = (n: number) => Math.round(Math.min(30, Math.max(-30, n)) * 10) / 10
export default function HomeEditor({ section, items, onDone }: Props) {
  const [liveEpoch, increment] = useState(0)
  const callback = useRef(onDone)
  callback.current = onDone
  const [afterPublish] = useState(() => () => {
    increment((n) => n + 1)
    callback.current()
  })
  const draft = useStudioDrafts(afterPublish)
  const [chapter, setChapter] = useState<ChapterId>(section === 'future' ? 'future' : 'opening')
  const [selected, select] = useState<ElementKey>('main'),
    [device, setDevice] = useState<Device>('desktop'),
    [paused, pause] = useState(true)
  const [mode, setMode] = useState<'draft' | 'live' | 'compare'>('draft'),
    [library, showLibrary] = useState(false),
    [full, expand] = useState(false)
  const [inspected, markInspected] = useState(false)
  const [auditComplete] = useState(() => () => markInspected(true))
  const [review, setReview] = useState<ChapterId[] | null>(null),
    [consent, authorize] = useState(false)
  const [live, setLive] = useState<ArchiveData | null>(null),
    [liveError, setLiveError] = useState(''),
    [mediaError, setMediaError] = useState('')
  const [media, setMedia] = useState<ArchiveData>(empty),
    [mediaReady, setMediaReady] = useState(false)
  const lib = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const field = event.target as HTMLElement
      if (
        (!event.ctrlKey && !event.metaKey) ||
        event.altKey ||
        field.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(field.tagName) ||
        review ||
        mode === 'live'
      )
        return
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) draft.redo()
        else draft.undo()
      } else if (event.key.toLowerCase() === 'y') {
        event.preventDefault()
        draft.redo()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [draft.undo, draft.redo, mode, review])
  const doc = draft.book[chapter],
    usage = useMemo(() => uses(draft.book), [draft.book])
  const mediaSignature = useMemo(() => {
    const ids = new Set(usage.keys())
    return items
      .filter((i) => ids.has(i.id) && i.kind === 'photo' && !i.deleted_at)
      .map((i) => [i.id, i.media_key, i.updated_at].join(':'))
      .sort()
      .join('|')
  }, [usage, items])
  const rowsRef = useRef(items)
  rowsRef.current = items
  useEffect(() => {
    const abort = new AbortController(),
      created: string[] = []
    setMediaReady(false)
    setMediaError('')
    const ids = new Set(mediaSignature ? mediaSignature.split('|').map((i) => i.split(':')[0]) : [])
    void previewMedia(rowsRef.current, ids, abort.signal, created)
      .then((next) => {
        if (!abort.signal.aborted) {
          setMedia(next)
          setMediaReady(true)
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) {
          setMediaError('预览图读取失败，请刷新素材后重试。')
          setMedia(empty)
        }
      })
    return () => {
      abort.abort()
      created.forEach(URL.revokeObjectURL)
    }
  }, [mediaSignature, liveEpoch])
  const sceneAssets = useMemo(() => {
    const scenePhotos = new Map(media.photos.map((p) => [p.id, p]))
    const needed = new Set([
      live?.siteAppearance?.logoId,
      live?.siteAppearance?.iconId,
      live?.pageSettings?.future?.coverId,
    ])
    for (const photo of live?.photos ?? []) {
      if (needed.has(photo.id) && !scenePhotos.has(photo.id)) scenePhotos.set(photo.id, photo)
    }
    return {
      ...media,
      photos: [...scenePhotos.values()],
      siteAppearance: live?.siteAppearance,
      pageSettings: live?.pageSettings,
    }
  }, [media, live])
  const safeLinks = useMemo(
    () => ({
      photos: new Set([...sceneAssets.photos.map((p) => p.id), ...(live?.photos ?? []).map((p) => p.id)]),
      albums: new Set(sceneAssets.albums.map((a) => a.id)),
      children: new Set(sceneAssets.children.map((c) => c.id)),
    }),
    [sceneAssets, live],
  )
  const archive = useMemo(
    () => ({
      ...sceneAssets,
      chapters: publicChapters(
        Object.values(draft.book),
        safeLinks.photos,
        safeLinks.albums,
        safeLinks.children,
      ),
    }),
    [draft.book, sceneAssets, safeLinks],
  )
  useEffect(() => {
    const abort = new AbortController()
    setLive(null)
    setLiveError('')
    void fetch(publicArchiveEndpoint || projectUrl + '/functions/v1/archive', {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: abort.signal,
    })
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((data) => {
        if (!abort.signal.aborted) setLive(publicArchive(data))
      })
      .catch(() => {
        if (!abort.signal.aborted) setLiveError('读取正式公开版本失败，请检查连接后重试。')
      })
    return () => abort.abort()
  }, [liveEpoch])
  const pickChapter = (id: ChapterId) => {
    setChapter(id)
    select('main')
    pause(true)
  }
  function patch(value: Partial<HomeChapter>) {
    draft.update(chapter, { ...draft.book[chapter], version: 2, ...value })
  }
  function move(key: ElementKey, dx: number, dy: number) {
    const profile = device === 'mobile' ? 'mobile' : 'desktop'
    if (isSlot(key)) {
      const layer = doc.layers?.[key],
        v = layer?.[profile]
      patch({
        layers: {
          ...doc.layers,
          [key]: {
            ...layer,
            [profile]: { ...v, x: clamp((v?.x ?? 0) + dx), y: clamp((v?.y ?? 0) + dy) },
          },
        },
      })
    } else {
      const layer = doc.typography?.[key],
        v = layer?.[profile]
      patch({
        typography: {
          ...doc.typography,
          [key]: {
            ...layer,
            [profile]: { ...v, x: clamp((v?.x ?? 0) + dx), y: clamp((v?.y ?? 0) + dy) },
          },
        },
      })
    }
  }
  const slot = isSlot(selected) ? selected : 'main'
  const activePhoto = items.find(
    (i) => i.kind === 'photo' && i.id === doc[photoFields[slot]] && !i.deleted_at,
  )
  const openLibrary = () => {
    showLibrary(true)
    requestAnimationFrame(() => lib.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }
  const choose = (id: string) => {
    const other = usage.get(id)?.some((p) => p.chapter === chapter && p.slot !== slot)
    if (other && !window.confirm('本章另一个图位已使用这张照片。确认有意重复使用？')) return
    patch({ [photoFields[slot]]: id })
  }
  function openReview(ids: ChapterId[]) {
    markInspected(false)
    setReview(ids)
    authorize(false)
  }
  const checks = review ? checkCuration(draft.book, items, review) : []
  if (review) {
    const available = (kind: CmsItem['kind']) =>
      new Set(
        items
          .filter((i) => i.kind === kind && i.published_at && !i.deleted_at && i.consented)
          .map((i) => i.id),
      )
    const set = [available('photo'), available('album'), available('child')] as const
    for (const id of review)
      if (draft.book[id].href?.trim() && !chapterHref(draft.book[id].href?.trim(), ...set)) {
        checks.push({ text: chapterNames[id] + ' 的按钮链接不是公开的站内目标。', blocking: true })
      }
  }
  const source = (kind: 'draft' | 'live') => {
    const isDraft = kind === 'draft',
      sourceArchive = isDraft ? archive : live
    if (!sourceArchive)
      return (
        <p role="status">
          {liveError || '正在读取正式版本…'}{' '}
          {liveError && <button onClick={() => increment((v) => v + 1)}>重试</button>}
        </p>
      )
    return (
      <div className="studio-pane">
        <header>
          {isDraft ? '编辑草稿' : '当前正式版本'}
          <span>
            {device === 'desktop' ? '1440 × 900' : device === 'tablet' ? '820 × 1024' : '390 × 844'}
          </span>
        </header>
        <StudioCanvas
          archive={sourceArchive}
          chapter={chapter}
          device={device}
          paused={paused}
          readOnly={!isDraft}
          selected={selected}
          title={isDraft ? '首页草稿真实画布' : '正式首页对照画布'}
          onSelect={select}
          onDrag={move}
        />
      </div>
    )
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') expand(false)
    }
    if (full) window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [full])
  if (!draft.ready)
    return (
      <section className="cms-panel">
        {draft.error ? (
          <>
            <p role="alert">{draft.error}</p>
            <button onClick={() => void draft.reload()}>重新载入</button>
          </>
        ) : (
          <p role="status">正在打开策展草稿…</p>
        )}
      </section>
    )
  return (
    <div className={'studio' + (full ? ' studio-full' : '')}>
      <header className="studio-top">
        <div className="studio-top-title">
          <Layers size={20} />
          <h2>策展工作室</h2>
        </div>
        <div className="studio-toolbar" aria-label="策展工具栏">
          <div className="studio-segment">
            {Object.entries(devices).map(([k, [label, Icon]]) => (
              <button key={k} aria-pressed={device === k} onClick={() => setDevice(k as Device)}>
                <Icon size={16} />
                {label}
              </button>
            ))}
          </div>
          <div className="studio-row">
            <button
              aria-label="撤销"
              title="撤销"
              disabled={!draft.canUndo || mode === 'live'}
              onClick={draft.undo}
            >
              <Undo2 size={16} />
            </button>
            <button
              aria-label="重做"
              title="重做"
              disabled={!draft.canRedo || mode === 'live'}
              onClick={draft.redo}
            >
              <Redo2 size={16} />
            </button>
          </div>
          <button
            disabled={draft.busy || !draft.dirty.length || draft.blocked}
            onClick={() => void draft.commit(chapterIds)}
          >
            <Save size={15} />
            保存草稿
          </button>
          <button
            className="studio-publish"
            disabled={draft.busy || draft.blocked}
            onClick={() => openReview([chapter])}
          >
            发布
            <ChevronRight size={15} />
          </button>
          <button
            aria-label={full ? '退出宽屏编辑' : '宽屏编辑'}
            title={full ? '退出宽屏编辑' : '宽屏编辑'}
            onClick={() => expand(!full)}
          >
            {full ? <X size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </header>
      {draft.error && (
        <div className="cms-error" role="alert">
          {draft.error} <button onClick={draft.retry}>重试保存</button>{' '}
          <button
            onClick={() => {
              if (!draft.dirty.length || confirm('重新载入将舍弃尚未保存的改动。继续？')) void draft.reload()
            }}
          >
            重新载入服务器草稿
          </button>
        </div>
      )}
      {mediaError && (
        <div className="cms-error" role="alert">
          {mediaError}
          <button onClick={() => increment((n) => n + 1)}>重新读取</button>
        </div>
      )}
      <div className="studio-layout">
        <aside className="studio-structure">
          <h3>首页章节</h3>
          <nav aria-label="选择首页章节">
            {chapterIds.map((id) => (
              <button
                key={id}
                data-active={chapter === id}
                aria-pressed={chapter === id}
                onClick={() => pickChapter(id)}
              >
                {chapterNames[id]} {chapter === id && <ChevronRight size={14} />}
              </button>
            ))}
          </nav>
          <h3>图层</h3>
          <nav aria-label="选择照片图层">
            {slots(chapter).map((k) => (
              <button
                key={k}
                data-active={selected === k}
                onClick={() => {
                  select(k)
                  pause(true)
                }}
              >
                <Picture size={13} />
                {slotName(k, chapter)}
              </button>
            ))}
          </nav>
          <details className="studio-text-tree" open={!isSlot(selected) || undefined}>
            <summary>文字图层</summary>
            <nav aria-label="选择文字元素">
              {(Object.keys(textNames) as TextPart[]).map((k) => (
                <button
                  key={k}
                  data-active={selected === k}
                  onClick={() => {
                    select(k)
                    pause(true)
                  }}
                >
                  {textNames[k]}
                </button>
              ))}
            </nav>
          </details>
        </aside>
        <section className="studio-center">
          <header className="studio-viewbar">
            <div className="studio-segment">
              {(['draft', 'live', 'compare'] as const).map((k, i) => (
                <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>
                  {k === 'compare' ? <Columns2 size={14} /> : k === 'live' ? <Eye size={14} /> : null}
                  {['草稿', '正式版', '对照'][i]}
                </button>
              ))}
            </div>
            <button aria-pressed={!paused} onClick={() => pause(!paused)}>
              {paused ? <Play size={13} /> : <Pause size={13} />} {paused ? '滚动预览' : '暂停编辑'}
            </button>
          </header>
          <div className={'studio-stage ' + (mode === 'compare' ? 'studio-compare' : '')}>
            {mode !== 'live' && source('draft')}
            {mode !== 'draft' && source('live')}
          </div>
          <footer className="studio-status">
            <span>
              {chapterNames[chapter]} / {isSlot(selected) ? slotName(selected, chapter) : textNames[selected]}
            </span>
            <span role="status">
              {draft.busy
                ? '正在写入…'
                : draft.error
                  ? '保存待处理'
                  : draft.dirty.length
                    ? '等待自动保存'
                    : draft.message || '草稿已同步'}
            </span>
          </footer>
        </section>
        <div className="studio-props">
          {mode === 'live' ? (
            <section className="studio-inspector">
              <h3>正式版本</h3>
              <p>当前画布读取公开目录。</p>
              <button onClick={() => setMode('draft')}>返回编辑</button>
            </section>
          ) : (
            <Inspector
              chapter={doc}
              selected={selected}
              device={device}
              patch={patch}
              choose={openLibrary}
              selectedName={
                activePhoto &&
                (activePhoto.data.title || activePhoto.data.activity || activePhoto.data.takenAt)
              }
            />
          )}
          {mode !== 'live' && (
            <details className="studio-reset">
              <summary>还原本章</summary>
              <button
                onClick={() => {
                  if (confirm('将本章恢复到默认展览素材、文字和构图？可通过撤销找回。'))
                    draft.update(chapter, { id: chapter, version: 2 })
                }}
              >
                恢复章节默认设置
              </button>
            </details>
          )}
        </div>
      </div>
      <details
        ref={lib}
        open={library}
        className="studio-drawer"
        onToggle={(e) => showLibrary(e.currentTarget.open)}
      >
        <summary>
          <span>
            <BookOpen size={16} />
            摄影作品库
          </span>
          <small>{items.filter((i) => i.kind === 'photo' && !i.deleted_at).length} 张</small>
          <ChevronDown size={15} />
        </summary>
        {library && (
          <PhotoLibrary
            items={items}
            book={draft.book}
            chapter={chapter}
            slot={slot}
            choose={(id) => {
              setMode('draft')
              select(slot)
              choose(id)
            }}
          />
        )}
      </details>
      {review && (
        <ContentDialog
          title="策展发布检查"
          close={() => {
            if (!draft.busy) setReview(null)
          }}
        >
          <p>选择此次发布范围。统一发布会在同一个数据库事务内更新六章。</p>
          <div className="studio-segment">
            <button
              aria-pressed={review.length === 1}
              onClick={() => {
                openReview([chapter])
              }}
            >
              仅发布本章
            </button>
            <button
              aria-pressed={review.length === 6}
              onClick={() => {
                openReview(chapterIds)
              }}
            >
              统一发布六章
            </button>
          </div>
          <p>{review.map((id) => chapterNames[id]).join('、')}</p>
          <Audit key={review.join(',')} archive={archive} targets={review} done={auditComplete} />
          <ul className="studio-checks">
            {checks.length ? (
              checks.map((issue, i) => (
                <li key={i} data-block={issue.blocking}>
                  {issue.text}
                </li>
              ))
            ) : (
              <li>
                <Check size={15} /> 未发现自选照片或构图异常
              </li>
            )}
          </ul>
          <p>
            <small>未指定图源的图位使用独立默认展览素材。需回退已发布版本时，可到「发布记录」操作。</small>
          </p>
          <label className="studio-check">
            <input type="checkbox" checked={consent} onChange={(e) => authorize(e.target.checked)} />
            已核实公开授权，并检查图位、文字与构图
          </label>
          {draft.error && (
            <p className="cms-error" role="alert">
              {draft.error}
            </p>
          )}
          <footer>
            <button disabled={draft.busy} onClick={() => setReview(null)}>
              取消
            </button>
            <button
              className="primary"
              disabled={!consent || draft.busy || checks.some((i) => i.blocking) || !mediaReady || !inspected}
              onClick={async () => {
                if (await draft.commit(review, true)) setReview(null)
              }}
            >
              确认发布
            </button>
          </footer>
        </ContentDialog>
      )}
    </div>
  )
}
