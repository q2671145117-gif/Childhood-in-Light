import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  Aperture,
  ArrowLeft,
  ArrowUpRight,
  LogOut,
  Menu,
  PanelLeftOpen,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { chineseError, client, configured, fetchItems, type CmsItem } from './client'
import {
  currentSection,
  groupForSection,
  savedSidebar,
  sidebarKey,
  type MenuGroup,
  type SidebarMode,
} from './navigation'
import AdminNavigation from './AdminNavigation'

const Dashboard = lazy(() => import('./Dashboard'))
const SiteEditor = lazy(() => import('./SiteEditor'))
const Upload = lazy(() => import('./Upload'))
const Content = lazy(() => import('./Content'))
const HomeEditor = lazy(() => import('./HomeEditor'))
const Maintenance = lazy(() => import('./Maintenance'))

function uploadSource(): 'teacher' | 'child' | undefined {
  const [route, query] = location.hash.split('?')
  if (route !== '#upload') return
  const source = new URLSearchParams(query).get('source')
  if (source === 'teacher' || source === 'child') return source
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

function Workspace({ session }: { session: Session }) {
  const [section, setSection] = useState(currentSection)
  const [suggestedSource, setSuggestedSource] = useState(uploadSource)
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 800px)').matches)
  const [mobile, setMobile] = useState(false)
  const [sidebar, setSidebar] = useState(() => savedSidebar(session.user.id))
  const [expanded, setExpanded] = useState<MenuGroup | null>(() => groupForSection(currentSection()).id)
  const showNavigation = narrow ? mobile : sidebar !== 'hidden'
  const editor =
    section === 'home' || section === 'future' || section === 'pages' || section === 'settings'
  const navTrigger = useRef<HTMLButtonElement>(null)
  const sidebarWasFocused = useRef(false)
  const focusSidebar = useRef(false)
  function changeSidebar(mode: SidebarMode) {
    sidebarWasFocused.current = mode === 'hidden'
    focusSidebar.current = sidebar === 'hidden' && mode !== 'hidden'
    setSidebar(mode)
    try {
      localStorage.setItem(sidebarKey(session.user.id), mode)
    } catch {
      /* Preference remains usable for this session. */
    }
  }
  function closeMobile() {
    if (mobile) sidebarWasFocused.current = true
    setMobile(false)
  }
  useEffect(() => {
    const query = window.matchMedia('(max-width: 800px)')
    function sync() {
      setNarrow(query.matches)
      setMobile(false)
    }
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])
  useEffect(() => {
    if (sidebarWasFocused.current) {
      sidebarWasFocused.current = false
      navTrigger.current?.focus()
    }
    if (focusSidebar.current) {
      focusSidebar.current = false
      document.querySelector<HTMLButtonElement>('#cms-sidebar button')?.focus()
    }
    if (!narrow || !mobile) return
    document.querySelector<HTMLButtonElement>('#cms-sidebar button[aria-label="关闭导航"]')?.focus()
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      sidebarWasFocused.current = true
      setMobile(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [mobile, narrow, sidebar])

  const [items, setItems] = useState<CmsItem[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [initialized, setInitialized] = useState(false)
  const serial = useRef(0)
  const refresh = useCallback(async () => {
    const id = ++serial.current
    setLoading(true)
    try {
      const rows = await fetchItems()
      if (serial.current === id) {
        setInitialized(true)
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
      setSuggestedSource(uploadSource())
      setMobile(false)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => setExpanded(groupForSection(section).id), [section])
  const title = groupForSection(section).links.find(([key]) => key === section)![1]
  const defaults = items.find((i) => i.kind === 'settings' && i.id === 'upload')?.data
  // Keep an active upload queue mounted when moving between management screens.
  const [visitedUpload, setVisitedUpload] = useState(section === 'upload')
  useEffect(() => {
    if (section === 'upload') setVisitedUpload(true)
  }, [section])
  return (
    <div className={editor ? 'cms-shell cms-shell-editor' : 'cms-shell'} data-sidebar={sidebar}>
      {!editor && showNavigation && (
        <AdminNavigation
          {...{ section, expanded, setExpanded, narrow, closeMobile }}
          mode={sidebar}
          setMode={changeSidebar}
        />
      )}
      {!editor && narrow && mobile && (
        <button
          type="button"
          className="cms-scrim"
          aria-label="关闭导航遮罩"
          tabIndex={-1}
          onClick={closeMobile}
        />
      )}
      <div className="cms-body" inert={!editor && narrow && mobile}>
        {!editor && (
          <header className="cms-bar">
            <div className="cms-bar-page">
              {(narrow || sidebar === 'hidden') && (
                <button
                  type="button"
                  ref={navTrigger}
                  className="cms-show-nav"
                  aria-label="显示导航"
                  title="显示导航"
                  aria-expanded={showNavigation}
                  aria-controls="cms-sidebar"
                  onClick={() => (narrow ? setMobile(true) : changeSidebar('full'))}
                >
                  {narrow ? (
                    <Menu size={20} aria-hidden="true" />
                  ) : (
                    <PanelLeftOpen size={19} aria-hidden="true" />
                  )}
                </button>
              )}
              <h1>{title}</h1>
            </div>
            <div className="cms-bar-actions">
              <button
                type="button"
                aria-label="刷新档案"
                title="刷新档案"
                disabled={loading}
                onClick={() => void refresh()}
              >
                <RefreshCw size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="退出登录"
                title="退出登录"
                onClick={async () => {
                  const result = await client.auth.signOut({ scope: 'local' })
                  if (result.error) setError(chineseError(result.error))
                }}
              >
                <LogOut size={16} aria-hidden="true" />
                <span>退出</span>
              </button>
            </div>
          </header>
        )}
        <main className={editor ? 'cms-main cms-main-studio' : 'cms-main'}>
          {error && (
            <div className="cms-error" role="alert">
              {error}
              {editor && (
                <button type="button" onClick={() => void refresh()}>
                  重试
                </button>
              )}
            </div>
          )}
          {editor && !initialized && !loading && (
            <a className="cms-editor-return" href="#dashboard">
              <ArrowLeft size={16} />
              返回工作台
            </a>
          )}
          <Suspense
            fallback={
              <div className="cms-loading">
                <p role="status">正在打开…</p>
                {editor && <a href="#dashboard">返回工作台</a>}
              </div>
            }
          >
            {editor && !initialized && loading && (
              <p className="cms-loading" role="status">
                正在打开编辑器…
              </p>
            )}
            {(section === 'dashboard' || section === 'storage') &&
              (loading && !items.length ? (
                <p role="status">正在读取档案…</p>
              ) : (
                <Dashboard items={items} storage={section === 'storage'} />
              ))}
            {(visitedUpload || section === 'upload') && (
              <div hidden={section !== 'upload'}>
                <Upload onDone={refresh} defaults={defaults} items={items} suggestedSource={suggestedSource} />
              </div>
            )}
            {initialized && (section === 'home' || section === 'future') && (
              <HomeEditor key={section} section={section} items={items} onDone={refresh} />
            )}
            {initialized && (section === 'settings' || section === 'pages') && (
              <SiteEditor section={section} items={items} onDone={refresh} />
            )}
            {(section === 'logs' || section === 'backup' || section === 'account') && (
              <Maintenance
                key={section}
                section={section === 'account' ? 'settings' : section}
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
