import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  Aperture,
  Archive,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Camera,
  ChevronRight,
  CircleUserRound,
  CloudUpload,
  FilePen,
  FolderClock,
  Home,
  Image,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import { chineseError, client, configured, fetchItems, type CmsItem } from './client'

const Upload = lazy(() => import('./Upload'))
const Content = lazy(() => import('./Content'))
const HomeEditor = lazy(() => import('./HomeEditor'))
const Maintenance = lazy(() => import('./Maintenance'))
const sections = [
  ['dashboard', '工作台', LayoutDashboard],
  ['upload', '上传照片', CloudUpload],
  ['photos', '全部照片', Image],
  ['teacher', '周老师的镜头', Camera],
  ['young', '小小摄影师', Aperture],
  ['art', '绘画与手工', Palette],
  ['albums', '时光相册', CalendarDays],
  ['children', '成长小册', BookOpen],
  ['home', '首页管理', Home],
  ['future', '写给未来', Send],
  ['drafts', '草稿箱', FilePen],
  ['trash', '回收站', Trash2],
  ['logs', '发布记录', FolderClock],
  ['backup', '数据备份', Archive],
  ['settings', '网站设置', Settings],
] as const
export type Section = (typeof sections)[number][0]
function currentSection(): Section {
  return sections.find(([key]) => key === location.hash.slice(1))?.[0] ?? 'dashboard'
}
function Brand() {
  return (
    <div className="cms-brand">
      <Aperture size={27} />
      <span>
        童年有光<small>摄影档案管理</small>
      </span>
    </div>
  )
}
function Login({
  onLogin,
  error,
  busy,
}: {
  onLogin: (email: string, password: string) => void
  error: string
  busy: boolean
}) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    onLogin(String(data.get('email') ?? '').trim(), String(data.get('password') ?? ''))
  }
  return (
    <main className="cms-auth">
      <section>
        <Brand />
        <h1>{configured ? '管理员登录' : '后台服务待连接'}</h1>
        {configured ? (
          <form onSubmit={submit}>
            <label>
              管理员邮箱
              <input name="email" type="email" required autoComplete="username" />
            </label>
            <label>
              密码
              <input name="password" type="password" required autoComplete="current-password" />
            </label>
            {error && (
              <p className="cms-error" role="alert">
                {error}
              </p>
            )}
            <button className="primary" disabled={busy}>
              {busy ? '正在验证…' : '登录工作台'}
            </button>
          </form>
        ) : (
          <>
            <p>完成 Supabase 项目配置后，即可使用管理员账号登录。</p>
            <a href="https://github.com/q2671145117-gif/Childhood-in-Light/blob/main/docs/cms-setup.md">
              查看首次配置说明 <ArrowUpRight size={15} />
            </a>
          </>
        )}
        <a className="cms-quiet" href={import.meta.env.BASE_URL}>
          返回摄影展 <ArrowUpRight size={14} />
        </a>
      </section>
    </main>
  )
}

