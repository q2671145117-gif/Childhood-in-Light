import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import type { FrameEdition, ReadingPosition, RoomInput, RoomWindow } from './bridge'

const positions = new Map<string, ReadingPosition>()
function remember(key: string, position: ReadingPosition) {
  positions.delete(key)
  positions.set(key, position)
  if (positions.size > 100) positions.delete(positions.keys().next().value!)
}

export function OriginalRoom(props: RoomInput) {
  const iframe = useRef<HTMLIFrameElement>(null)
  const edition = useRef<FrameEdition | undefined>(undefined)
  const location = useLocation()
  const action = useNavigationType()
  const entry = location.key + location.pathname + location.search
  const lastKey = useRef(entry)
  const callbacks = useRef(props)
  const [loaded, setLoaded] = useState(0)
  const [failure, setFailure] = useState(false)
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const initialPosition = useRef(action === 'POP' ? positions.get(entry) : undefined)
  const { kind, title, subtitle, background, ink, economy, cover, opening, works } = props
  useLayoutEffect(() => { callbacks.current = props })
  useLayoutEffect(() => {
    if (edition.current && lastKey.current !== entry) {
      const position = edition.current.position()
      remember(lastKey.current, position)
      remember(entry, position)
    }
    lastKey.current = entry
  }, [entry])
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduced(mq.matches)
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])
  useLayoutEffect(() => {
    if (!loaded) return
    const frame = iframe.current?.contentWindow as RoomWindow | null
    if (!frame?.mountOriginalGallery || !('CSSScopeRule' in frame)) { setFailure(true); return }
    const instance = frame.mountOriginalGallery({
      kind, title, subtitle, background, ink, economy, cover, opening, works,
      position: initialPosition.current,
      navigate: target => callbacks.current.navigate(target),
      open: (photo, trigger, selection) => callbacks.current.open(photo, trigger, selection),
    })
    edition.current = instance
    return () => {
      const position = instance.position()
      remember(lastKey.current, position)
      initialPosition.current = position
      edition.current = undefined
      instance.destroy()
    }
  }, [loaded, kind, title, subtitle, background, ink, economy, cover, opening, works, reduced])
  if (failure) return <p className="photo-empty">当前浏览器暂时无法显示艺术模式。<button type="button" onClick={() => props.navigate('grid')}>切换至网格浏览</button></p>
  return <iframe id="gallery-original-frame" ref={iframe} title={title} allow="fullscreen"
    src={import.meta.env.BASE_URL + 'gallery/index.html'} onLoad={() => setLoaded(n => n + 1)}/>
}
