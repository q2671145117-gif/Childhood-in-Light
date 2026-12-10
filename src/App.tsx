import { useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { ArrowUpRight, Menu, X, ArrowUp } from 'lucide-react'
import { FolioMark } from './components/FolioMark'
import { HomePage } from './pages/Home'
import { TeacherPage, YoungPage } from './pages/Galleries'
import { AlbumsPage, AlbumPage, GrowthPage, ChildPage } from './pages/Archives'

const navigation = [['/', '首页'], ['/teacher', '周老师的镜头'], ['/young-photographers', '小小摄影师'], ['/albums', '时光相册'], ['/growth', '成长小册']]

function Brand() {
  return <Link className="brand" to="/" aria-label="童年有光 首页"><FolioMark/><span><strong>童年有光</strong><small>Childhood in Light</small></span></Link>
}

export default function App() {
  const { pathname, hash } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  useEffect(() => {
    setMenuOpen(false)
    document.title = (navigation.find(([path]) => path !== '/' && pathname.startsWith(path))?.[1] ?? '把今天，寄给长大的你。') + ' · 童年有光'
    if (hash) {
      requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView())
    } else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, hash])
  useEffect(() => {
    if (!menuOpen) return
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [menuOpen])
  return <>
    <a className="skip-link" href="#main-content">跳到主要内容</a>
    <header className="masthead"><div className="header-inner page-wrap">
      <Brand/>
      <nav aria-label="主导航" className={menuOpen ? 'main-nav open' : 'main-nav'} id="main-nav">
        {navigation.map(([url, name]) => <NavLink key={url} to={url} end={url === '/'} onClick={() => setMenuOpen(false)}>{name}</NavLink>)}
      </nav>
      <div className="header-actions"><Link className="letter-link" to="/#future" onClick={() => document.getElementById('future')?.scrollIntoView()}>写给未来<ArrowUpRight size={16} strokeWidth={1.5}/></Link>
      <button type="button" className="mobile-menu" aria-label={menuOpen ? '关闭导航' : '打开导航'} aria-expanded={menuOpen} aria-controls="main-nav" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X/> : <Menu/>}</button></div>
    </div></header>
    <main id="main-content" tabIndex={-1}>
      <Routes>
        <Route path="/" element={<HomePage/>}/>
        <Route path="/teacher" element={<TeacherPage/>}/><Route path="/young-photographers" element={<YoungPage/>}/>
        <Route path="/albums" element={<AlbumsPage/>}/><Route path="/albums/:id" element={<AlbumPage/>}/>
        <Route path="/growth" element={<GrowthPage/>}/><Route path="/growth/:id" element={<ChildPage/>}/>
        <Route path="*" element={<section className="page-wrap missing"><h1>没有找到这一页</h1><Link to="/">回到首页 →</Link></section>}/>
      </Routes>
    </main>
    <footer className="site-footer"><div className="page-wrap"><Brand/><span>第一辑 · 虚构人物与合成示例影像</span><button type="button" onClick={() => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })}>回到顶部 <ArrowUp size={14}/></button></div></footer>
  </>
}
