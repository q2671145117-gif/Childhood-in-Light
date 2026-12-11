import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Eye, Image as ImageIcon, LayoutTemplate, Save, Send } from 'lucide-react'
import {
  fullNavigation,
  fontNames,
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
import { labelOf, runContentAction, errorText } from './contentActions'
import StudioCanvas from './StudioCanvas'
import { loadImages } from './studio/privateImages'
import './site-editor.css'

type Props = { section: 'pages' | 'settings'; items: CmsItem[]; onDone: () => void }
type Fields = PageSettings & Omit<SiteAppearance, 'mode'>
type Assets = ReadonlyMap<string, { id: string; photographerType: string }>
const pageKeys = Object.keys(pageNames) as PageKey[]
function TextField({
  label,
  value,
  change,
  limit = 80,
  multiline = false,
}: {
  label: string
  value?: string
  change: (s: string) => void
  limit?: number
  multiline?: boolean
}) {
  return (
    <label>
      {label}
      {multiline ? (
        <textarea
          rows={3}
          value={value ?? ''}
          maxLength={limit}
          onChange={(e) => change(e.target.value)}
        />
      ) : (
        <input value={value ?? ''} maxLength={limit} onChange={(e) => change(e.target.value)} />
      )}
    </label>
  )
}
function ColorField({
  label,
  value,
  placeholder,
  change,
}: {
  label: string
  value?: string
  placeholder: string
  change: (s?: string) => void
}) {
  return (
    <div className="site-color">
      <label>
        {label}
        <input type="color" value={value || placeholder} onChange={(e) => change(e.target.value)} />
      </label>
      {value && (
        <button type="button" onClick={() => change()}>
          沿用默认
        </button>
      )}
    </div>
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
  onDone,
}: {
  target: PageKey | 'site'
  rows: CmsItem[]
  record?: CmsItem
  assets: Assets
  onDone: () => void
}) {
  const isSite = target === 'site'
  const key = isSite ? 'site-appearance' : 'page-' + target
  function clean(value: unknown): Fields {
    return isSite ? sitePresentation(value, assets) : pagePresentation(target, value, assets)
  }
  const [fields, setFields] = useState<Fields>(() => clean(record?.data))
  const [expected, setExpected] = useState(record?.updated_at ?? null)
  const [consent, setConsent] = useState(false),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('')
  const [archive, setArchive] = useState<ArchiveData | null>(null),
    [device, setDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop')
  const eligible = useMemo(
    () =>
      rows.filter(
        (r) =>
          (target !== 'young' && target !== 'teacher') ||
          (r.data.photographerType === 'child') === (target === 'young'),
      ),
    [target, rows],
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
  function change(values: Partial<Fields>) {
    setFields((current) => ({ ...current, ...values }))
    setConsent(false)
    setDirty(true)
    setMessage('')
  }
  const recommendedInk = readableInk(fields.background, fields.ink)
  const lowContrast = isSite && recommendedInk.toLowerCase() !== (fields.ink || '#191c19').toLowerCase()
  const nav = fullNavigation(fields.nav)
  const featured = fields.featuredIds ?? []
  function changeNav(index: number, patch: Partial<NavItem>) {
    change({ nav: nav.map((n, i) => (i === index ? { ...n, ...patch } : n)) })
  }
  async function save(publish: boolean) {
    if (busy || lowContrast || (publish && !consent)) return
    setBusy(true)
    setMessage('')
    try {
      const item = {
        kind: 'settings',
        id: key,
        data: { ...clean(fields), configVersion: 1, visibility: 'public' },
        expected_updated_at: expected,
      }
      if (publish) await runContentAction('cms_publish_reviewed', { p_items: [item], p_consent: true })
      else await runContentAction('cms_save_items', { p_items: [item] })
      await onDone()
      setDirty(false)
      setConsent(false)
      setMessage(publish ? '配置已发布。' : '草稿已保存。')
    } catch (e) {
      setMessage(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  async function openPreview() {
    if (archive) {
      setArchive(null)
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const url =
        publicArchiveEndpoint || (projectUrl && projectUrl.replace(/\/$/, '') + '/functions/v1/archive')
      if (!url) throw new Error('请先连接本站公开目录，再预览有实际作品的页面。')
      const result = await fetch(url, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      })
      if (!result.ok) throw new Error('读取已发布作品失败，请重试。')
      setArchive(publicArchive(await result.json()))
    } catch (e) {
      setMessage(errorText(e))
    } finally {
      setBusy(false)
    }
  }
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
  return (
    <section className="cms-panel site-editor">
      <header>
        <div>
          <h2>{isSite ? '网站外观与导航' : pageNames[target]}</h2>
          <small>
            {dirty
              ? '有未保存修改'
              : record?.status === 'published'
                ? '已发布'
                : record
                  ? '已存草稿'
                  : '沿用原版设置'}
          </small>
        </div>
        <button disabled={busy} onClick={() => void openPreview()}>
          <Eye size={16} />
          {archive ? '收起预览' : '预览实际页面'}
        </button>
      </header>
      {snapshot && (
        <section className="site-preview" aria-label="实际网页预览">
          <div className="cms-actions">
            {(['desktop', 'tablet', 'mobile'] as const).map((d, i) => (
              <button key={d} aria-pressed={device === d} onClick={() => setDevice(d)}>
                {['电脑', '平板', '手机'][i]}
              </button>
            ))}
          </div>
          <StudioCanvas
            archive={snapshot}
            device={device}
            readOnly
            initialRoute={isSite ? '/' : pageRoutes[target]}
            title="网站配置草稿预览"
          />
        </section>
      )}
      <fieldset disabled={busy}>
        {!isSite ? (
          <>
            <div className="site-field-grid">
              <TextField label="页面标题" value={fields.title} change={(title) => change({ title })} />
              <TextField
                label="介绍文字"
                multiline
                limit={420}
                value={fields.intro}
                change={(intro) => change({ intro })}
              />
              <ColorField
                label="环境色"
                value={fields.ambient}
                placeholder="#263c33"
                change={(ambient) => change({ ambient })}
              />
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
              label="页面封面"
              rows={eligible}
              selected={fields.coverId}
              choose={(coverId) => change({ coverId })}
            />
            <h3>精选作品及展示顺序</h3>
            <ol className="site-order">
              {featured.map((id, i) => (
                <li key={id}>
                  <span>{labelOf(rows.find((r) => r.id === id) ?? ({ id, data: {} } as CmsItem))}</span>
                  <OrderButtons
                    index={i}
                    length={featured.length}
                    change={(d) => change({ featuredIds: move(featured, i, d) })}
                  />
                  <button onClick={() => change({ featuredIds: featured.filter((key) => key !== id) })}>
                    移除
                  </button>
                </li>
              ))}
            </ol>
            {featured.length < 100 && (
              <PickPhoto
                label="添加精选"
                rows={eligible.filter((r) => !featured.includes(r.id))}
                choose={(id) => id && change({ featuredIds: [...featured, id] })}
              />
            )}
          </>
        ) : (
          <>
            <div className="site-field-grid">
              <TextField
                label="网站名称"
                value={fields.name}
                limit={40}
                change={(name) => change({ name })}
              />
              <TextField
                label="英文名称"
                value={fields.englishName}
                change={(englishName) => change({ englishName })}
              />
              <TextField
                label="网站介绍"
                value={fields.description}
                multiline
                limit={300}
                change={(description) => change({ description })}
              />
              <TextField
                label="页脚文字"
                value={fields.footer}
                limit={180}
                change={(footer) => change({ footer })}
              />
              <TextField
                label="公开联系方式"
                value={fields.contact}
                limit={140}
                change={(contact) => change({ contact })}
              />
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
                label="默认背景"
                value={fields.background}
                placeholder="#f4f0e7"
                change={(background) => change({ background })}
              />
              <ColorField
                label="默认文字"
                value={fields.ink}
                placeholder="#191c19"
                change={(ink) => change({ ink })}
              />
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
            <PickPhoto
              label="网站标志"
              rows={rows}
              selected={fields.logoId}
              choose={(logoId) => change({ logoId })}
            />
            <PickPhoto
              label="浏览器标签图标"
              rows={rows}
              selected={fields.iconId}
              choose={(iconId) => change({ iconId })}
            />
            <details>
              <summary>顶部导航</summary>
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
              <summary>高级动画设置</summary>
              <div className="site-field-grid">
                {(
                  [
                    ['speed', '开场播放速度'],
                    ['follow', '镜头跟随强度'],
                    ['blur', '背景虚化'],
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
      {lowContrast && (
        <p className="cms-notice" role="alert">
          所选文字和背景的对比度低于 4.5∶1。调整配色后即可保存或发布。{' '}
          <button type="button" onClick={() => change({ ink: recommendedInk })}>
            采用清晰文字色
          </button>
        </p>
      )}
      <div className="site-editor-save">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (window.confirm('将此配置恢复为原版设置？保存前可以重新载入草稿。')) {
              setFields({})
              setConsent(false)
              setDirty(true)
              setMessage('已还原，保存后生效。')
            }
          }}
        >
          恢复默认配置
        </button>
        <label>
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          已确认所选作品、联系方式及文字的公开授权
        </label>
        <div className="cms-actions">
          <button disabled={busy || lowContrast} onClick={() => void save(false)}>
            <Save size={16} />
            保存草稿
          </button>
          <button
            className="primary"
            disabled={!consent || busy || lowContrast}
            onClick={() => void save(true)}
          >
            <Send size={16} />
            发布配置
          </button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  )
}
export default function SiteEditor({ section, items, onDone }: Props) {
  const [page, setPage] = useState<PageKey>('teacher')
  const target = section === 'settings' ? 'site' : page
  const key = target === 'site' ? 'site-appearance' : 'page-' + target
  const record = items.find((r) => r.kind === 'settings' && r.id === key && !r.deleted_at)
  const rows = useMemo(
    () => items.filter((r) => r.kind === 'photo' && !r.deleted_at && !!r.published_at),
    [items],
  )
  const assets = useMemo(
    () =>
      new Map(
        rows.map((r) => [r.id, { id: r.id, photographerType: r.data.photographerType || 'teacher' }]),
      ),
    [rows],
  )
  return (
    <>
      {section === 'pages' && (
        <nav className="site-page-tabs" aria-label="可编辑页面">
          {pageKeys.map((k) => (
            <button
              type="button"
              key={k}
              aria-current={page === k ? 'page' : undefined}
              onClick={() => setPage(k)}
            >
              <LayoutTemplate size={15} />
              {pageNames[k]}
            </button>
          ))}
        </nav>
      )}
      <EditorForm
        key={key}
        target={target}
        record={record}
        rows={rows}
        assets={assets}
        onDone={onDone}
      />
    </>
  )
}
