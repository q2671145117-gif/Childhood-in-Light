import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, Route, useLocation, useSearchParams } from 'react-router-dom'
import { ArrowUp, ArrowUpRight, ChevronDown, Search, X } from 'lucide-react'
import { FolioMark } from './components/FolioMark'
import { MotionRoutes, revealAnchor } from './components/MotionRoutes'
import { HomePage } from './pages/Home'
import { TeacherPage, YoungPage } from './pages/Galleries'
import { AlbumsPage, AlbumPage, GrowthPage, ChildPage } from './pages/Archives'
import { getPhoto, homeExhibits, publicArchiveEndpoint } from './data'
import { PublicPhotoPage, SearchPage, UpdatesPage } from './pages/Find'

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

function isSection(pathname: string, path: string) {
  return pathname === path || pathname.startsWith(path + '/')
}

function QuickNavigation({ pathname }: { pathname: string }) {
  const [roomsOpen, setRoomsOpen] = useState(false)
  const disclosure = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const rooms = navigation.slice(1, 3)
  const current = (path: string) => isSection(pathname, path) ? 'page' as const : undefined
  useEffect(() => {
    if (!roomsOpen) return
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !disclosure.current?.contains(event.target)) setRoomsOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [roomsOpen])

  return <nav className="quick-navigation" aria-label="常用导航">
    <Link to="/" aria-current={pathname === '/' ? 'page' : undefined}>首页</Link>
    <div className="quick-rooms" ref={disclosure} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setRoomsOpen(false)
    }} onKeyDown={event => {
      if (event.key !== 'Escape' || !roomsOpen) return
      setRoomsOpen(false)
      trigger.current?.focus()
    }}>
      <button type="button" ref={trigger} aria-expanded={roomsOpen} aria-controls="quick-room-links"
        aria-current={rooms.some(room => current(room.url)) ? 'true' : undefined}
        onClick={() => setRoomsOpen(value => !value)}>摄影展厅<ChevronDown size={14} aria-hidden="true"/></button>
      <div className="quick-room-links" id="quick-room-links" hidden={!roomsOpen}>
        {rooms.map(room => <Link to={room.url} key={room.url} aria-current={current(room.url)}
          onClick={() => setRoomsOpen(false)}>{room.name}<ArrowUpRight size={14} aria-hidden="true"/></Link>)}
      </div>
    </div>
    <Link to="/albums" aria-current={current('/albums')}>时光相册</Link>
    <Link to="/growth" aria-current={current('/growth')}>成长小册</Link>
  </nav>
}

