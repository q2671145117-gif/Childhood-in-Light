import { useCallback, useEffect, useRef, useState } from 'react'
import { client, type CmsItem } from '../client'
import { runContentAction, errorText } from '../contentActions'
import type { HomeChapter, ChapterId } from '../../data/chapters'
import { bookFrom, chapterIds, equal, type Book } from './model'
import type { ChapterWrite, ReleasePhoto } from './release'

const stampsOf = (rows: CmsItem[]) =>
  Object.fromEntries(rows.map((i) => [i.id, i.updated_at])) as Partial<Record<ChapterId, string>>
const rowsFor = async () => {
  const { data, error } = await client
    .from('cms_items')
    .select('*')
    .eq('kind', 'chapter')
    .is('deleted_at', null)
  if (error) throw error
  return data as CmsItem[]
}
export function useStudioDrafts(onPublish: () => void, reviewing: boolean) {
  const [book, setBook] = useState<Book>(() => bookFrom([])),
    current = useRef(book),
    saved = useRef(book)
  const stamps = useRef<Partial<Record<ChapterId, string>>>({})
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('')
  const mounted = useRef(true),
    pending = useRef(false),
    [revision, bump] = useState(0)
  const history = useRef({ past: [] as Book[], future: [] as Book[] })
  const [blocked, setBlocked] = useState(false)
  const set = (value: Book) => {
    current.current = value
    setBook(value)
  }
  const reload = useCallback(async () => {
    try {
      const rows = await rowsFor()
      if (!mounted.current) return
      stamps.current = stampsOf(rows)
      const fresh = bookFrom(rows)
      saved.current = fresh
      set(fresh)
      history.current = { past: [], future: [] }
      setReady(true)
      setBlocked(false)
      setError('')
      setMessage('')
    } catch (e) {
      if (mounted.current) setError(errorText(e))
    }
  }, [])
  useEffect(() => {
    mounted.current = true
    void reload()
    return () => {
      mounted.current = false
    }
  }, [reload])
  function update(chapter: ChapterId, value: HomeChapter) {
    const old = current.current
    if (equal(old[chapter], value)) return
    history.current.past = [...history.current.past.slice(-59), old]
    history.current.future = []
    set({ ...old, [chapter]: value })
    setMessage('')
  }
  function undo() {
    const last = history.current.past.pop()
    if (last) {
      history.current.future.push(current.current)
      set(last)
    }
  }
  function redo() {
    const next = history.current.future.pop()
    if (next) {
      history.current.past.push(current.current)
      set(next)
    }
  }
  function releaseItems(targets: ChapterId[]): ChapterWrite[] {
    return targets.map((id) => {
      const { id: _, ...data } = current.current[id]
      return {
        kind: 'chapter',
        id,
        expected_updated_at: stamps.current[id] ?? null,
        data: { ...data, visibility: 'public' },
      }
    })
  }
  const commit = useCallback(
    async (targets: ChapterId[], release?: { items: ChapterWrite[]; photos: ReleasePhoto[] }) => {
      if (pending.current) return false
      const snapshot = current.current
      const selected = targets.filter((id) => release || !equal(snapshot[id], saved.current[id]))
      if (!selected.length) {
        setMessage('草稿已同步')
        return true
      }
      pending.current = true
      setBusy(true)
      setError('')
      let published = false
      try {
        if (release) {
          const receipt = await runContentAction('cms_publish_home', {
            p_items: release.items,
            p_photos: release.photos,
            p_consent: true,
          })
          if (receipt?.ok !== true) throw new Error('服务器未确认发布，请检查发布记录。')
          published = true
          setMessage('已发布 · 记录 ' + receipt.release_id)
          onPublish()
        } else {
          await runContentAction('cms_save_items', { p_items: releaseItems(selected) })
        }
        const rows = await rowsFor()
        if (!mounted.current) return true
        const fresh = bookFrom(rows)
        const dbStamps = stampsOf(rows)
        if (selected.some((id) => !equal(fresh[id], snapshot[id])))
          throw new Error('在核对期间另一位编辑修改了草稿，请重新载入服务器版本。')
        for (const id of selected) {
          stamps.current[id] = dbStamps[id]
          saved.current = { ...saved.current, [id]: snapshot[id] }
        }
        setBlocked(false)
        if (!release) setMessage('草稿已保存')
        bump((v) => v + 1)
        return true
      } catch (e) {
        if (release && !published) throw e
        if (mounted.current) {
          setError(published ? '首页已发布。编辑记录刷新失败，请重新载入。' : errorText(e))
          setBlocked(true)
        }
        return published
      } finally {
        pending.current = false
        if (mounted.current) setBusy(false)
      }
    },
    [onPublish],
  )
  const dirty = chapterIds.filter((id) => !equal(book[id], saved.current[id]))
  const dirtyIds = dirty.join(',')
  useEffect(() => {
    if (!ready || !dirtyIds || busy || blocked || reviewing) return
    const timer = setTimeout(() => void commit(chapterIds), 1200)
    return () => clearTimeout(timer)
  }, [book, dirtyIds, ready, busy, blocked, commit, revision, reviewing])
  useEffect(() => {
    if (!dirtyIds && !busy) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    const internal = (e: MouseEvent) => {
      const link = (e.target as Element)?.closest('a')
      if (!link || link.target === '_blank' || link.closest('.studio')) return
      if (!window.confirm('有草稿尚未确认写入。离开此编辑器？')) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('click', internal, true)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('click', internal, true)
    }
  }, [dirtyIds, busy])
  return {
    book,
    update,
    undo,
    redo,
    canUndo: !!history.current.past.length,
    canRedo: !!history.current.future.length,
    ready,
    busy,
    blocked,
    dirty,
    commit,
    releaseItems,
    reload,
    error,
    message,
    retry: () => {
      setBlocked(false)
      setError('')
      void commit(chapterIds)
    },
  }
}