function Dashboard({ items }: { items: CmsItem[] }) {
  const active = items.filter((item) => !item.deleted_at)
  const counts = [
    ['photos', '全部照片', active.filter((i) => i.kind === 'photo').length],
    ['drafts', '等待发布', active.filter((i) => i.status === 'draft' && i.kind !== 'settings').length],
    ['albums', '拍摄日', active.filter((i) => i.kind === 'album').length],
    ['children', '成长小册', active.filter((i) => i.kind === 'child').length],
  ] as const
  const latest = active
    .filter((i) => i.kind === 'photo')
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 8)
  return (
    <>
      <div className="cms-welcome">
        <div>
          <span>摄影档案</span>
          <h2>从一张照片开始</h2>
          <p>上传一组影像，整理拍摄日，再选择要公开的作品。</p>
        </div>
        <a className="cms-primary" href="#upload">
          <CloudUpload size={18} />
          上传照片
        </a>
      </div>
      <div className="cms-metrics">
        {counts.map(([key, label, num]) => (
          <a key={key} href={'#' + key}>
            <span>{label}</span>
            <strong>{num}</strong>
          </a>
        ))}
      </div>
      <div className="cms-panel">
        <header>
          <h2>最近整理的照片</h2>
          <a href="#photos">
            全部照片 <ChevronRight size={15} />
          </a>
        </header>
        {latest.length ? (
          <ul className="cms-log-list">
            {latest.map((item) => (
              <li key={item.id}>
                <strong>{item.data.title || '未命名照片'}</strong>
                <small>
                  {item.data.takenAt} · {item.status === 'published' ? '已发布' : '草稿'}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <p>还没有照片。上传后的影像会先保存为私密草稿。</p>
        )}
      </div>
    </>
  )
}

function Workspace({ session }: { session: Session }) {
  const [section, setSection] = useState(currentSection)
  const [mobile, setMobile] = useState(false)
  const [items, setItems] = useState<CmsItem[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const serial = useRef(0)
  const refresh = useCallback(async () => {
    const id = ++serial.current
    setLoading(true)
    try {
      const rows = await fetchItems()
      if (serial.current === id) {
        setItems(rows)
        setError('')
      }
    } catch (e) {
      if (serial.current === id) setError(chineseError(e, '读取摄影档案失败，请重新连接。'))
    } finally {
      if (serial.current === id) setLoading(false)
    }
  }, [])
  useEffect(() => {
    void refresh()
    return () => {
      serial.current++
    }
  }, [refresh])
  useEffect(() => {
    const sync = () => {
      setSection(currentSection())
      setMobile(false)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  const title = sections.find(([key]) => key === section)![1]
  const defaults = items.find((i) => i.kind === 'settings' && i.id === 'upload')?.data
  // Keep an active upload queue mounted when moving between management screens.
  const [visitedUpload, setVisitedUpload] = useState(section === 'upload')
  useEffect(() => {
    if (section === 'upload') setVisitedUpload(true)
  }, [section])
  return (
    <div className="cms-shell">
      <aside className="cms-rail" data-open={mobile}>
        <Brand />
        <nav aria-label="后台功能">
          {sections.map(([key, label, Icon], index) => (
            <a
              className={[1, 6, 10, 12].includes(index) ? 'cms-divider' : undefined}
              href={'#' + key}
              key={key}
              aria-current={section === key ? 'page' : undefined}
            >
              <Icon size={17} />
              {label}
            </a>
          ))}
        </nav>
        <a className="cms-visit" href={import.meta.env.BASE_URL} target="_blank" rel="noreferrer">
          打开摄影展 <ArrowUpRight size={16} />
        </a>
      </aside>
      {mobile && <button className="cms-scrim" aria-label="关闭侧栏" onClick={() => setMobile(false)} />}
      <div className="cms-body">
        <header className="cms-bar">
          <button
            className="cms-menu"
            aria-label="打开功能菜单"
            aria-expanded={mobile}
            onClick={() => setMobile(!mobile)}
          >
            {mobile ? <X /> : <Menu />}
          </button>
          <span>
            摄影档案 <ChevronRight size={14} /> {title}
          </span>
          <div>
            <CircleUserRound size={17} />
            <span>管理员</span>
            <button
              aria-label="退出登录"
              onClick={async () => {
                const result = await client.auth.signOut({ scope: 'local' })
                if (result.error) setError(chineseError(result.error))
              }}
            >
              <LogOut size={16} />
              退出
            </button>
          </div>
        </header>
        <main className="cms-main">
          <header className="cms-page-heading">
            <h1>{title}</h1>
            <button aria-label="刷新档案" disabled={loading} onClick={() => void refresh()}>
              <RefreshCw size={16} />
            </button>
          </header>
          {error && (
            <p className="cms-error" role="alert">
              {error}
            </p>
          )}
          <Suspense fallback={<p role="status">正在打开…</p>}>
            {section === 'dashboard' &&
              (loading && !items.length ? (
                <p role="status">正在读取档案…</p>
              ) : (
                <Dashboard items={items} />
              ))}
            {(visitedUpload || section === 'upload') && (
              <div hidden={section !== 'upload'}>
                <Upload onDone={refresh} defaults={defaults} />
              </div>
            )}
            {(section === 'home' || section === 'future') && (
              <HomeEditor key={section} section={section} items={items} onDone={refresh} />
            )}
            {(section === 'logs' || section === 'backup' || section === 'settings') && (
              <Maintenance
                key={section}
                section={section}
                items={items}
                onDone={refresh}
                email={session.user.email ?? ''}
              />
            )}
            {(
              ['photos', 'teacher', 'young', 'art', 'albums', 'children', 'drafts', 'trash'] as const
            ).map(
              (key) =>
                key === section && <Content key={key} section={key} items={items} onDone={refresh} />,
            )}
          </Suspense>
        </main>
      </div>
    </div>
  )
}

export default function Admin() {
  const [session, setSession] = useState<Session | null>(null)
  const [access, setAccess] = useState<{ user: string; allowed: boolean } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!configured) return
    const { data } = client.auth.onAuthStateChange((_event, newSession) => setSession(newSession))
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    let current = true
    const user = session?.user.id
    if (user)
      void Promise.resolve(client.rpc('cms_is_admin'))
        .then(({ data, error }) => {
          if (current) {
            setAccess({ user, allowed: data === true && !error })
            if (error) setError(chineseError(error, '验证管理员权限失败，请检查后台配置。'))
          }
        })
        .catch(() => {
          if (current) {
            setAccess({ user, allowed: false })
            setError('无法连接权限服务。')
          }
        })
    return () => {
      current = false
    }
  }, [session?.user.id, session?.access_token])
  async function login(email: string, password: string) {
    setBusy(true)
    setError('')
    try {
      const { error } = await client.auth.signInWithPassword({ email, password })
      if (error) setError(chineseError(error, '登录失败，请核对邮箱和密码。'))
    } catch {
      setError('暂时无法连接登录服务。')
    } finally {
      setBusy(false)
    }
  }
  if (!configured || !session) return <Login onLogin={login} busy={busy} error={error} />
  if (access?.user !== session.user.id)
    return (
      <main className="cms-auth">
        <p role="status">正在验证管理权限…</p>
      </main>
    )
  if (!access.allowed)
    return (
      <main className="cms-auth">
        <section>
          <ShieldCheck />
          <h1>此账号没有管理权限</h1>
          {error && <p>{error}</p>}
          <button onClick={() => void client.auth.signOut({ scope: 'local' })}>返回登录</button>
        </section>
      </main>
    )
  return <Workspace key={session.user.id} session={session} />
}
