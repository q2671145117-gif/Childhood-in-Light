import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowUpRight,
  CloudUpload,
  Database,
  HardDrive,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react'
import { client, chineseError, type CmsItem } from './client'
import { labelOf } from './contentActions'
import { chapterNames } from '../data/chapters'
import './dashboard.css'

type StorageReport = {
  bytes: number
  files: number
  unknownSize: number
  variants: Record<string, number>
  livePhotos: number
  privatePhotos: number
  failed30d: number
  unreferenced: number
  unreferencedBytes: number
  candidateKeys: Array<{ key: string; bytes: number; files: number; last_seen: string }>
}
type Release = { id: number; action: string; status: string; created_at: string }
const verbs: Record<string, string> = {
  publish: '发布',
  review: '审核发布',
  unpublish: '取消发布',
  trash: '移入回收站',
  restore: '恢复草稿',
  rollback: '回退发布',
}
const variants: Record<string, string> = {
  'display.webp': '高清展示',
  'medium.webp': '中等尺寸',
  'thumb.webp': '缩略图',
  'focus.webp': '景深',
  'ambient.webp': '环境背景',
}
const byteSize = (n: number) =>
  n < 1024 * 1024
    ? (n / 1024).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + ' KiB'
    : (n / 1024 / 1024).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + ' MiB'
const time = (value: string) =>
  new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
