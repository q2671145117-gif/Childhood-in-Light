import { useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { Link, NavLink, Route, useLocation } from 'react-router-dom'
import { Menu, X, ArrowUp } from 'lucide-react'
import { FolioMark } from './components/FolioMark'
import { MotionRoutes, revealAnchor } from './components/MotionRoutes'
import { HomePage } from './pages/Home'
import { TeacherPage, YoungPage } from './pages/Galleries'
import { AlbumsPage, AlbumPage, GrowthPage, ChildPage } from './pages/Archives'

const navigation = [['/', '首页'], ['/teacher', '周老师的镜头'], ['/young-photographers', '小小摄影师'], ['/albums', '时光相册'], ['/growth', '成长小册']]

function Brand() {
  return <Link className="brand" to="/" aria-label="童年有光 首页"><FolioMark/><span>童年有光</span></Link>
}

function SiteHeader() {
  const { pathname, hash, key } = useLocation()
  const header = useRef<HTMLElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [pastOpening, setPastOpening] = useState(false)

  useEffect(() => {
    if (pathname !== '/') return
    let frame = 0
    const updateTone = () => {
      frame = 0
      const opening = document.querySelector('[data-opening-canvas]')
      const edge = header.current?.getBoundingClientRect().bottom ?? 0
      setPastOpening(Boolean(opening && opening.getBoundingClientRect().bottom <= edge + 2))
    }
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(updateTone)
    }
    updateTone()
    schedule()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [pathname, hash])

  useEffect(() => {
    setMenuOpen(false)
  }, [key])

  useEffect(() => {
    if (!menuOpen) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setMenuOpen(false)
      menuButton.current?.focus()
    }
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !header.current?.contains(event.target)) setMenuOpen(false)
    }
    window.addEventListener('keydown', escape)
    window.addEventListener('pointerdown', dismiss)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('pointerdown', dismiss)
    }
  }, [menuOpen])

  function closeAfterNavigation(event: MouseEvent<HTMLAnchorElement>) {
    if (!menuOpen || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    setMenuOpen(false)
    document.getElementById('main-content')?.focus({ preventScroll: true })
  }

  function openLetter(event: MouseEvent<HTMLAnchorElement>) {
    closeAfterNavigation(event)
    if (pathname !== '/' || hash !== '#future' || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    revealAnchor('future')
  }

  return <header ref={header} className="masthead" data-opening={pathname === '/' && !pastOpening}>
    <div className="header-inner">
      <Brand/>
      <button ref={menuButton} type="button" className="mobile-menu" aria-label={menuOpen ? '关闭导航' : '打开导航'}
        aria-expanded={menuOpen} aria-controls="main-nav" onClick={() => setMenuOpen(open => !open)}>
        {menuOpen ? <X size={19} strokeWidth={1.6} aria-hidden="true"/> : <Menu size={19} strokeWidth={1.6} aria-hidden="true"/>}
      </button>
      <nav aria-label="主导航" className={menuOpen ? 'main-nav open' : 'main-nav'} id="main-nav">
        {navigation.map(([url, name]) => <NavLink key={url} to={url} end={url === '/'} onClick={closeAfterNavigation}>{name}</NavLink>)}
      </nav>
      <Link className="letter-link" to="/#future" onClick={openLetter}>写给未来</Link>
    </div>
  </header>
}

export default function App() {
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = (navigation.find(([path]) => path !== '/' && (pathname === path || pathname.startsWith(path + '/')))?.[1] ?? '把今天，寄给长大的你。') + ' · 童年有光'
  }, [pathname])

  return <>
    <a className="skip-link" href="#main-content">跳到主要内容</a>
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
    <footer className="site-footer"><div className="page-wrap">
      <Brand/>
      <span>虚构人物与合成示例影像</span>
      <button type="button" onClick={() => {
        const instant = matchMedia('(prefers-reduced-motion: reduce), (update: slow)').matches
        window.scrollTo({ top: 0, behavior: instant ? 'instant' : 'smooth' })
        document.querySelector<HTMLElement>('.masthead .brand')?.focus({ preventScroll: true })
      }}>回到顶部 <ArrowUp size={14} strokeWidth={1.6} aria-hidden="true"/></button>
    </div></footer>
  </>
}
