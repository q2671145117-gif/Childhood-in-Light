import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Ellipsis,
  Eye,
  Image as ImageIcon,
  Maximize2,
  Monitor,
  PanelRight,
  Pencil,
  Redo2,
  Smartphone,
  Tablet,
  Undo2,
  X,
} from 'lucide-react'
import {
  fullNavigation,
  fontNames,
  gallerySubtitles,
  navNames,
  pageNames,
  pageRoutes,
  pageViews,
  pagePresentation,
  sitePresentation,
  readableInk,
  viewNames,
  type PageKey,
  type PageSettings,
  type SiteAppearance,
  type NavItem,
} from '../../supabase/functions/_shared/presentation'
import { publicArchiveEndpoint, type ArchiveData } from '../data'
import { publicArchive } from '../data/publication'
import { projectUrl, type CmsItem } from './client'
import { labelOf, runContentAction, errorText, hasArchivePublication } from './contentActions'
import StudioCanvas from './StudioCanvas'
import ColorField from './ColorField'
import { ContentDialog } from './ContentDialog'
import type { Device } from './studio/model'
import { loadImages } from './studio/privateImages'
import './site-editor.css'

type Props = { section: 'pages' | 'settings'; items: CmsItem[]; onDone: () => void }
type Fields = PageSettings & Omit<SiteAppearance, 'mode'>
type Assets = ReadonlyMap<string, { id: string; photographerType: string }>
const devices = [
  ['desktop', '电脑', Monitor],
  ['tablet', '平板', Tablet],
  ['mobile', '手机', Smartphone],
] as const
type Preview = { archive: ArchiveData | null; status: string; retry: () => void }
type PageSelection = { page: PageKey; select: (page: PageKey) => void }
const pageAmbientDefaults: Record<PageKey, string> = {
  teacher: '#1e211f', young: '#f4f3ee', albums: '#17282c',
  growth: '#f7f0e3', future: '#bccfd4', updates: '#1a211d',
}

async function fetchPublicSite(signal?: AbortSignal) {
  const url = publicArchiveEndpoint || (projectUrl && projectUrl.replace(/\/$/, '') + '/functions/v1/archive')
  if (!url) throw new Error('请先连接本站公开目录。')
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error('读取已发布作品失败，请重试。')
  return publicArchive(await response.json())
}