function Directory({ initial, onClose }: { initial: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [selected, setSelected] = useState(Math.max(initial, 0))
  const exit = useRef<Animation | null>(null)
  const available = homeExhibits(navigation.length)
  const previews = navigation.map((item, index) => getPhoto(item.photo) ?? available[index] ?? available[0])
  const photo = previews[selected]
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
        const ambient = previews[index]?.ambientSrc
        return ambient && <span key={item.url} data-current={selected === index}
          style={{ '--directory-light': 'url("' + ambient + '")' } as CSSProperties}/>
      })}
    </div>
    <div className="directory-top"><Brand/><button autoFocus type="button" aria-label="关闭导航" onClick={closeDirectory}>关闭<X size={22} aria-hidden="true"/></button></div>
    <div className="directory-spread">
      <div className="directory-navigation">
        <nav id="main-nav" aria-label="展览目录导航">
          {navigation.map((item, index) => <Link to={item.url} key={item.url}
            aria-current={index === initial ? 'page' : undefined}
            onFocus={() => setSelected(index)} onPointerEnter={() => setSelected(index)}
            onClick={() => {
              onClose()
              if (item.url === '/#future' && pathname === '/' && hash === '#future') requestAnimationFrame(() => revealAnchor('future'))
            }}>{item.name}<ArrowUpRight size={20} aria-hidden="true"/></Link>)}
        </nav>
        <nav className="directory-tools" aria-label="查找照片">
          <Link to="/updates" aria-current={isSection(pathname, '/updates') ? 'page' : undefined} onClick={onClose}>最近更新<ArrowUpRight size={15} aria-hidden="true"/></Link>
          <Link to="/search" aria-current={isSection(pathname, '/search') ? 'page' : undefined} onClick={onClose}><Search size={16} aria-hidden="true"/>全站搜索</Link>
        </nav>
      </div>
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
  const { pathname, hash, key, search } = useLocation()
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const index = pathname === '/' && hash === '#future' ? 5 :
    navigation.findIndex(item => item.url === '/' ? pathname === '/' : isSection(pathname, item.url))
  useEffect(() => { setOpen(false) }, [key])
  useEffect(() => {
    const sentinel = document.getElementById('top-edge')
    if (!sentinel || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting))
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [])
  const sectionPath = pathname.replace(/\/$/, '')
  const params = new URLSearchParams(search)
  const dark = !sectionPath || sectionPath === '/teacher' || (sectionPath === '/albums' && !params.has('date')) ||
    sectionPath.startsWith('/growth/') || (sectionPath === '/growth' && params.has('child')) ||
    ['/search', '/updates', '/photo'].includes(sectionPath)
  return <><header className="masthead" data-dark={dark} data-travelling={scrolled}>
    <Brand/>
    <QuickNavigation pathname={pathname}/>
    <div className="masthead-tools">
      <Link className="masthead-updates" to="/updates" aria-current={isSection(pathname, '/updates') ? 'page' : undefined}>最近更新</Link>
      <Link className="masthead-search" to="/search" aria-label="搜索" aria-current={isSection(pathname, '/search') ? 'page' : undefined}>
        <Search size={18} aria-hidden="true"/><span>搜索</span>
      </Link>
      <button className="directory-toggle" ref={trigger} type="button" aria-label="打开导航 · 展览目录" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span>展览目录</span><i aria-hidden="true"/>
      </button>
    </div>
  </header>
  {open && <Directory initial={index} onClose={() => { setOpen(false); trigger.current?.focus({ preventScroll: true }) }}/>}</>
}

function AlbumsRoute() {
  const [params] = useSearchParams()
  return params.has('date') ? <AlbumPage/> : <AlbumsPage/>
}

function GrowthRoute() {
  const [params] = useSearchParams()
  return params.has('child') ? <ChildPage/> : <GrowthPage/>
}

export default function App() {
  const { pathname } = useLocation()
  useEffect(() => {
    const item = [...navigation.slice(1, 5), { url: '/search', name: '搜索' }, { url: '/updates', name: '最近更新' }, { url: '/photo', name: '摄影作品' }]
      .find(({ url }) => isSection(pathname, url))
    document.title = item ? item.name + ' · 童年有光' : '童年有光 · Childhood in Light'
  }, [pathname])
  return <>
    <a className="skip-link" href="#main-content">跳到主要内容</a><div id="top-edge" aria-hidden="true"/>
    <SiteHeader/>
    <main id="main-content" className={pathname === '/' ? 'home-main' : undefined} tabIndex={-1}>
      <MotionRoutes>
        <Route path="/" element={<HomePage/>}/>
        <Route path="/teacher" element={<TeacherPage/>}/><Route path="/young-photographers" element={<YoungPage/>}/>
        <Route path="/albums" element={<AlbumsRoute/>}/><Route path="/albums/:id" element={<AlbumPage/>}/>
        <Route path="/growth" element={<GrowthRoute/>}/><Route path="/growth/:id" element={<ChildPage/>}/>
        <Route path="/search" element={<SearchPage/>}/><Route path="/updates" element={<UpdatesPage/>}/>
        <Route path="/photo" element={<PublicPhotoPage/>}/>
        <Route path="*" element={<section className="page-wrap missing"><h1>没有找到这一页</h1><Link to="/">回到首页 →</Link></section>}/>
      </MotionRoutes>
    </main>
    <footer className="site-footer"><Brand/><span>{publicArchiveEndpoint ? '公开摄影档案' : '虚构人物与合成示例影像'}</span>
      <button type="button" onClick={() => {
        window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
        document.querySelector<HTMLElement>('.masthead .brand')?.focus({ preventScroll: true })
      }}>回到顶部 <ArrowUp size={16}/></button></footer>
  </>
}
