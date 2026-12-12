import { useId, useState, type ReactNode, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { revealAnchor } from '../components/MotionRoutes'
import type { Album, Photo } from '../data'

export type DateRow = { album: Album; cover?: Photo; count: number }

export function useArchiveQuery() {
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  return {
    params,
    change(values: Record<string, string>, replace = false) {
      const current = new URLSearchParams(window.location.search)
      const next = new URLSearchParams(current)
      for (const [key, value] of Object.entries(values)) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
      if (next.toString() !== current.toString()) setParams(next, { replace, preventScrollReset: true, state })
    },
  }
}

// Native fragment navigation drops the router entry index, including the referring collection.
export function useArchiveJump() {
  const { pathname, search, hash, state } = useLocation()
  const navigate = useNavigate()
  return (target: string) => {
    if (hash === '#' + target) {
      revealAnchor(target)
      return
    }
    navigate({ pathname, search, hash: '#' + target }, { state })
  }
}

export function ArchiveAnchor({ target, children }: { target: string; children: ReactNode }) {
  const jump = useArchiveJump()
  return <a href={'#' + target} onClick={event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button) return
    event.preventDefault()
    jump(target)
  }}>{children}</a>
}

export type ArchiveLinkState = { archiveFrom: string; archiveIndex?: number }

export function useArchiveLinkState(): ArchiveLinkState {
  const { pathname, search, hash } = useLocation()
  return { archiveFrom: pathname + search + hash, archiveIndex: window.history.state?.idx }
}

export function archivePageCount(total: number, size: number) {
  return Math.max(1, Math.ceil(total / size))
}

export function archivePageNumber(value: string | null, total: number, size: number) {
  const page = Number(value)
  return Number.isSafeInteger(page) ? Math.min(archivePageCount(total, size), Math.max(1, page)) : 1
}

export function ModeSwitch({ label, mode, choices, choose }: {
  label: string
  mode: string
  choices: { value: string; title: string }[]
  choose: (mode: string) => void
}) {
  return <div className="archive-modes" role="group" aria-label={label}>
    {choices.map(({ value, title }) => <button key={value} type="button"
      aria-pressed={mode === value} onClick={() => choose(value)}>{title}</button>)}
  </div>
}

export function ArchivePages({ page, total, size, choose }: {
  page: number
  total: number
  size: number
  choose: (page: number) => void
}) {
  const count = archivePageCount(total, size)
  if (count === 1) return null
  return <nav className="archive-pages" aria-label="分页">
    <button type="button" disabled={page <= 1} onClick={() => choose(page - 1)}><ArrowLeft size={16} aria-hidden="true"/>上一页</button>
    <span aria-live="polite">第 {page} / {count} 页</span>
    <button type="button" disabled={page >= count} onClick={() => choose(page + 1)}>下一页<ArrowRight size={16} aria-hidden="true"/></button>
  </nav>
}

const monthFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', timeZone: 'UTC' })
export const monthsOfYear = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'))

export function monthLabel(month: string) {
  return monthFormat.format(new Date(month + '-01T12:00:00Z'))
}

export function offsetMonth(month: string, delta: number) {
  const [year, number] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, number - 1 + delta, 1))
  return date.toISOString().slice(0, 7)
}

export function dayLabel(date: string) {
  const [year, month, day] = date.split('-')
  return `${year}年${Number(month)}月${Number(day)}日`
}

export function AlbumCalendar({ month, dates, allDates, path, selectMonth, linkState, monthYears }: {
  month: string
  dates: DateRow[]
  allDates: DateRow[]
  path: (album: Album) => string
  selectMonth: (month: string) => void
  linkState: ArchiveLinkState
  monthYears: string[]
}) {
  const captionId = useId()
  const [year, number] = month.split('-').map(Number)
  const firstDay = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7
  const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const dateByDay = new Map(dates.map(row => [Number(row.album.date.slice(-2)), row]))
  const weeks = Array.from({ length: Math.ceil((firstDay + lastDay) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => {
      const offset = week * 7 + day - firstDay + 1
      return offset > 0 && offset <= lastDay ? offset : null
    }))
  const [pick, setPick] = useState('')
  const [searched, setSearched] = useState(false)
  const result = searched ? allDates.find(row => row.album.date === pick) : undefined
  function findDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSearched(true)
    if (/^\d{4}-\d{2}-\d{2}$/.test(pick) && monthYears.includes(pick.slice(0, 4))) selectMonth(pick.slice(0, 7))
  }
  return <>
    <div className="archive-calendar-head">
      <h2 id={captionId}>{monthLabel(month)}</h2>
      <div>
        <button type="button" aria-label="上个月" disabled={!monthYears.includes(offsetMonth(month, -1).slice(0, 4))}
          onClick={() => selectMonth(offsetMonth(month, -1))}><ChevronLeft size={18} aria-hidden="true"/></button>
        <button type="button" aria-label="下个月" disabled={!monthYears.includes(offsetMonth(month, 1).slice(0, 4))}
          onClick={() => selectMonth(offsetMonth(month, 1))}><ChevronRight size={18} aria-hidden="true"/></button>
      </div>
    </div>
    <table className="archive-calendar-grid" aria-labelledby={captionId}>
      <thead><tr>{['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map(day => <th scope="col" key={day}>{day}</th>)}</tr></thead>
      <tbody>{weeks.map((week, index) => <tr key={index}>
        {week.map((day, column) => {
          const row = day === null ? undefined : dateByDay.get(day)
          return <td key={column}>{row
            ? <Link className="archive-calendar-date" to={path(row.album)} state={linkState}
              aria-label={`${dayLabel(row.album.date)}，${row.album.title}，${row.count} 张照片`} title={row.album.title}>
              {row.cover && <img src={row.cover.thumbSrc || row.cover.src} alt="" width={row.cover.width}
                height={row.cover.height} loading="lazy"/>}
              <time dateTime={row.album.date}>{day}</time>
              <span>{row.count} 张</span>
            </Link>
            : day !== null && <span className="archive-calendar-blank">{day}</span>}</td>
        })}
      </tr>)}</tbody>
    </table>
    {!dates.length && <p className="archive-calendar-empty">这个月还没有符合条件的相册。</p>}
    <form className="archive-find-day" onSubmit={findDay}>
      <label>查找拍摄日 <input aria-label="查找拍摄日" type="date" required value={pick} onChange={event => {
        setPick(event.target.value)
        setSearched(false)
      }}/></label>
      <button type="submit">查找相册</button>
      {searched && (result
        ? <Link to={path(result.album)} state={linkState} className="archive-inline">{result.album.title}<ArrowRight size={15} aria-hidden="true"/></Link>
        : <span role="status">这一天没有符合条件的相册。</span>)}
    </form>
  </>
}
