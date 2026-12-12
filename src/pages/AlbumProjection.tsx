import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react'
import { allowsMotion, decodePrint } from '../components/photoMotion'
import type { Album } from '../data'
import { ArchiveAnchor, dayLabel, type ArchiveLinkState, type DateRow } from './ArchiveBrowse'
import './projection.css'

const ordinal = (number: number) => String(number).padStart(2, '0')

function sameFrame(a: DateRow, b: DateRow) {
  return a.album.id === b.album.id && a.cover?.id === b.cover?.id &&
    a.cover?.src === b.cover?.src && a.cover?.srcSet === b.cover?.srcSet
}

/** The caption, target URL and frame always advance together, including on slow networks. */
function useProjection(target: DateRow, rows: DateRow[]) {
  const [frames, setFrames] = useState<{ current: DateRow; previous?: DateRow }>({ current: target })
  const current = rows.find(row => sameFrame(row, frames.current)) ?? target
  const previous = rows.find(row => frames.previous && sameFrame(row, frames.previous))
  useEffect(() => {
    if (sameFrame(target, frames.current)) return
    if (target === current || !target.cover || !allowsMotion()) {
      setFrames({ current: target })
      return
    }
    let cancelled = false
    void decodePrint(target.cover.src, target.cover.srcSet, '100vw').then(decoded => {
      if (!cancelled) setFrames({ current: target, previous: decoded ? current : undefined })
    })
    return () => { cancelled = true }
  }, [target, current, frames.current])
  useEffect(() => {
    if (!frames.previous) return
    const timer = window.setTimeout(() => setFrames({ current: frames.current }), 830)
    return () => window.clearTimeout(timer)
  }, [frames])
  return { current, previous }
}

function Negative({ row, outgoing }: { row: DateRow; outgoing?: boolean }) {
  const print = row.cover
  const [failed, setFailed] = useState(false)
  if (!print || failed) return <span className="projection-unavailable">封面暂不可用</span>
  return <img className="projection-frame" data-outgoing={outgoing || undefined}
    data-photo-transition={outgoing ? undefined : print.id} data-narrow={print.width / print.height < 1.18 || undefined}
    width={print.width} height={print.height} src={print.src} srcSet={print.srcSet} sizes="100vw"
    style={print.openingCrop && { objectPosition: print.openingCrop.x + '% ' + print.openingCrop.y + '%' }}
    fetchPriority="high" alt={outgoing ? '' : print.alt} onError={() => setFailed(true)}/>
}

export function AlbumProjection({ rows, index, choose, path, state, title }: {
  rows: DateRow[]
  index: number
  choose: (id: string) => void
  path: (album: Album) => string
  state: ArchiveLinkState
  title: string
}) {
  const { current, previous } = useProjection(rows[index], rows)
  const selected = rows.indexOf(current)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const moved = useRef(false)
  const total = rows.length
  const link = path(current.album)
  const date = current.album.date
  const start = Math.max(0, Math.min(selected - 2, total - 5))
  const turn = (step: number) => choose(rows[(index + step + total) % total].album.id)
  return <section className="projection" data-memory-opening aria-label="日期相册预览"
    data-turning={!!previous || undefined} onKeyDown={event => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        turn(event.key === 'ArrowLeft' ? -1 : 1)
      }
    }}>
    <h1>{title}</h1>
    <Link to={link} state={state} aria-label={'打开' + dayLabel(date) + '相册'} className="projection-window"
      onTouchStart={e => {
        moved.current = false
        touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
      }}
      onTouchCancel={() => { touch.current = null }}
      onTouchEnd={e => {
        const first = touch.current
        touch.current = null
        if (!first || total < 2) return
        const dx = e.changedTouches[0].clientX - first.x
        const dy = e.changedTouches[0].clientY - first.y
        if (Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.6)) {
          moved.current = true
          turn(dx < 0 ? 1 : -1)
        }
      }}
      onPointerDown={() => { moved.current = false }}
      onClick={e => { if (moved.current && e.detail) e.preventDefault() }}>
      <span className="projection-track">
        {previous && <Negative key={'out-' + previous.cover?.src} row={previous} outgoing/>}
        <Negative key={current.cover?.src} row={current}/>
      </span>
    </Link>
    <div className="projection-label" aria-live="polite" aria-atomic="true">
      <div key={current.album.id}>
        <time dateTime={date}>{date.replaceAll('-', '.')}</time><small>{current.count} 张照片</small>
        <Link to={link} state={state}>{current.album.title}<ArrowUpRight strokeWidth={1.1} aria-hidden/></Link>
      </div>
    </div>
    <div className="projection-controls">
      <ArchiveAnchor target="memory-calendar">按拍摄日浏览 <ArrowDown size={16} strokeWidth={1.4} aria-hidden/></ArchiveAnchor>
      {total > 1 && <>
        <div className="projection-roll" role="group" aria-label="封面快选">
          {rows.slice(start, start + 5).map(({ album, cover }) =>
            <button type="button" key={album.id} aria-pressed={album.id === current.album.id}
              onClick={() => choose(album.id)} aria-label={'预览' + dayLabel(album.date)}>
              {cover && <img src={cover.thumbSrc || cover.src} width={cover.width} height={cover.height} alt=""/>}
            </button>)}
        </div>
        <div className="projection-step" style={{ '--fraction': (selected + 1) / total } as CSSProperties}>
          <button type="button" aria-label="上一个拍摄日" onClick={() => turn(-1)}><ArrowLeft strokeWidth={1.3}/></button>
          <span>{ordinal(selected + 1)}<i/>{ordinal(total)}</span>
          <button type="button" aria-label="下一个拍摄日" onClick={() => turn(1)}><ArrowRight strokeWidth={1.3}/></button>
        </div>
      </>}
    </div>
  </section>
}
