import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, Route, useLocation } from 'react-router-dom'
import { ArrowUp, ArrowUpRight, X } from 'lucide-react'
import { FolioMark } from './components/FolioMark'
import { MotionRoutes, revealAnchor } from './components/MotionRoutes'
import { HomePage } from './pages/Home'
import { TeacherPage, YoungPage } from './pages/Galleries'
import { AlbumsPage, AlbumPage, GrowthPage, ChildPage } from './pages/Archives'
import { getPhoto } from './data'

const navigation = [
  { url: '/', name: '首页', photo: 'pinwheel' },
  { url: '/teacher', name: '周老师的镜头', photo: 'window' },
  { url: '/young-photographers', name: '小小摄影师', photo: 'cosmos' },
  { url: '/albums', name: '时光相册', photo: 'boat' },
  { url: '/growth', name: '成长小册', photo: 'friends' },
  { url: '/#future', name: '写给未来', photo: 'clouds' },
]

function Brand() {
  return <Link className="brand" to="/" aria-label="童年有光 首页"><FolioMark/><span>童年有光</span></Link>
}

function Directory({ initial, onClose }: { initial: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [selected, setSelected] = useState(initial)
  const exit = useRef<Animation | null>(null)
  const photo = getPhoto(navigation[selected].photo)
  function closeDirectory() {
    const room = dialog.current
    if (exit.current || !room) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onClose()
      return
    }
    const animation = room.animate([{ opacity:1 }, { opacity:0 }], {
      duration:220, easing:'cubic-bezier(.4,0,.2,1)', fill:'forwards',
    })
    exit.current = animation
    animation.finished.then(onClose).catch(() => {})
  }
  const { pathname, hash } = useLocation()
  useLayoutEffect(() => {
    const el = dialog.current
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    el?.showModal()
    return () => {
      exit.current?.cancel()
      el?.close()
      document.body.style.overflow = overflow
    }
  }, [])
  return <dialog className="site-directory" ref={dialog} aria-label="展览目录" onCancel={event => { event.preventDefault(); closeDirectory() }}>
    <div className="directory-air" aria-hidden="true">
      {navigation.map((item, index) => {
        const ambient = getPhoto(item.photo)?.ambientSrc
        return ambient && <span key={item.url} data-current={selected === index}
          style={{ '--directory-light': 'url("' + ambient + '")' } as CSSProperties}/>
      })}
    </div>
    <div className="directory-top"><Brand/><button autoFocus type="button" aria-label="关闭导航" onClick={closeDirectory}>关闭<X size={22}/></button></div>
    <div className="directory-spread">
      <nav id="main-nav" aria-label="主导航">
        {navigation.map((item, index) => <Link to={item.url} key={item.url}
          aria-current={index === initial ? 'page' : undefined}
          onFocus={() => setSelected(index)} onPointerEnter={() => setSelected(index)}
          onClick={() => {
            onClose()
            if (item.url === '/#future' && pathname === '/' && hash === '#future') requestAnimationFrame(() => revealAnchor('future'))
          }}>{item.name}<ArrowUpRight size={20} aria-hidden="true"/></Link>)}
      </nav>
      {photo && <figure key={photo.id} className="directory-print" aria-hidden="true">
        <div className="directory-image">
          <img src={photo.src} srcSet={photo.srcSet} sizes="38vw" width={photo.width} height={photo.height} alt=""/>
          {photo.focusSrc && <i style={{ '--directory-focus': 'url("' + photo.focusSrc + '")' } as CSSProperties}/>}
        </div>
        <figcaption>{photo.title}<time>{photo.takenAt.replaceAll('-', '.')}</time></figcaption>
      </figure>}
    </div>
  </dialog>
}

function SiteHeader() {
  const { pathname, hash, key } = useLocation()
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const index = pathname === '/' && hash === '#future' ? 5 :
    Math.max(0, navigation.findIndex(item => item.url === '/' ? pathname === '/' : pathname.startsWith(item.url)))
  useEffect(() => { setOpen(false) }, [key])
  useEffect(() => {
    const sentinel = document.getElementById('top-edge')
    if (!sentinel || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting))
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [])
  const sectionPath = pathname.replace(/\/$/, '')
  const dark = !sectionPath || sectionPath === '/teacher' || sectionPath === '/albums' || sectionPath.startsWith('/growth/')
  return <><header className="masthead" data-dark={dark} data-travelling={scrolled}>
    <Brand/>
    <button className="directory-toggle" ref={trigger} type="button" aria-label="打开导航" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <span>展览目录</span><i aria-hidden="true"/>
    </button>
  </header>
  {open && <Directory initial={index} onClose={() => { setOpen(false); trigger.current?.focus({ preventScroll: true }) }}/>}</>
}

export default function App() {
  const { pathname } = useLocation()
  useEffect(() => {
    const item = navigation.slice(1, 5).find(({ url }) => pathname.startsWith(url))
    document.title = item ? item.name + ' · 童年有光' : '童年有光 · Childhood in Light'
  }, [pathname])
  return <>
    <a className="skip-link" href="#main-content">跳到主要内容</a><div id="top-edge" aria-hidden="true"/>
    <SiteHeader/>
    <main id="main-content" className={pathname === '/' ? 'home-main' : undefined} tabIndex={-1}>
      <MotionRoutes>
        <Route path="/" element={<HomePage/>}/>
        <Route path="/teacher" element={<TeacherPage/>}/><Route path="/young-photographers" element={<YoungPage/>}/>
        <Route path="/albums" element={<AlbumsPage/>}/><Route path="/albums/:id" element={<AlbumPage/>}/>
        <Route path="/growth" element={<GrowthPage/>}/><Route path="/growth/:id" element={<ChildPage/>}/>
        <Route path="*" element={<section className="page-wrap missing"><h1>没有找到这一页</h1><Link to="/">回到首页 →</Link></section>}/>
      </MotionRoutes>
    </main>
    <footer className="site-footer"><Brand/><span>虚构人物与合成示例影像</span>
      <button type="button" onClick={() => {
        window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
        document.querySelector<HTMLElement>('.masthead .brand')?.focus({ preventScroll: true })
      }}>回到顶部 <ArrowUp size={16}/></button></footer>
  </>
}
