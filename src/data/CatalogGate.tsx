import { localDevelopmentUrl } from './localUrls.ts'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { publicArchiveEndpoint, setPublicArchive } from './index.ts'
import { publicArchive } from './publication.ts'

const empty = { photos: [], albums: [], children: [] }

function stageOpening() {
  const home = import.meta.env.BASE_URL.replace(/\/$/, '')
  if (location.pathname.replace(/\/$/, '') !== home || location.hash || scrollY > 10) return
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  if (matchMedia('(prefers-reduced-motion: reduce), (update: slow), print').matches ||
      device.connection?.saveData || (device.deviceMemory ?? 8) <= 2 || (device.hardwareConcurrency || 4) <= 2) return
  try { if (sessionStorage.getItem('childhood-film-intro-v3')) return } catch { /* Storage is optional. */ }
  document.documentElement.dataset.filmOpening = 'waiting'
}

export function CatalogGate({ render }: { render: () => ReactNode }) {
  const [state, setState] = useState({ ready: !publicArchiveEndpoint, error: false, revision: 0 })
  const latest = useRef<string | undefined>(undefined)
  const pending = useRef<AbortController | null>(null)
  const refresh = useCallback(async () => {
    if (!publicArchiveEndpoint || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    try {
      const url = new URL(publicArchiveEndpoint, location.href)
      if (url.origin !== location.origin && url.protocol !== 'https:' && !localDevelopmentUrl(url)) throw new Error('需要 HTTPS 的公开档案地址')
      if (url.username || url.password) throw new Error('公开档案地址不能包含凭据')
      const response = await fetch(url, {
        credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
      })
      if (controller.signal.aborted) return
      if ([401, 403, 404, 410].includes(response.status)) {
        latest.current = undefined
        setPublicArchive(empty)
        setState(previous => ({ ready: false, error: true, revision: previous.revision + 1 }))
        return
      }
      if (!response.ok) throw new Error('公开档案暂不可用')
      const body = await response.text()
      if (controller.signal.aborted || body === latest.current) return
      const data = publicArchive(JSON.parse(body))
      if (!latest.current && data.photos.length) stageOpening()
      latest.current = body
      setPublicArchive(data)
      setState(previous => ({ ready: true, error: false, revision: previous.revision + 1 }))
    } catch {
      if (!controller.signal.aborted && !latest.current) setState(previous => ({ ...previous, error: true }))
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }, [])

  useEffect(() => {
    if (!publicArchiveEndpoint) return
    void refresh()
    const checkVisible = () => { if (!document.hidden) void refresh() }
    window.addEventListener('focus', checkVisible)
    document.addEventListener('visibilitychange', checkVisible)
    const timer = window.setInterval(checkVisible, 120_000)
    return () => {
      pending.current?.abort()
      pending.current = null
      window.removeEventListener('focus', checkVisible)
      document.removeEventListener('visibilitychange', checkVisible)
      window.clearInterval(timer)
    }
  }, [refresh])

  if (state.ready) return render()
  return <main className="page-wrap missing" aria-busy={!state.error}>
    <h1>{state.error ? '公开档案暂不可用' : '正在打开公开档案'}</h1>
    {state.error && <button type="button" onClick={() => { setState(previous => ({ ...previous, error: false })); void refresh() }}>再试一次</button>}
  </main>
}