function preservesPublicContent(target: PageKey | 'site', fields: Fields, archive: ArchiveData) {
  if (target !== 'site') {
    const live = archive.pageSettings?.[target]
    return (fields.hideIntro || fields.intro === live?.intro) &&
      (['title', 'coverId'] as const).every((key) => fields[key] === live?.[key]) &&
      (fields.featuredIds ?? []).join('/') === (live?.featuredIds ?? []).join('/')
  }
  const live = archive.siteAppearance
  const liveLabels = new Map(fullNavigation(live?.nav).map(({ key, label }) => [key, label || navNames[key]]))
  return (['name', 'englishName', 'description', 'footer', 'contact', 'logoId', 'iconId'] as const)
    .every((key) => fields[key] === live?.[key]) &&
    fullNavigation(fields.nav).every(({ key, label }) => (label || navNames[key]) === liveLabels.get(key))
}
function TextField({
  label,
  value,
  change,
  limit = 80,
  multiline = false,
  placeholder,
}: {
  label: string
  value?: string
  change: (s: string) => void
  limit?: number
  multiline?: boolean
  placeholder?: string
}) {
  return (
    <label>
      {label}
      {multiline ? (
        <textarea
          rows={3}
          value={value ?? ''}
          placeholder={placeholder}
          maxLength={limit}
          onChange={(e) => change(e.target.value)}
        />
      ) : (
        <input value={value ?? ''} placeholder={placeholder} maxLength={limit} onChange={(e) => change(e.target.value)} />
      )}
    </label>
  )
}
function PickPhoto({
  label,
  rows,
  selected,
  choose,
}: {
  label: string
  rows: CmsItem[]
  selected?: string
  choose: (id?: string) => void
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState('')
  const row = selected ? rows.find((r) => r.id === selected) : undefined
  const matches = useMemo(
    () =>
      rows.filter((r) =>
        [r.id, r.data.title, r.data.activity, r.data.takenAt]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      ),
    [rows, query],
  )
  const [limit, setLimit] = useState(24)
  const [thumbnails, setThumbnails] = useState(new Map<string, string>())
  const [imageError, setImageError] = useState('')
  const visible = matches.slice(0, limit)
  const paths = open
    ? visible.flatMap((item) => (item.media_key ? [item.media_key + '/thumb.webp'] : [])).join('|')
    : ''
  useEffect(() => {
    const controller = new AbortController(),
      created: string[] = []
    setThumbnails(new Map())
    setImageError('')
    if (paths)
      void loadImages(paths.split('|'), controller.signal, created)
        .then((images) => {
          if (!controller.signal.aborted) setThumbnails(images)
        })
        .catch(() => {
          if (!controller.signal.aborted) setImageError('部分缩略图暂不可用，可按标题继续选择。')
        })
    return () => {
      controller.abort()
      created.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [paths])
  return (
    <div className="site-asset">
      <strong>{label}</strong>
      <div>
        <span>{selected ? (row ? labelOf(row) : '此引用已撤回') : '沿用默认'}</span>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
          <ImageIcon size={15} />
          选片
        </button>
        {selected && (
          <button type="button" onClick={() => choose()}>
            清除
          </button>
        )}
      </div>
      {open && (
        <div className="site-photo-picker">
          <label>
            筛选公开作品
            <input
              value={query}
              type="search"
              placeholder="作品、日期、活动或编号"
              onChange={(e) => {
                setQuery(e.target.value)
                setLimit(24)
              }}
            />
          </label>
          <ul>
            {visible.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => {
                    choose(r.id)
                    setOpen(false)
                  }}
                >
                  {thumbnails.has(r.media_key + '/thumb.webp') && (
                    <img src={thumbnails.get(r.media_key + '/thumb.webp')} alt="" loading="lazy" />
                  )}
                  <span>{labelOf(r)}</span>
                  <small>{[r.data.takenAt, r.data.activity].filter(Boolean).join(' · ')}</small>
                </button>
              </li>
            ))}
          </ul>
          {imageError && <p role="status">{imageError}</p>}
          {!matches.length && <p>没有可选的已发布作品。</p>}
          {matches.length > limit && <button onClick={() => setLimit(limit + 24)}>再显示 24 项</button>}
        </div>
      )}
    </div>
  )
}
function move<T>(array: T[], i: number, delta: number) {
  const copy = [...array]
  ;[copy[i], copy[i + delta]] = [copy[i + delta], copy[i]]
  return copy
}
function OrderButtons({
  index,
  length,
  change,
}: {
  index: number
  length: number
  change: (d: number) => void
}) {
  return (
    <>
      <button type="button" aria-label="上移" disabled={index === 0} onClick={() => change(-1)}>
        <ArrowUp size={15} />
      </button>
      <button type="button" aria-label="下移" disabled={index === length - 1} onClick={() => change(1)}>
        <ArrowDown size={15} />
      </button>
    </>
  )
}

