import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import {
  ArrowLeft,
  Ellipsis,
  EyeOff,
  FilePenLine,
  Film,
  Columns2,
  Eye,
  Image as Picture,
  LockKeyhole,
  LockKeyholeOpen,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Palette,
  Monitor,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Save,
  Smartphone,
  Tablet,
  Type,
  Undo2,
  X,
} from 'lucide-react'
import { createArchive, publicArchiveEndpoint, type ArchiveData } from '../data'
import { buildJourney } from '../motion/journey'
import { publicArchive } from '../data/publication'
import { chapterNames, publicChapters, type ChapterId, type HomeChapter } from '../data/chapters'
import { projectUrl, type CmsItem } from './client'
import { errorText, labelOf } from './contentActions'
import { previewMedia } from './previewArchive'
import StudioCanvas from './StudioCanvas'
import { studioIds, useStudioDrafts } from './studio/useStudioDrafts'
import {
  chapterIds,
  checkCuration,
  equal,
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
import ReleaseDialog from './studio/ReleaseDialog'
import type { ChapterWrite, HomeStyleWrite } from './studio/release'
import PhotoLibrary from './studio/PhotoLibrary'
import { StudioResize, useStudioLayout, type StudioPanel } from './studio/useStudioLayout'
import HomeStyleControls from './studio/HomeStyleControls'
import { applyGlobalStyle, chapterStyle, setChapterStyle } from './studio/homeStyleModel'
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
function chapterFromHash() {
  const [route, query] = location.hash.slice(1).split('?')
  const requested = new URLSearchParams(query).get('chapter')
  return route === 'home' && requested && Object.hasOwn(chapterNames, requested)
    ? (requested as ChapterId)
    : undefined
}
function styleFromHash() {
  const [route, query] = location.hash.slice(1).split('?')
  return route === 'home' && new URLSearchParams(query).get('style') === 'global'
}
export default function HomeEditor({ section, items, onDone }: Props) {
  const [liveEpoch, increment] = useState(0)
  const [mediaEpoch, refreshMedia] = useState(0)
  const callback = useRef(onDone)
  callback.current = onDone
  const [afterPublish] = useState(() => () => {
    increment((n) => n + 1)
    callback.current()
  })
  const [review, setReview] = useState<{
    chapters: ChapterWrite[]
    style?: HomeStyleWrite
    available: ChapterId[]
  } | null>(null)
  const draft = useStudioDrafts(afterPublish, !!review)
  const [styleError, setStyleError] = useState('')
  const [leaving, requestLeave] = useState(false)
  useEffect(() => {
    if (!leaving || draft.busy) return
    if (draft.blocked) {
      requestLeave(false)
      return
    }
    if (draft.dirty.length) void draft.commit(studioIds)
    else if (['#home', '#future'].includes(location.hash.split('?')[0])) location.hash = 'dashboard'
  }, [leaving, draft.busy, draft.blocked, draft.dirty.length, draft.commit])
  const [chapter, setChapter] = useState<ChapterId>(() =>
    section === 'future' ? 'future' : (chapterFromHash() ?? 'opening'),
  )
  const [selected, select] = useState<ElementKey | undefined>(),
    [device, setDevice] = useState<Device>(() =>
      matchMedia('(max-width: 760px)').matches ? 'mobile' : 'desktop',
    ),
    [paused, pause] = useState(true)
  const [mode, setMode] = useState<'draft' | 'live' | 'compare'>('draft')
  useEffect(() => {
    if (section !== 'home') return
    function directChapter() {
      const next = chapterFromHash()
      if (!next) return
      setChapter(next)
      select(undefined)
      pause(true)
    }
    window.addEventListener('hashchange', directChapter)
    return () => window.removeEventListener('hashchange', directChapter)
  }, [section])
  const [focused, setFocused] = useState(false)
  const [locks, setLocks] = useState<Partial<Record<ChapterId, ElementKey[]>>>({})
  const { panels, openPanel, resize, narrow } = useStudioLayout()
  const [showStyle, setShowStyle] = useState(styleFromHash)
  const [writing, setWriting] = useState(0)
  const [picking, setPicking] = useState(0)
  const inspector = useRef<HTMLDivElement>(null)
  const focusTrigger = useRef<HTMLButtonElement>(null)
  const exitTrigger = useRef<HTMLButtonElement>(null)
  const more = useRef<HTMLDetailsElement>(null)
  const currentFocus = useRef(focused)
  const [filmOpened, setFilmOpened] = useState(false)
  const locked = locks[chapter] ?? []
  useEffect(() => {
    function directStyle() {
      if (!styleFromHash()) return
      setShowStyle(true)
      openPanel('right', true)
    }
    directStyle()
    window.addEventListener('hashchange', directStyle)
    return () => window.removeEventListener('hashchange', directStyle)
  }, [])
  useEffect(() => {
    if (panels.film.open) setFilmOpened(true)
  }, [panels.film.open])
  const [live, setLive] = useState<ArchiveData | null>(null),
    [liveError, setLiveError] = useState(''),
    [mediaError, setMediaError] = useState('')
  const defaults = useMemo(
    () => buildJourney(createArchive({ ...empty, pageSettings: live?.pageSettings })),
    [live?.pageSettings],
  )
  const [media, setMedia] = useState<ArchiveData['photos']>([]),
    [mediaReady, setMediaReady] = useState(false)
  const mediaLinks = useRef(new Map<string, string>())
  useEffect(() => {
    const links = mediaLinks.current
    return () => {
      links.forEach((url) => URL.revokeObjectURL(url))
      links.clear()
    }
  }, [])
  const lib = useRef<HTMLElement>(null)
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (more.current?.open && !more.current.contains(event.target as Node)) more.current.open = false
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [])
  useEffect(() => {
    if (currentFocus.current === focused) return
    currentFocus.current = focused
    if (focused) exitTrigger.current?.focus()
    else focusTrigger.current?.focus()
  }, [focused])
  useEffect(() => {
    if (!writing) return
    inspector.current?.querySelector<HTMLElement>('[data-studio-text-entry]')?.focus()
  }, [writing])
  useEffect(() => {
    if (picking)
      lib.current
        ?.querySelector<HTMLInputElement>('input[type="search"]')
        ?.focus({ preventScroll: true })
  }, [picking])
  function command(name: 'undo' | 'redo' | 'focus') {
    if (review) return
    if (name === 'focus') setFocused((old) => !old)
    else if (paused && mode !== 'live' && name === 'undo') draft.undo()
    else if (paused && mode !== 'live' && name === 'redo') draft.redo()
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const field = event.target as HTMLElement | null
      if (
        event.defaultPrevented ||
        review ||
        field?.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(field?.tagName ?? '')
      )
        return
      if (event.key === 'Escape' && more.current?.open) {
        more.current.open = false
        more.current.querySelector('summary')?.focus()
        return
      }
      if (event.key === 'Escape' && focused) {
        setFocused(false)
        return
      }
      if (
        !event.altKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        event.key.toLowerCase() === 'f' &&
        !event.repeat
      ) {
        event.preventDefault()
        command('focus')
      }
      if ((!event.ctrlKey && !event.metaKey) || event.altKey || !paused || mode === 'live') return
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault()
        command(event.shiftKey ? 'redo' : 'undo')
      } else if (event.key.toLowerCase() === 'y') {
        event.preventDefault()
        command('redo')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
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
    void previewMedia(rowsRef.current, ids, abort.signal, created, mediaLinks.current)
      .then((next) => {
        if (!abort.signal.aborted) {
          setMedia(next)
          setMediaReady(true)
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) {
          setMediaError('预览图读取失败，请刷新素材后重试。')
          abort.abort()
          created.splice(0).forEach(URL.revokeObjectURL)
          setMedia([])
        }
      })
    return () => {
      abort.abort()
      created.forEach(URL.revokeObjectURL)
    }
  }, [mediaSignature, mediaEpoch])
  const sceneAssets = useMemo(() => {
    // Navigating away in preview must show the visitor's catalog. Never populate
    // a preview directory using private book names or unpublished album text.
    const scenePhotos = new Map((live?.photos ?? []).map((p) => [p.id, p]))
    const homePhotos: NonNullable<ArchiveData['homePhotos']> = []
    for (const photo of media) {
      const { id, width, height, src, originalSrc, ambientSrc, focusSrc } = photo
      const publicPhoto = scenePhotos.get(id)
      if (publicPhoto) {
        scenePhotos.set(id, { ...publicPhoto, width, height, src, originalSrc, ambientSrc, focusSrc, srcSet: undefined, thumbSrc: undefined })
      } else homePhotos.push({ id, width, height, src, originalSrc, ambientSrc, focusSrc })
    }
    return {
      ...(live ?? empty),
      homePhotos,
      photos: [...scenePhotos.values()],
    }
  }, [media, live])
  const safeLinks = useMemo(
    () => ({
      photos: new Set(sceneAssets.photos.map((p) => p.id)),
      homePhotos: new Set(sceneAssets.homePhotos.map((p) => p.id)),
      albums: new Set(sceneAssets.albums.map((a) => a.id)),
      children: new Set(sceneAssets.children.map((c) => c.id)),
    }),
    [sceneAssets],
  )
  const archive = useMemo(
    () => ({
      ...sceneAssets,
      homeStyle: draft.homeStyle,
      chapters: publicChapters(
        Object.values(draft.book),
        safeLinks.photos,
        safeLinks.albums,
        safeLinks.children,
        safeLinks.homePhotos,
      ),
    }),
    [draft.book, draft.homeStyle, sceneAssets, safeLinks],
  )
  const currentScene = useMemo(
    () => buildJourney(createArchive(archive)).find((scene) => scene.id === chapter)!,
    [archive, chapter],
  )
  useEffect(() => {
    const abort = new AbortController()
    setLiveError('')
    void fetch(publicArchiveEndpoint || projectUrl + '/functions/v1/archive', {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(12000)]),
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
    select(undefined)
    pause(true)
    if (narrow) openPanel('left', false)
  }
  function patch(value: Partial<HomeChapter>) {
    if (review) return
    draft.update(chapter, { ...draft.book[chapter], version: 2, ...value })
  }
  function move(key: ElementKey, dx: number, dy: number) {
    if (locked.includes(key)) return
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
  function resizePhoto(key: Slot, factor: number) {
    if (locked.includes(key)) return
    const profile = device === 'mobile' ? 'mobile' : 'desktop'
    const current = doc.layers?.[key]?.[profile]
    const scale = Math.round(Math.max(0.5, Math.min(1.5, (current?.scale ?? 1) * factor)) * 100) / 100
    patch({
      layers: { ...doc.layers, [key]: { ...doc.layers?.[key], [profile]: { ...current, scale } } },
    })
  }
  function toggleLock(key: ElementKey) {
    setLocks((old) => {
      const entries = old[chapter] ?? []
      return {
        ...old,
        [chapter]: entries.includes(key) ? entries.filter((value) => value !== key) : [...entries, key],
      }
    })
  }
  const photoCount = useMemo(
    () => items.filter((item) => item.kind === 'photo' && !item.deleted_at).length,
    [items],
  )
  const slot = selected && isSlot(selected) ? selected : 'main'
  const activePhoto = items.find(
    (i) => i.kind === 'photo' && i.id === doc[photoFields[slot]] && !i.deleted_at,
  )
  function openLibrary(target?: Slot) {
    if (target) pickLayer(target)
    setFocused(false)
    setFilmOpened(true)
    openPanel('film', true)
    if (!matchMedia('(pointer: coarse)').matches) setPicking((n) => n + 1)
  }
  function activate(key: ElementKey) {
    select(key)
    setShowStyle(false)
    if (isSlot(key)) openLibrary()
    else {
      setFocused(false)
      openPanel('right', true)
      setWriting((n) => n + 1)
    }
  }
  function choose(id: string) {
    patch({ [photoFields[slot]]: id })
  }
  const styleChanged = live
    ? !equal(draft.homeStyle, live.homeStyle ?? {})
    : draft.hasStyleDraft
  function openReview(ids: ChapterId[], includeStyle = false) {
    if (more.current) more.current.open = false
    const items = draft.releaseItems(includeStyle ? [...ids, 'home-style'] : ids)
    setReview({
      chapters: items.filter((item): item is ChapterWrite => item.kind === 'chapter'),
      style: items.find((item): item is HomeStyleWrite => item.kind === 'settings'),
      available: review?.available ?? chapterIds.filter((id) => ids.includes(id) || draft.unpublished.includes(id)),
    })
  }
  function openStyle() {
    setShowStyle(true)
    setMode('draft')
    pause(true)
    openPanel('right', true)
  }
  async function publishStyle() {
    setStyleError('')
    try {
      const targets = ['home-style'] as const
      await draft.commit([...targets], { items: draft.releaseItems([...targets]), photos: [] })
    } catch (issue) {
      setStyleError(errorText(issue))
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
        {mode === 'compare' && <header>{isDraft ? '草稿' : '正式版'}</header>}
        <StudioCanvas
          archive={sourceArchive}
          chapter={chapter}
          device={device}
          paused={paused}
          readOnly={!isDraft || !paused}
          selected={selected}
          title={isDraft ? '首页草稿真实画布' : '正式首页对照画布'}
          onSelect={(key) => {
            select(key)
            setShowStyle(false)
          }}
          onClearSelection={() => select(undefined)}
          onPreviewChapter={isDraft && !review ? (id) => {
            setChapter(id)
            if (chapter !== id) select(undefined)
          } : undefined}
          onDrag={move}
          onResize={resizePhoto}
          onDoubleClick={activate}
          onFocusExit={() => setFocused(false)}
          onKeyCommand={command}
          locked={locked}
          bare={focused}
        />
      </div>
    )
  }
  function returnToDashboard(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    if (!draft.dirty.length && !draft.busy) return
    event.preventDefault()
    if (draft.blocked) {
      if (confirm('草稿未保存。确定返回工作台？')) location.hash = 'dashboard'
      return
    }
    requestLeave(true)
  }
  if (!draft.ready)
    return (
      <section className="studio-loading">
        <a href="#dashboard">
          <ArrowLeft size={16} /> 返回工作台
        </a>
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
  const status = draft.busy
    ? '正在保存'
    : draft.error
      ? '保存待处理'
      : draft.dirty.length
        ? '等待自动保存'
        : draft.message || '草稿已同步'
  const showPanels = !focused && (!narrow || (paused && mode === 'draft'))
  const left = showPanels && panels.left.open
  const right = showPanels && panels.right.open
  const film = showPanels && panels.film.open

  function handlePanel(panel: StudioPanel) {
    if (!showPanels) switchVersion('draft')
    if (panel === 'film' && !film) {
      openLibrary(slot)
      return
    }
    openPanel(panel, !showPanels ? true : undefined)
  }
  function switchVersion(version: typeof mode) {
    setMode(version)
    pause(true)
    if (version === 'live') setShowStyle(false)
    if (more.current) more.current.open = false
  }
  function pickLayer(key: ElementKey, showInspector = true) {
    select(key)
    setShowStyle(false)
    pause(true)
    if (mode === 'live') setMode('draft')
    if (showInspector && narrow) openPanel('right', true)
  }
  function toggleVisibility(key: ElementKey) {
    const profile = device === 'mobile' ? 'mobile' : 'desktop'
    if (isSlot(key)) {
      const layer = doc.layers?.[key]
      patch({
        layers: {
          ...doc.layers,
          [key]: { ...layer, [profile]: { ...layer?.[profile], hidden: !layer?.[profile]?.hidden } },
        },
      })
    } else {
      const layer = doc.typography?.[key]
      patch({
        typography: {
          ...doc.typography,
          [key]: { ...layer, [profile]: { ...layer?.[profile], hidden: !layer?.[profile]?.hidden } },
        },
      })
    }
  }
  const layerRow = (key: ElementKey, name: string) => {
    const profile = device === 'mobile' ? 'mobile' : 'desktop'
    const hidden = (isSlot(key) ? doc.layers?.[key] : doc.typography?.[key])?.[profile]?.hidden
    const isLocked = locked.includes(key)
    return (
      <div className="studio-layer-row" key={key} data-active={selected === key}>
        <button aria-pressed={selected === key} title={name} onClick={() => pickLayer(key)}>
          {isSlot(key) ? <Picture size={13} /> : <Type size={13} />} <span>{name}</span>
        </button>
        <button
          aria-label={(hidden ? '显示' : '隐藏') + name}
          title={hidden ? '显示图层' : '隐藏图层'}
          disabled={!paused || mode === 'live'}
          onClick={() => toggleVisibility(key)}
        >
          {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
        <button
          aria-label={(isLocked ? '解锁' : '锁定') + name}
          title={isLocked ? '解锁图层' : '锁定画布拖动'}
          disabled={!paused || mode === 'live'}
          onClick={() => toggleLock(key)}
        >
          {isLocked ? <LockKeyhole size={13} /> : <LockKeyholeOpen size={13} />}
        </button>
      </div>
    )
  }
  return (
    <div
      className="studio"
      data-focus={focused}
      data-left={left}
      data-right={right}
      data-film={film}
      aria-label="首页策展工作室"
      style={
        {
          '--studio-left': panels.left.size + 'px',
          '--studio-right': panels.right.size + 'px',
          '--studio-film': panels.film.size + 'px',
        } as CSSProperties
      }
    >
      {focused ? (
        <header className="studio-focus-bar">
          <span>
            {chapterNames[chapter]} · {paused ? '编辑' : '预览'}
          </span>
          <button ref={exitTrigger} aria-label="退出专注模式" onClick={() => setFocused(false)}>
            <Minimize2 size={16} />
            退出专注模式 <kbd>Esc</kbd>
          </button>
        </header>
      ) : (
        <>
          <header className="studio-top">
            <div className="studio-top-title">
              <a
                className="studio-back"
                href="#dashboard"
                aria-label="返回工作台"
                title="返回工作台"
                onClick={returnToDashboard}
              >
                <ArrowLeft size={17} />
                <span>返回工作台</span>
              </a>
              <select
                className="studio-chapter-select"
                aria-label="当前章节"
                value={chapter}
                onChange={(e) => pickChapter(e.target.value as ChapterId)}
              >
                {chapterIds.map((id) => (
                  <option key={id} value={id}>
                    {chapterNames[id]}
                  </option>
                ))}
              </select>
            </div>
            <div className="studio-toolbar">
              <div className="studio-segment studio-devices" aria-label="预览设备">
                {Object.entries(devices).map(([key, [label, Icon]]) => (
                  <button
                    key={key}
                    aria-label={label}
                    title={label}
                    aria-pressed={device === key}
                    onClick={() => setDevice(key as Device)}
                  >
                    <Icon size={16} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <div className="studio-row studio-history">
                <button
                  aria-label="撤销"
                  title="撤销"
                  disabled={!draft.canUndo || !paused || mode === 'live'}
                  onClick={draft.undo}
                >
                  <Undo2 size={16} />
                </button>
                <button
                  aria-label="重做"
                  title="重做"
                  disabled={!draft.canRedo || !paused || mode === 'live'}
                  onClick={draft.redo}
                >
                  <Redo2 size={16} />
                </button>
              </div>
            </div>
            <div className="studio-toolbar studio-actions" aria-label="发布与预览">
              <span role="status" title={status} className="studio-save-state">
                <span data-pending={draft.busy || !!draft.dirty.length} />
                {status}
              </span>
              <button
                aria-pressed={!paused}
                title={paused ? '播放完整滚动预览' : '返回画布编辑'}
                onClick={() => {
                  if (mode === 'live' && !paused) setMode('draft')
                  pause(!paused)
                }}
              >
                {paused ? <Play size={15} /> : <Pause size={15} />}{' '}
                <span>{paused ? '预览' : '编辑'}</span>
              </button>
              <button
                className="studio-publish"
                disabled={draft.busy || draft.blocked || mode === 'live' || (showStyle && !styleChanged)}
                title={mode === 'live' ? '请先切回草稿画面' : undefined}
                onClick={() => (showStyle ? void publishStyle() : openReview([chapter]))}
              >
                {showStyle ? '发布首页样式' : '发布'}
              </button>
              <button
                ref={focusTrigger}
                aria-label="专注模式"
                title="专注模式（F）"
                onClick={() => setFocused(true)}
              >
                <Maximize2 size={16} />
              </button>
              <details ref={more} className="studio-more">
                <summary aria-label="更多编辑操作" title="更多编辑操作">
                  <Ellipsis size={17} />
                </summary>
                <div className="studio-more-menu">
                  <button
                    disabled={draft.busy || !draft.dirty.length || draft.blocked}
                    onClick={() => {
                      if (more.current) more.current.open = false
                      void draft.commit(studioIds)
                    }}
                  >
                    <Save size={15} />
                    保存草稿
                  </button>
                  <button disabled={draft.busy || draft.blocked || mode === 'live'} onClick={() => openReview(chapterIds)}>
                    <FilePenLine size={15} />
                    统一发布六章
                  </button>
                  <button aria-pressed={mode === 'draft'} onClick={() => switchVersion('draft')}>
                    <FilePenLine size={15} />
                    草稿画面
                  </button>
                  <button aria-pressed={mode === 'live'} onClick={() => switchVersion('live')}>
                    <Eye size={15} />
                    正式画面
                  </button>
                  <button
                    disabled={mode === 'live'}
                    onClick={() => {
                      if (more.current) more.current.open = false
                      if (confirm('将本章恢复到默认展览素材、文字和构图？可以撤销此操作。'))
                        draft.update(chapter, { id: chapter, version: 2 })
                    }}
                  >
                    <RotateCcw size={15} />
                    恢复本章默认素材与构图
                  </button>
                </div>
              </details>
            </div>
          </header>
          <div className="studio-viewbar" aria-label="编辑器面板">
            <button
              aria-controls="studio-left"
              aria-label="章节与图层"
              aria-expanded={left}
              title="章节与图层"
              onClick={() => handlePanel('left')}
            >
              <PanelLeft size={16} />
              <span>{narrow ? '图层' : '章节与图层'}</span>
            </button>
            <button
              aria-controls="studio-film"
              aria-label="摄影作品"
              aria-expanded={film}
              title="摄影作品胶卷"
              onClick={() => handlePanel('film')}
            >
              <Film size={16} />
              <span>{narrow ? '选片' : '摄影作品'}</span>
            </button>
            <button
              type="button"
              aria-controls="studio-right"
              aria-pressed={showStyle && right}
              aria-label="首页全局样式"
              title="首页全局样式"
              onClick={openStyle}
            >
              <Palette size={16} />
              <span>{narrow ? '样式' : '首页全局样式'}</span>
            </button>
            <span className="studio-stage-mode">
              {mode === 'compare'
                ? '版本对照'
                : (mode === 'live' ? '正式画面' : '草稿') +
                  ' · ' +
                  (paused && mode !== 'live' ? '编辑' : '预览')}
            </span>
            <button
              aria-label={mode === 'draft' ? '草稿与正式版对照' : '返回草稿'}
              aria-pressed={mode === 'compare'}
              onClick={() => switchVersion(mode === 'draft' ? 'compare' : 'draft')}
            >
              <Columns2 size={16} />
              <span>{mode === 'draft' ? '对照' : narrow ? '草稿' : '返回草稿'}</span>
            </button>
            <button
              aria-controls="studio-right"
              aria-expanded={right}
              title="属性面板"
              onClick={() => handlePanel('right')}
            >
              <PanelRight size={16} />
              <span>属性</span>
            </button>
          </div>
        </>
      )}
      {draft.error && !focused && (
        <div className="studio-error" role="alert">
          {draft.error} <button onClick={draft.retry}>重试保存</button>
          <button
            onClick={() => {
              if (!draft.dirty.length || confirm('重新载入将舍弃尚未保存的改动。继续？'))
                void draft.reload()
            }}
          >
            重新载入服务器草稿
          </button>
        </div>
      )}
      {mediaError && !focused && (
        <div className="studio-error" role="alert">
          {mediaError} <button onClick={() => refreshMedia((n) => n + 1)}>重新读取</button>
        </div>
      )}
      {styleError && !focused && (
        <div className="studio-error" role="alert">
          {styleError}
        </div>
      )}
      <div className="studio-layout">
        <aside id="studio-left" className="studio-structure" hidden={!left}>
          <div className="studio-panel-content">
            <h3>章节</h3>
            <nav aria-label="选择首页章节">
              {chapterIds.map((id) => (
                <button
                  key={id}
                  data-active={chapter === id}
                  aria-pressed={chapter === id}
                  aria-label={chapterNames[id]}
                  onClick={() => pickChapter(id)}
                >
                  {chapterNames[id]}
                  {draft.unpublished.includes(id) && <small className="studio-unpublished">待发布</small>}
                </button>
              ))}
            </nav>
            <h3>照片图层</h3>
            <div className="studio-layer-list" aria-label="照片图层">
              {slots(chapter).map((key) => layerRow(key, slotName(key, chapter)))}
            </div>
            <h3>文字图层</h3>
            <div className="studio-layer-list" aria-label="文字图层">
              {(Object.keys(textNames) as TextPart[]).map((key) => layerRow(key, textNames[key]))}
            </div>
          </div>
          <StudioResize panel="left" size={panels.left.size} resize={(size) => resize('left', size)} />
        </aside>
        <section
          className={'studio-stage ' + (mode === 'compare' ? 'studio-compare' : '')}
          aria-label="网页画布"
        >
          {mode !== 'live' && source('draft')}
          {mode !== 'draft' && source('live')}
        </section>
        <aside id="studio-right" className="studio-props" hidden={!right} aria-label="编辑属性">
          <StudioResize
            panel="right"
            size={panels.right.size}
            resize={(size) => resize('right', size)}
          />
          <div ref={inspector} className="studio-panel-content">
            {showStyle && mode !== 'live' ? (
              <HomeStyleControls
                config={draft.homeStyle}
                chapter={doc}
                override={chapterStyle(draft.homeStyle, doc)}
                inheritedBackground={live?.siteAppearance?.background}
                update={(value) => {
                  setStyleError('')
                  draft.updateStyle((config) => ({
                    ...config,
                    mood: value.mood,
                    environment: value.environment,
                  }))
                }}
                updateOverride={(value) => {
                  setStyleError('')
                  draft.updateStyle((config) => setChapterStyle(config, chapter, value))
                }}
                applyToAll={(field) =>
                  draft.updateStyle((config) => applyGlobalStyle(config, draft.book, field))
                }
                close={() => setShowStyle(false)}
              />
            ) : !paused || mode === 'live' ? (
              <section className="studio-inspector">
                <h3>画布预览</h3>
                <button
                  onClick={() => {
                    pause(true)
                    setMode('draft')
                  }}
                >
                  返回编辑
                </button>
              </section>
            ) : (
              <Inspector
                chapter={doc}
                defaults={defaults.find((beat) => beat.id === chapter)!}
                scene={currentScene}
                selected={selected}
                device={device}
                patch={patch}
                choose={openLibrary}
                deselect={() => select(undefined)}
                showStyle={openStyle}
                selectedName={activePhoto && labelOf(activePhoto)}
              />
            )}
          </div>
        </aside>
      </div>
      <section
        id="studio-film"
        ref={lib}
        className="studio-drawer"
        hidden={!film}
        aria-label="摄影作品胶卷"
      >
        <StudioResize panel="film" size={panels.film.size} resize={(size) => resize('film', size)} />
        <header>
          <span>
            <Film size={15} />
            摄影作品 <small>{photoCount} 张</small>
          </span>
          <label className="studio-target">
            {chapterNames[chapter]}
            <select value={slot} aria-label="更换图位" onChange={(e) => pickLayer(e.target.value as Slot, false)}>
              {slots(chapter).map((id) => <option key={id} value={id}>{slotName(id, chapter)}</option>)}
            </select>
          </label>
          {activePhoto?.data.visibility === 'private' && (
            <small role="status" className="studio-private-notice">仅供预览，私密照片不能公开</small>
          )}
          <button
            title="收起摄影作品"
            aria-label="收起摄影作品"
            onClick={() => openPanel('film', false)}
          >
            <X size={16} />
          </button>
        </header>
        <div className="studio-film-content">
          {(film || filmOpened) && (
            <PhotoLibrary
              items={items}
              book={draft.book}
              chapter={chapter}
              slot={slot}
              choose={(id) => {
                pause(true)
                setMode('draft')
                select(slot)
                setShowStyle(false)
                choose(id)
              }}
            />
          )}
        </div>
      </section>
      {review && (
        <ReleaseDialog
          chapters={review.chapters}
          style={review.style}
          available={review.available}
          styleChanged={styleChanged}
          changeTargets={openReview}
          working={items}
          archive={archive}
          live={live}
          layoutReady={mediaReady}
          layoutHints={checkCuration(
            draft.book,
            items,
            review.chapters.map(({ id }) => id),
          )
            .filter((issue) => !issue.blocking)
            .map((issue) => issue.text)}
          busy={draft.busy}
          close={() => setReview(null)}
          publish={async (photos) => {
            const release = review.style ? [...review.chapters, review.style] : review.chapters
            const result = await draft.commit(
              release.map(({ id }) => id),
              { items: release, photos },
            )
            if (result) setReview(null)
            return result
          }}
        />
      )}
    </div>
  )
}
