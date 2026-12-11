import { useEffect, useRef, useState, type FormEvent } from 'react'
import { client, chineseError, projectUrl, type CmsItem } from './client'
import { directoryPicker, exportBackup, restoreBackup } from './backup'

type Props = {
  section: 'settings' | 'backup' | 'logs'
  items: CmsItem[]
  email: string
  onDone: () => Promise<void>
}
type Release = {
  id: number
  action: string
  status: string
  created_at: string
  targets: unknown[]
  error: string | null
}
const actions: Record<string, string> = {
  publish: '发布',
  review: '策展审核',
  move: '移动照片',
  unpublish: '取消发布',
  trash: '移入回收站',
  restore: '从回收站恢复',
  rollback: '回退发布',
  backup_restore: '恢复备份',
  retry: '重试',
}
const dateTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
function message(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
    ? '操作已取消。'
    : chineseError(error)
}
function moveTarget(row: Release) {
  if (Array.isArray(row.targets)) return row.targets.find((target): target is { id?: string } =>
    typeof target === 'object' && target !== null && 'metadata_only' in target && target.metadata_only === true,
  )
}
export default function Maintenance({ section, items, email, onDone }: Props) {
  const [note, setNote] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [logs, setLogs] = useState<Release[]>([]),
    [page, setPage] = useState(0),
    [more, setMore] = useState(false),
    [revision, setRevision] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const defaults = items.find((i) => i.kind === 'settings' && i.id === 'upload')?.data
  useEffect(() => {
    if (section !== 'logs') return
    let active = true
    setError('')
    void Promise.resolve(
      client
        .from('cms_releases')
        .select('id,action,status,created_at,targets,error')
        .order('id', { ascending: false })
        .range(page * 25, page * 25 + 25),
    )
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setError(chineseError(error, '读取发布记录失败。'))
          return
        }
        setLogs((data || []).slice(0, 25) as Release[])
        setMore((data || []).length > 25)
      })
      .catch((e) => {
        if (active) setError(message(e))
      })
    return () => {
      active = false
    }
  }, [section, page, revision])
  async function run(fn: () => Promise<string>) {
    if (busy) return
    setBusy(true)
    setError('')
    setNote('')
    try {
      setNote(await fn())
    } catch (e) {
      setNote('')
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  async function release(action: 'rollback' | 'retry', id: number, metadata = false) {
    if (
      !window.confirm(
        action === 'rollback'
          ? metadata ? '确认回退这次公开归档？当前草稿会保留。' : '确认回退这次发布？系统将重新核验授权与当前版本。'
          : '确认重试这次失败的操作？',
      )
    )
      return
    await run(async () => {
      const { data, error } = await client.rpc('cms_' + action, { p_release_id: id })
      setRevision((n) => n + 1)
      if (error) throw error
      if (data?.ok !== true) throw new Error(data?.error || '操作失败，请查看发布记录。')
      await onDone()
      return '操作成功，已更新公开档案。'
    })
  }
  function saveSettings(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    void run(async () => {
      const { error } = await client.rpc('cms_save_items', {
        p_items: [
          {
            kind: 'settings',
            id: 'upload',
            data: {
              photographerLabel: String(f.get('photographerLabel') || '').trim(),
              activity: String(f.get('activity') || '').trim(),
            },
          },
        ],
      })
      if (error) throw error
      await onDone()
      return '已保存上传默认值。'
    })
  }
  const confirmRestore = () =>
    window.confirm(
      '恢复会撤下同标识档案的公开版本，并将备份恢复为私密草稿。请确认已保存当前备份。继续恢复？',
    )
  return (
    <>
      {note && (
        <p className="cms-notice" role="status">
          {note}
        </p>
      )}
      {error && (
        <p className="cms-error" role="alert">
          {error}
        </p>
      )}
      {section === 'logs' && (
        <section className="cms-panel">
          <header>
            <h2>操作记录</h2>
            <button onClick={() => setRevision((n) => n + 1)}>刷新记录</button>
          </header>
          {!logs.length && !error && <p>暂时没有发布操作。</p>}
          <ul className="cms-log-list">
            {logs.map((row) => {
              const target = moveTarget(row)
              const action = target
                ? row.action === 'rollback' ? '回退公开归档' : '移动照片'
                : actions[row.action] || '档案变更'
              const retryPhoto = typeof target?.id === 'string' && row.targets.length === 1
                ? '?photo=' + encodeURIComponent(target.id)
                : ''
              return (
                <li key={row.id}>
                  <div>
                    <strong>
                      {action} · 第 {row.id} 次
                    </strong>
                    <small>
                      {dateTime.format(new Date(row.created_at))} ·{' '}
                      {Array.isArray(row.targets) ? row.targets.length : 0} 条档案 ·{' '}
                      {row.status === 'failed' ? '失败' : '成功'}
                    </small>
                    {row.error && (
                      <p>{chineseError({ message: row.error }, '操作失败，请核对所选档案后重试。')}</p>
                    )}
                  </div>
                  {row.status === 'failed' && target ? (
                    <a className="cms-related" href={'#photos' + retryPhoto}>
                      {row.action === 'rollback' ? '查看当前照片' : '在照片列表重新移动'}
                    </a>
                  ) : row.status === 'failed' && row.action === 'review' ? (
                    <small>请在原编辑页面核对最新版本后重新发布。</small>
                  ) : row.status === 'failed' ? (
                    <button disabled={busy} onClick={() => void release('retry', row.id)}>
                      重试
                    </button>
                  ) : (
                    row.action === 'publish' && (
                      <button disabled={busy} onClick={() => void release('rollback', row.id, !!target)}>
                        {target ? '回退公开归档' : '回退'}
                      </button>
                    )
                  )}
                </li>
              )
            })}
          </ul>
          <div className="cms-actions">
            <button disabled={!page || busy} onClick={() => setPage((p) => p - 1)}>
              上一页
            </button>
            <span>第 {page + 1} 页</span>
            <button disabled={!more || busy} onClick={() => setPage((p) => p + 1)}>
              下一页
            </button>
          </div>
        </section>
      )}
      {section === 'backup' && (
        <>
          <section className="cms-panel">
            <h2>导出档案与影像</h2>
            <p>
              包含当前工作副本、回收站、授权字段和关联的全部网页图源。请将备份存入由管理员控制的加密磁盘。
            </p>
            <div className="cms-actions">
              {directoryPicker && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => void run(() => exportBackup(setNote, true))}
                >
                  备份到文件夹
                </button>
              )}
              <button disabled={busy} onClick={() => void run(() => exportBackup(setNote, false))}>
                下载备份包
              </button>
            </div>
            <p>
              <small>
                压缩包适用于 160 MiB 以内的小型档案。大型档案可使用桌面 Chromium 逐个文件写入磁盘。
              </small>
            </p>
          </section>
          <section className="cms-panel">
            <h2>恢复为私密草稿</h2>
            <p>恢复会核对素材并合并同标识记录。回收站状态会保留，恢复公开展示需要重新确认授权并发布。</p>
            <div className="cms-actions">
              {directoryPicker && (
                <button
                  disabled={busy}
                  onClick={() => {
                    const pick = directoryPicker
                    if (pick && confirmRestore())
                      void run(async () => {
                        const dir = await pick({ mode: 'read' })
                        const text = await restoreBackup(setNote, dir)
                        await onDone()
                        return text
                      })
                  }}
                >
                  从文件夹恢复
                </button>
              )}
              <button disabled={busy} onClick={() => input.current?.click()}>
                从备份包恢复
              </button>
              <input
                ref={input}
                type="file"
                accept=".zip,application/zip"
                hidden
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0]
                  e.currentTarget.value = ''
                  if (file && confirmRestore())
                    void run(async () => {
                      const text = await restoreBackup(setNote, file)
                      await onDone()
                      return text
                    })
                }}
              />
            </div>
          </section>
        </>
      )}
      {section === 'settings' && (
        <>
          <section className="cms-panel">
            <h2>管理账号与服务</h2>
            <dl className="cms-details">
              <dt>当前管理员</dt>
              <dd>{email}</dd>
              <dt>服务地址</dt>
              <dd>{projectUrl}</dd>
            </dl>
          </section>
          <section className="cms-panel">
            <h2>上传默认值</h2>
            <form key={JSON.stringify(defaults)} onSubmit={saveSettings}>
              <label>
                默认摄影者昵称
                <input
                  name="photographerLabel"
                  maxLength={80}
                  defaultValue={defaults?.photographerLabel || ''}
                />
              </label>
              <label>
                默认活动名称
                <input name="activity" maxLength={160} defaultValue={defaults?.activity || ''} />
              </label>
              <button className="primary" disabled={busy}>
                保存设置
              </button>
            </form>
          </section>
        </>
      )}
    </>
  )
}