const endpoint = import.meta.env.VITE_PUBLIC_ARCHIVE_URL?.trim()
export default function Dashboard({ items, storage }: { items: CmsItem[]; storage: boolean }) {
  const [report, setReport] = useState<StorageReport | null>(null)
  const [logs, setLogs] = useState<Release[]>([])
  const [db, setDb] = useState('正在检查'),
    [api, setApi] = useState('正在检查')
  const [counter, refresh] = useState(0),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false)
  const budgetRow = items.find(
    (i) => i.kind === 'settings' && i.id === 'storage-budget' && !i.deleted_at,
  )
  const [threshold, setThreshold] = useState<number>(Number(budgetRow?.data.mib ?? 953.7))
  const [budgetVersion, setBudgetVersion] = useState<string | null>(budgetRow?.updated_at ?? null)
  useEffect(() => {
    setThreshold(Number(budgetRow?.data.mib ?? 953.7))
    setBudgetVersion(budgetRow?.updated_at ?? null)
  }, [budgetRow?.updated_at])
  useEffect(() => {
    let active = true
    const abort = new AbortController()
    setDb('正在检查')
    setApi('正在检查')
    async function load() {
      const [metrics, releases] = await Promise.all([
        client.rpc('cms_storage_report').abortSignal(abort.signal),
        client
          .from('cms_releases')
          .select('id,action,status,created_at')
          .order('id', { ascending: false })
          .limit(5)
          .abortSignal(abort.signal),
      ])
      if (!active) return
      setReport(metrics.error ? null : (metrics.data as StorageReport))
      setDb(releases.error ? '连接失败' : '已连接')
      setLogs(releases.data ?? [])
    }
    void load().catch(() => {
      if (active) {
        setDb('连接失败')
        setReport(null)
        setLogs([])
      }
    })
    if (endpoint)
      void fetch(endpoint, {
        method: 'HEAD',
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
      })
        .then((r) => {
          if (active) setApi(r.ok ? '已连接' : '请求失败')
        })
        .catch(() => {
          if (active) setApi('连接失败')
        })
    else setApi('未设置公开目录地址')
    return () => {
      active = false
      abort.abort()
    }
  }, [items, counter])
  const records = items.filter((i) => !i.deleted_at),
    photos = records.filter((i) => i.kind === 'photo')
  const pending = photos.filter((item) => item.status === 'draft').length
  const recent = [...photos].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5)
  const counts = [
    ['photos', '全部照片', photos.length],
    ['photos', '公开展示中', report?.livePhotos],
    ['drafts', '待发布照片', pending],
    ['photos', '仅后台可见', report?.privatePhotos],
    ['albums', '日期相册', records.filter((i) => i.kind === 'album').length],
    ['children', '成长小册', records.filter((i) => i.kind === 'child').length],
  ] as const
  const photoIds = new Set(photos.map((p) => p.id))
  const chapterRows = Object.entries(chapterNames).map(([id, name]) => {
    const record = records.find((i) => i.kind === 'chapter' && i.id === id)
    const keys =
      id === 'opening'
        ? ['imageId', 'echoId', 'foregroundId', 'backgroundId']
        : ['imageId', 'echoId', 'backgroundId']
    const override = keys.filter((k) => record?.data[k])
    return {
      id,
      name,
      assigned: override.length,
      missing: override.filter((k) => !photoIds.has(record!.data[k])).length,
    }
  })
  async function saveBudget(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const mib = Number(new FormData(e.currentTarget).get('budget'))
    if (!Number.isFinite(mib) || mib < 1) return
    setBusy(true)
    setMessage('')
    try {
      const { error } = await client.rpc('cms_save_items', {
        p_items: [
          {
            kind: 'settings',
            id: 'storage-budget',
            expected_updated_at: budgetVersion,
            data: { mib, visibility: 'private' },
          },
        ],
      })
      if (error) throw error
      const row = await client
        .from('cms_items')
        .select('updated_at,data')
        .eq('kind', 'settings')
        .eq('id', 'storage-budget')
        .single()
      if (row.error) throw row.error
      setBudgetVersion(row.data.updated_at)
      setThreshold(Number(row.data.data.mib))
      setMessage('已保存容量提醒线。')
    } catch (e) {
      setMessage(chineseError(e, '无法保存提醒线，请刷新后重试。'))
    } finally {
      setBusy(false)
    }
  }
  const percent = report ? (report.bytes / (threshold * 1024 * 1024)) * 100 : 0
  const capacity = (
    <section className="cms-panel cms-capacity">
      <header>
        <h2>
          <HardDrive size={17} /> 影像存储
        </h2>
        {!storage && (
          <a href="#storage">
            查看明细 <ArrowUpRight size={15} />
          </a>
        )}
      </header>
      {report ? (
        <>
          <strong>{byteSize(report.bytes)}</strong>
          <span> · {report.files.toLocaleString()} 个文件</span>
          <progress aria-label="存储容量提醒线使用比例" max={100} value={Math.min(100, percent)} />
          <p>
            本系统根据私有影像桶统计，占 {threshold.toLocaleString()} MiB 提醒线的 {percent.toFixed(1)}
            %。{report.unknownSize ? report.unknownSize + ' 个文件缺少大小信息。' : ''}
          </p>
          {percent >= 80 && (
            <p className="cms-error" role="status">
              {percent >= 100 ? '已超过' : '即将达到'}容量提醒线，请核对云端配额与档案备份。
            </p>
          )}
        </>
      ) : (
        <p>暂未取得用量，请检查数据库连接与 V3.3 增量迁移。</p>
      )}
      {storage && (
        <form className="cms-budget" onSubmit={saveBudget}>
          <label>
            容量提醒线（MiB）
            <input
              key={budgetVersion}
              type="number"
              name="budget"
              min="1"
              max="100000000"
              step="0.1"
              required
              defaultValue={threshold}
            />
          </label>
          <button disabled={busy}>保存提醒线</button>
          <small>此值由管理员设定。云端套餐、流量与计费用量请在服务商控制台查看。</small>
        </form>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  )
  if (storage)
    return (
      <>
        {capacity}
        <section className="cms-panel">
          <h2>派生文件</h2>
          {report ? (
            <dl className="cms-storage-list">
              {Object.entries(variants).map(([key, name]) => (
                <div key={key}>
                  <dt>{name}</dt>
                  <dd>{byteSize(report.variants[key] || 0)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p>当前无法读取存储数据。</p>
          )}
        </section>
        <section className="cms-panel">
          <header>
            <h2>未发现引用的素材</h2>
            <button onClick={() => refresh((n) => n + 1)}>
              <RefreshCw size={15} />
              重新检查
            </button>
          </header>
          <p>
            检查工作副本、回收站、当前发布版及发布历史。离线备份和正在进行的上传仍可能需要这些素材。此处仅供核对。
          </p>
          {report && (
            <>
              <p>
                共 {report.unreferenced} 个素材版本 · {byteSize(report.unreferencedBytes)}
              </p>
              {report.candidateKeys.length > 0 && (
                <details>
                  <summary>查看最早的 {report.candidateKeys.length} 个版本</summary>
                  <ul>
                    {report.candidateKeys.map((o) => (
                      <li key={o.key}>
                        <code>{o.key}</code> · {o.files} 个文件 · {byteSize(o.bytes ?? 0)}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </section>
      </>
    )
  return (
    <>
      <div className="cms-dash-actions" aria-label="常用操作">
        <a className="cms-primary" href="#upload">
          <CloudUpload size={17} />
          上传照片
        </a>
        <a href="#photos">
          打开照片库 <ArrowUpRight size={15} />
        </a>
        <a href="#drafts">
          查看待发布 <ArrowUpRight size={15} />
        </a>
        <a href="#home">
          编辑首页 <ArrowUpRight size={15} />
        </a>
      </div>
      <div className="cms-metrics cms-stats">
        {counts.map(([href, title, num]) => (
          <a href={'#' + href} key={title}>
            <span>{title}</span>
            <strong>{num?.toLocaleString() ?? '—'}</strong>
          </a>
        ))}
      </div>
      <div className="cms-dash-grid">
        <section className="cms-panel cms-recent">
          <header>
            <h2>最近整理的照片</h2>
            <a href="#photos">
              全部照片 <ArrowUpRight size={15} />
            </a>
          </header>
          {recent.length ? (
            <ul className="cms-log-list">
              {recent.map((photo) => (
                <li key={photo.id}>
                  <span>
                    {labelOf(photo)}
                    <small>{photo.data.takenAt || '拍摄日未填'}</small>
                  </span>
                  <small>{photo.status === 'published' ? '已发布' : '草稿'}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p>照片会在导入后出现在这里。</p>
          )}
        </section>

        <section className="cms-panel">
          <header>
            <h2>
              <SlidersHorizontal size={17} /> 首页图位
            </h2>
            <a href="#home">
              进入策展 <ArrowUpRight size={15} />
            </a>
          </header>
          <ul className="cms-dash-chapters">
            {chapterRows.map((c) => (
              <li key={c.id}>
                <span>{c.name}</span>
                <small>
                  {c.missing
                    ? c.missing + ' 处关联已失效'
                    : c.assigned
                      ? c.assigned + ' 个自选图位'
                      : '默认展览素材'}
                </small>
              </li>
            ))}
          </ul>
        </section>
        <section className="cms-panel">
          <header>
            <h2>最近发布记录</h2>
            <a href="#logs">
              查看全部 <ArrowUpRight size={15} />
            </a>
          </header>
          {logs.length ? (
            <ul className="cms-log-list">
              {logs.map((l) => (
                <li key={l.id}>
                  <span>
                    {verbs[l.action] ?? '档案操作'} · {l.status === 'success' ? '成功' : '未完成'}
                  </span>
                  <small>{time(l.created_at)}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p>{db === '连接失败' ? '记录暂不可用。' : '还没有发布记录。'}</p>
          )}
        </section>
        {capacity}
        <section className="cms-panel">
          <h2>
            <Database size={17} /> 服务状态
          </h2>
          <dl className="cms-storage-list">
            <div>
              <dt>档案数据库</dt>
              <dd>{db}</dd>
            </div>
            <div>
              <dt>公开目录</dt>
              <dd>{api}</dd>
            </div>
            <div>
              <dt>近 30 天导入失败尝试</dt>
              <dd>{report?.failed30d ?? '—'}</dd>
            </div>
          </dl>
          <small>从 V3.3 起统计。重试后的成功导入不会抹去原尝试记录。</small>
        </section>
      </div>
    </>
  )
}