function EditorForm({
  target,
  rows,
  record,
  assets,
  preview,
  pages,
  onDone,
}: {
  target: PageKey | 'site'
  rows: CmsItem[]
  record?: CmsItem
  assets: Assets
  preview: Preview
  pages?: PageSelection
  onDone: () => void
}) {
  const isSite = target === 'site'
  const isGallery = target === 'teacher' || target === 'young'
  const key = isSite ? 'site-appearance' : 'page-' + target
  const title = isSite ? '网站设置' : pageNames[target]
  const inTrash = Boolean(record?.deleted_at)
  function clean(value: unknown): Fields {
    return isSite ? sitePresentation(value, assets) : pagePresentation(target, value, assets)
  }
  const [fields, setFields] = useState<Fields>(() => clean(record?.data))
  const [expected, setExpected] = useState(record?.updated_at ?? null)
  const [consent, setConsent] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [device, setDevice] = useState<Device>(() =>
    matchMedia('(max-width: 700px)').matches ? 'mobile' : 'desktop',
  )
  const [previewing, setPreviewing] = useState(false)
  const [focused, setFocused] = useState(false)
  const [confirmPublish, setConfirmPublish] = useState(false)
  const [properties, setProperties] = useState(() => !matchMedia('(max-width: 700px)').matches)
  const [history, setHistory] = useState<{ previous: Fields[]; next: Fields[] }>({
    previous: [],
    next: [],
  })
  const menu = useRef<HTMLDetailsElement>(null)
  const focusToggle = useRef<HTMLButtonElement>(null)
  const closeFocus = useRef<HTMLButtonElement>(null)
  const showProperties = properties && !previewing && !focused
  const eligible = useMemo(
    () =>
      rows.filter(
        (r) =>
          !isGallery || r.data.photographerType === (target === 'young' ? 'child' : 'teacher'),
      ),
    [target, isGallery, rows],
  )
  // Keep unsaved edits bound to their original version even when another tab changes the same record.
  useEffect(() => {
    if (!dirty) {
      setExpected(record?.updated_at ?? null)
      setFields(
        isSite ? sitePresentation(record?.data, assets) : pagePresentation(target, record?.data, assets),
      )
    }
  }, [record?.updated_at, target, assets, dirty, isSite])
  function apply(next: Fields) {
    setFields(next)
    setConsent(false)
    setDirty(true)
    setMessage('')
  }
  function change(values: Partial<Fields>) {
    setHistory({ previous: [...history.previous.slice(-49), fields], next: [] })
    apply({ ...fields, ...values })
  }
  function undo() {
    const prior = history.previous.at(-1)
    if (!prior) return
    setHistory({ previous: history.previous.slice(0, -1), next: [fields, ...history.next] })
    apply(prior)
  }
  function redo() {
    const next = history.next[0]
    if (!next) return
    setHistory({ previous: [...history.previous, fields], next: history.next.slice(1) })
    apply(next)
  }
  function exitFocus() {
    setFocused(false)
    requestAnimationFrame(() => focusToggle.current?.focus())
  }
  function shortcut(action: 'focus' | 'undo' | 'redo') {
    if (busy || confirmPublish) return
    if (action === 'focus') {
      if (focused) exitFocus()
      else setFocused(true)
    } else if (action === 'undo') undo()
    else redo()
  }
  useEffect(() => {
    if (focused) closeFocus.current?.focus()
  }, [focused])
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (
        event.defaultPrevented ||
        confirmPublish ||
        document.fullscreenElement ||
        target?.closest('input, textarea, select, [contenteditable], dialog')
      )
        return
      if (event.key === 'Escape') {
        if (menu.current?.open) {
          menu.current.open = false
          menu.current.querySelector('summary')?.focus()
        } else if (focused) exitFocus()
        return
      }
      const key = event.key.toLowerCase()
      if (event.altKey) return
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey && key === 'f' && !event.repeat) {
        event.preventDefault()
        shortcut('focus')
      } else if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
        event.preventDefault()
        shortcut(key === 'y' || event.shiftKey ? 'redo' : 'undo')
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  })
  useEffect(() => {
    if (!dirty) return
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [dirty])
  function mayLeave() {
    return !busy && (!dirty || window.confirm('此配置有未保存的修改。仍要离开吗？'))
  }
  function leave(event: MouseEvent<HTMLAnchorElement>) {
    if (!mayLeave()) event.preventDefault()
  }
  const recommendedInk = readableInk(fields.background, fields.ink)
  const lowContrast = isSite && recommendedInk.toLowerCase() !== (fields.ink || '#191c19').toLowerCase()
  const site = preview.archive?.siteAppearance
  const ownPage = fields.useOwnAmbient ?? (!!fields.ambient && !site?.background)
  const previewRoute = isSite ? '/' : isGallery
    ? pageRoutes[target] + '?view=' + (fields.mode || site?.mode || 'depth')
    : pageRoutes[target]
  const nav = fullNavigation(fields.nav)
  const featured = fields.featuredIds ?? []
  function changeNav(index: number, patch: Partial<NavItem>) {
    change({ nav: nav.map((n, i) => (i === index ? { ...n, ...patch } : n)) })
  }
  async function save(publish: boolean) {
    if (busy || inTrash) return
    setBusy(true)
    setMessage('')
    try {
      const item = {
        kind: 'settings',
        id: key,
        data: { ...clean(fields), configVersion: 1, visibility: 'public' },
        expected_updated_at: expected,
      }
      if (publish && !consent) {
        const previewMatches = preview.archive && preservesPublicContent(target, item.data, preview.archive)
        const latest = previewMatches ? await fetchPublicSite().catch(() => null) : null
        if (!latest || !preservesPublicContent(target, item.data, latest)) {
          setConfirmPublish(true)
          return
        }
      }
      if (publish) {
        const receipt = await runContentAction('cms_publish_reviewed', { p_items: [item], p_consent: true })
        if (receipt?.ok !== true || !receipt.release_id)
          throw new Error('服务器未确认发布，请检查发布记录。')
      } else {
        const count = await runContentAction('cms_save_items', { p_items: [item] })
        if (count !== 1) throw new Error('未能确认草稿已保存，请重新载入核对。')
      }
      await onDone()
      setDirty(false)
      setConsent(false)
      setConfirmPublish(false)
      setMessage(publish ? '配置已发布。' : '草稿已保存。')
      if (publish) preview.retry()
    } catch (e) {
      setConfirmPublish(false)
      setMessage(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const { archive } = preview
  const snapshot = useMemo(
    () =>
      archive &&
      (isSite
        ? { ...archive, siteAppearance: sitePresentation(fields, assets) }
        : {
            ...archive,
            pageSettings: {
              ...archive.pageSettings,
              [target]: pagePresentation(target, fields, assets),
            },
          }),
    [archive, fields, assets, target],
  )
  let note = '沿用原版设置'
  if (inTrash) note = '配置在回收站'
  else if (dirty) note = '有未保存修改'
  else if (record) note = record.status === 'published' ? '已发布' : '已存草稿'

  return (
    <section
      className="site-editor"
      data-focus={focused || undefined}
      data-properties={showProperties || undefined}
    >
      {focused ? (
        <header className="site-toolbar site-focus-toolbar">
          <span>{title}</span>
          <button ref={closeFocus} type="button" onClick={exitFocus}>
            <X size={16} /> 退出专注模式
          </button>
        </header>
      ) : (
        <header className="site-toolbar">
          <div className="site-toolbar-start">
            <a href="#dashboard" onClick={leave} aria-label="返回工作台">
              <ArrowLeft size={17} />
              <span>工作台</span>
            </a>
            {pages ? (
              <select
                aria-label="可编辑页面"
                value={pages.page}
                onChange={(e) => {
                  if (mayLeave()) pages.select(e.target.value as PageKey)
                  else e.currentTarget.value = pages.page
                }}
              >
                {Object.entries(pageNames).map(([page, name]) => (
                  <option key={page} value={page}>
                    {name}
                  </option>
                ))}
              </select>
            ) : (
              <h1>{title}</h1>
            )}
          </div>
          <div className="site-device-control" aria-label="预览设备" role="group">
            {devices.map(([d, label, Icon]) => (
              <button
                key={d}
                aria-pressed={device === d}
                title={label}
                aria-label={label}
                onClick={() => setDevice(d)}
              >
                <Icon size={16} />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <div className="site-toolbar-end">
            <div className="site-history" aria-label="编辑历史" role="group">
              <button
                type="button"
                aria-label="撤销"
                title="撤销"
                disabled={busy || !history.previous.length}
                onClick={undo}
              >
                <Undo2 size={16} />
              </button>
              <button
                type="button"
                aria-label="重做"
                title="重做"
                disabled={busy || !history.next.length}
                onClick={redo}
              >
                <Redo2 size={16} />
              </button>
            </div>
            <span className="site-save-status" role="status" title={note}>
              {note}
            </span>
            <button type="button" aria-pressed={previewing} onClick={() => setPreviewing(!previewing)}>
              {previewing ? <Pencil size={16} /> : <Eye size={16} />}
              <span>{previewing ? '继续编辑' : '预览'}</span>
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy || inTrash}
              onClick={() => void save(true)}
            >
              {busy && !confirmPublish ? '处理中…' : '发布'}
            </button>
            <button
              ref={focusToggle}
              className="site-tool-icon"
              type="button"
              aria-label="专注模式"
              title="专注模式"
              onClick={() => setFocused(true)}
            >
              <Maximize2 size={16} />
            </button>
            <details
              ref={menu}
              className="site-more"
              onBlur={(event) => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
                  event.currentTarget.open = false
              }}
            >
              <summary aria-label="更多操作" title="更多操作">
                <Ellipsis size={19} />
              </summary>
              <div>
                <button
                  type="button"
                  disabled={busy || inTrash}
                  onClick={() => {
                    if (menu.current) menu.current.open = false
                    void save(false)
                  }}
                >
                  保存草稿
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (menu.current) menu.current.open = false
                    setHistory({ previous: [...history.previous.slice(-49), fields], next: [] })
                    apply({})
                    setMessage('已还原，保存后生效。')
                  }}
                >
                  恢复默认配置
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (menu.current) menu.current.open = false
                    preview.retry()
                  }}
                >
                  刷新预览素材
                </button>
              </div>
            </details>
          </div>
        </header>
      )}
      {message && (
        <p className="site-editor-feedback" role="status">
          {message}
        </p>
      )}
      <div className="site-workarea">
        <section className="site-preview" aria-label="实际网页预览">
          {snapshot ? (
            <StudioCanvas
              archive={snapshot}
              device={device}
              readOnly
              chapter={target === 'future' ? 'future' : 'opening'}
              initialRoute={previewRoute}
              title="网站配置草稿预览"
              onFocusExit={focused ? exitFocus : undefined}
              onKeyCommand={shortcut}
            />
          ) : (
            <div className="site-preview-status" role="status">
              <p>{preview.status}</p>
              {preview.status !== '正在载入实际页面…' && (
                <button type="button" onClick={preview.retry}>
                  重试
                </button>
              )}
            </div>
          )}
          {!focused && !previewing && !showProperties && (
            <button className="site-properties-toggle" type="button" onClick={() => setProperties(true)}>
              <PanelRight size={16} /> 显示属性
            </button>
          )}
        </section>
        <aside className="site-properties" hidden={!showProperties}>
          <header>
            <h2>{isSite ? '网站设置' : '页面属性'}</h2>
            <button
              type="button"
              title="隐藏属性"
              aria-label="隐藏属性"
              onClick={() => setProperties(false)}
            >
              <PanelRight size={16} />
            </button>
          </header>
          {inTrash && (
            <p className="cms-notice">
              请先从<a href="#trash">回收站</a>恢复此配置。
            </p>
          )}
          <fieldset disabled={busy || inTrash}>
            {!isSite ? (
              <>
                <div className="site-field-grid">
                  <TextField
                    label="页面标题"
                    value={fields.title}
                    placeholder={pageNames[target]}
                    change={(title) => change({ title })}
                  />
                  <TextField
                    label={isGallery ? '开场副标题' : '介绍文字'}
                    multiline={!isGallery}
                    limit={420}
                    value={fields.intro}
                    placeholder={isGallery ? gallerySubtitles[target] : undefined}
                    change={(intro) => change({ intro })}
                  />
                  {isGallery && (
                    <label className="site-scope-toggle">
                      <input type="checkbox" checked={!fields.hideIntro}
                        onChange={(e) => change({ hideIntro: e.target.checked ? undefined : true })} />
                      显示开场副标题
                    </label>
                  )}
                  {target === 'future' ? (
                    <a className="site-scope-link" href="#home?chapter=future" onClick={leave}>在首页编辑「写给未来」章节样式</a>
                  ) : (
                    <div className="site-field-grid site-page-scope">
                      <label className="site-scope-toggle">
                        <input type="checkbox" checked={ownPage} onChange={(e) => change({ useOwnAmbient: e.target.checked })}/>
                        本页面使用独立环境色
                      </label>
                      {ownPage ? (
                        <>
                          <ColorField label="页面环境色" value={fields.ambient}
                            fallback={site?.background ?? pageAmbientDefaults[target]} onChange={(ambient) => change({ ambient })}/>
                          <button type="button" onClick={() => change({ useOwnAmbient: false })}>恢复网站默认样式</button>
                        </>
                      ) : <a className="site-scope-link" href="#settings" onClick={leave}>查看全站视觉设置</a>}
                    </div>
                  )}
                  {!!pageViews[target].length && (
                    <label>
                      首次访问浏览方式
                      <select
                        value={fields.mode || ''}
                        onChange={(e) => change({ mode: e.target.value as Fields['mode'] })}
                      >
                        <option value="">沿用网站设置</option>
                        {pageViews[target].map((v) => (
                          <option key={v} value={v}>
                            {viewNames[v]}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <PickPhoto
                  label={isGallery ? '开场主照片' : '页面封面'}
                  rows={eligible}
                  selected={fields.coverId}
                  choose={(coverId) => change({ coverId })}
                />
                <h3>{isGallery ? '开场精选及展示顺序' : '精选作品及展示顺序'}</h3>
                {isGallery && <p className="site-scope-note">开场最多展示 12 张，主照片排在最前。精选留空时先使用本展厅已标记的精选作品，无标记时按拍摄时段自动选片。</p>}
                <ol className="site-order">
                  {featured.map((id, i) => (
                    <li key={id}>
                      <span>
                        {labelOf(rows.find((r) => r.id === id) ?? ({ id, data: {} } as CmsItem))}
                      </span>
                      <OrderButtons
                        index={i}
                        length={featured.length}
                        change={(d) => change({ featuredIds: move(featured, i, d) })}
                      />
                      <button
                        onClick={() => change({ featuredIds: featured.filter((key) => key !== id) })}
                      >
                        移除
                      </button>
                    </li>
                  ))}
                </ol>
                {featured.length < 100 && (
                  <PickPhoto
                    label="添加精选"
                    rows={eligible.filter((r) => !featured.includes(r.id) && (!isGallery || r.id !== fields.coverId))}
                    choose={(id) => id && change({ featuredIds: [...featured, id] })}
                  />
                )}
              </>
            ) : (
              <>
                <h3 className="site-visual-heading">全站视觉</h3>
                <div className="site-field-grid">
                  <label>
                    默认字体
                    <select
                      value={fields.font || ''}
                      onChange={(e) => change({ font: e.target.value as SiteAppearance['font'] })}
                    >
                      <option value="">原版字体</option>
                      {Object.entries(fontNames).map(([key, name]) => (
                        <option key={key} value={key}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <ColorField
                    label="网站默认背景"
                    value={fields.background}
                    fallback="#f4f0e7"
                    onChange={(background) => change({ background })}
                  />
                  <ColorField
                    label="网站默认文字"
                    value={fields.ink}
                    fallback={readableInk(fields.background)}
                    onChange={(ink) => change({ ink })}
                  />
                  {lowContrast && <p className="site-scope-note" role="status">预览与发布会采用清晰文字色 {recommendedInk.toUpperCase()}。</p>}
                  <a className="site-scope-link" href="#home?style=global" onClick={leave}>首页全局样式</a>
                </div>
                <details>
                  <summary>展览目录样式</summary>
                  <div className="site-field-grid">
                    <label>
                      全屏目录呈现
                      <select value={fields.navStyle || ''} onChange={(e) => change({ navStyle: e.target.value === 'solid' ? 'solid' : undefined })}>
                        <option value="">原版环境色</option><option value="solid">自定义底色</option>
                      </select>
                    </label>
                    <ColorField label="目录背景" value={fields.navBackground} fallback={fields.background ?? '#20241f'}
                      onChange={(navBackground) => change({ ...(navBackground && { navStyle: 'solid' }), navBackground })}/>
                    <ColorField label="导航与目录文字" value={fields.navInk} fallback={readableInk(fields.navBackground ?? fields.background ?? '#20241f', fields.ink ?? '#fff8e9')}
                      onChange={(navInk) => change({ navInk })}/>
                    <p className="site-scope-note">顶部导航没有底色，文字随页面明暗适配。</p>
                  </div>
                </details>
                <details>
                  <summary>页脚样式</summary>
                  <div className="site-field-grid">
                    <label>
                      页脚排列
                      <select value={fields.footerStyle || ''} onChange={(e) => change({ footerStyle: e.target.value === 'centered' ? 'centered' : undefined })}>
                        <option value="">原版排版</option><option value="centered">居中</option>
                      </select>
                    </label>
                    <ColorField label="页脚背景" value={fields.footerBackground} fallback={fields.background ?? '#161d1b'}
                      onChange={(footerBackground) => change({ footerBackground })}/>
                    <ColorField label="页脚文字色" value={fields.footerInk} fallback={readableInk(fields.footerBackground ?? fields.background ?? '#161d1b', fields.ink ?? '#f4efe6')}
                      onChange={(footerInk) => change({ footerInk })}/>
                    <TextField label="页脚文案" value={fields.footer} limit={180} change={(footer) => change({ footer })}/>
                  </div>
                </details>
                <details>
                  <summary>网站名称与标志</summary>
                  <div className="site-field-grid">
                    <TextField label="网站名称" value={fields.name} limit={40} change={(name) => change({ name })}/>
                    <TextField label="英文名称" value={fields.englishName} change={(englishName) => change({ englishName })}/>
                    <TextField label="网站介绍" value={fields.description} multiline limit={300} change={(description) => change({ description })}/>
                    <TextField label="公开联系方式" value={fields.contact} limit={140} change={(contact) => change({ contact })}/>
                  </div>
                  <PickPhoto label="网站标志" rows={rows} selected={fields.logoId} choose={(logoId) => change({ logoId })}/>
                  <PickPhoto label="浏览器标签图标" rows={rows} selected={fields.iconId} choose={(iconId) => change({ iconId })}/>
                </details>
                <details>
                  <summary>网站默认浏览方式</summary>
                  <div className="site-field-grid">
                  <label>
                    默认浏览模式
                    <select
                      value={fields.mode || ''}
                      onChange={(e) => change({ mode: e.target.value as Fields['mode'] })}
                    >
                      <option value="">各页原版模式</option>
                      {pageViews.teacher.map((v) => (
                        <option key={v} value={v}>
                          {viewNames[v]}
                        </option>
                      ))}
                    </select>
                  </label>
                  </div>
                </details>
                <details>
                  <summary>导航名称与顺序</summary>
                  <ol className="site-order">
                    {nav.map((n, i) => (
                      <li key={n.key}>
                        <label>
                          {navNames[n.key]}
                          <input
                            aria-label={navNames[n.key] + '名称'}
                            value={n.label || ''}
                            maxLength={20}
                            placeholder={navNames[n.key]}
                            onChange={(e) => changeNav(i, { label: e.target.value })}
                          />
                        </label>
                        <OrderButtons
                          index={i}
                          length={nav.length}
                          change={(d) => change({ nav: move(nav, i, d) })}
                        />
                        {n.key !== 'directory' && (
                          <label>
                            <input
                              type="checkbox"
                              checked={!n.hidden}
                              onChange={(e) => changeNav(i, { hidden: !e.target.checked })}
                            />
                            显示
                          </label>
                        )}
                      </li>
                    ))}
                  </ol>
                </details>
                <details>
                  <summary>首页高级动画节奏</summary>
                  <div className="site-field-grid">
                    {(
                      [
                        ['speed', '开场播放速度'],
                        ['follow', '镜头跟随强度'],
                        ['blur', '摄影层景深'],
                        ['distance', '章节滚动距离'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key}>
                        {label} · {(fields.motion?.[key] ?? 1).toFixed(2)} 倍
                        <input
                          type="range"
                          min=".65"
                          max="1.45"
                          step=".05"
                          value={fields.motion?.[key] ?? 1}
                          onChange={(e) =>
                            change({ motion: { ...fields.motion, [key]: Number(e.target.value) } })
                          }
                        />
                      </label>
                    ))}
                  </div>
                </details>
              </>
            )}
          </fieldset>
        </aside>
      </div>
      {confirmPublish && (
        <ContentDialog
          title={'发布' + title}
          close={() => {
            setConfirmPublish(false)
            setConsent(false)
          }}
          busy={busy}
          closeButton={false}
        >
          <div className="site-publish-review">
            <p>确认后，此配置会显示在访客看到的正式页面。</p>
            <label>
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              已确认所选作品、联系方式及文字的公开授权
            </label>
          </div>
          <footer>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirmPublish(false)
                setConsent(false)
              }}
            >
              取消
            </button>
            <button
              type="button"
              className="primary"
              disabled={!consent || busy}
              onClick={() => void save(true)}
            >
              {busy ? '正在发布…' : '确认发布'}
            </button>
          </footer>
        </ContentDialog>
      )}
    </section>
  )
}
export default function SiteEditor({ section, items, onDone }: Props) {
  const [page, setPage] = useState<PageKey>('teacher')
  const target = section === 'settings' ? 'site' : page
  const key = target === 'site' ? 'site-appearance' : 'page-' + target
  const record = items.find((r) => r.kind === 'settings' && r.id === key)
  const [archive, setArchive] = useState<ArchiveData | null>(null)
  const rows = useMemo(() => {
    if (!archive) return items.filter(hasArchivePublication)
    const published = new Map(archive.photos.map((photo) => [photo.id, photo]))
    return items.flatMap((row) => {
      const photo = row.kind === 'photo' && !row.deleted_at ? published.get(row.id) : undefined
      return photo
        ? [
            {
              ...row,
              data: { ...row.data, title: photo.title, photographerType: photo.photographerType },
            },
          ]
        : []
    })
  }, [archive, items])
  const assets = useMemo(
    () =>
      new Map(
        rows.map((r) => [r.id, { id: r.id, photographerType: r.data.photographerType || 'teacher' }]),
      ),
    [rows],
  )
  const [status, setStatus] = useState('正在载入实际页面…')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setStatus('正在载入实际页面…')
    void fetchPublicSite(controller.signal).then((catalogue) => {
      if (!controller.signal.aborted) setArchive(catalogue)
    }).catch((e) => {
      if (!controller.signal.aborted) setStatus(errorText(e))
    })
    return () => controller.abort()
  }, [revision])

  return (
    <EditorForm
      key={key}
      target={target}
      record={record}
      rows={rows}
      assets={assets}
      preview={{
        archive,
        status,
        retry: () => {
          setArchive(null)
          setRevision((value) => value + 1)
        },
      }}
      pages={section === 'pages' ? { page, select: setPage } : undefined}
      onDone={onDone}
    />
  )
}
