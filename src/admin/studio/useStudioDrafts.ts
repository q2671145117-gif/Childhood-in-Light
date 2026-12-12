import { useCallback, useEffect, useRef, useState } from 'react'
import { client, type CmsItem } from '../client'
import { runContentAction, errorText } from '../contentActions'
import { homeStyle, type HomeChapter, type ChapterId, type HomeStyleConfig } from '../../data/chapters'
import { bookFrom, chapterIds, equal, restoreUnchangedChapter, type Book } from './model'
import type { ReleasePhoto, StudioWrite } from './release'

const styleId = 'home-style'
type DraftId = ChapterId | typeof styleId
export const studioIds: DraftId[] = [...chapterIds, styleId]
type Snapshot = { book: Book; homeStyle: HomeStyleConfig }
const styleRow = (rows: CmsItem[]) => rows.find((row) => row.kind === 'settings' && row.id === styleId)
const stateFor = (rows: CmsItem[]): Snapshot => ({
  book: bookFrom(rows),
  homeStyle: homeStyle(styleRow(rows)?.data) ?? {},
})
const valueFor = (snapshot: Snapshot, id: DraftId) =>
  id === styleId ? snapshot.homeStyle : snapshot.book[id]
const stampsOf = (rows: CmsItem[]) =>
  Object.fromEntries(rows.map((i) => [i.id, i.updated_at])) as Partial<Record<DraftId, string>>
const rowsFor = async () => {
  const { data, error } = await client
    .from('cms_items')
    .select('*')
    .or('kind.eq.chapter,and(kind.eq.settings,id.eq.home-style)')
    .is('deleted_at', null)
  if (error) throw error
  return data as CmsItem[]
}
export function useStudioDrafts(onPublish: () => void, reviewing: boolean) {
  const [state, setState] = useState<Snapshot>(() => stateFor([])),
    current = useRef(state),
    saved = useRef(state)
  const savedDrafts = useRef(new Set<string>())
  const stamps = useRef<Partial<Record<DraftId, string>>>({})
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('')
  const mounted = useRef(true),
    pending = useRef(false),
    [revision, bump] = useState(0)
  const history = useRef({ past: [] as Snapshot[], future: [] as Snapshot[] })
  const [blocked, setBlocked] = useState(false)
  const set = (value: Snapshot) => {
    current.current = value
    setState(value)
  }
  const reload = useCallback(async () => {
    try {
      const rows = await rowsFor()
      if (!mounted.current) return
      stamps.current = stampsOf(rows)
      const fresh = stateFor(rows)
      saved.current = fresh
      savedDrafts.current = new Set(rows.filter((r) => r.status === 'draft').map((r) => r.id))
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
  function change(next: Snapshot) {
    const old = current.current
    if (equal(old, next)) return
    history.current.past = [...history.current.past.slice(-59), old]
    history.current.future = []
    set(next)
    setMessage('')
  }
  function update(chapter: ChapterId, value: HomeChapter) {
    const old = current.current
    const next = restoreUnchangedChapter(value, saved.current.book[chapter])
    change({ ...old, book: { ...old.book, [chapter]: next } })
  }
  function updateStyle(changeStyle: (value: HomeStyleConfig) => HomeStyleConfig) {
    const old = current.current
    change({ ...old, homeStyle: homeStyle(changeStyle(old.homeStyle)) ?? {} })
  }
  function undo() {
    const last = history.current.past.pop()
    if (last) {
      history.current.future.push(current.current)
      setMessage('')
      set(last)
    }
  }
  function redo() {
    const next = history.current.future.pop()
    if (next) {
      history.current.past.push(current.current)
      setMessage('')
      set(next)
    }
  }
  function releaseItems(targets: DraftId[]): StudioWrite[] {
    return targets.map((id) => {
      if (id === styleId)
        return {
          kind: 'settings',
          id,
          expected_updated_at: stamps.current[id] ?? null,
          data: { ...current.current.homeStyle, visibility: 'public' },
        }
      const { id: _, ...data } = current.current.book[id]
      return {
        kind: 'chapter',
        id,
        expected_updated_at: stamps.current[id] ?? null,
        data: { ...data, visibility: 'public' },
      }
    })
  }
  const commit = useCallback(
    async (targets: DraftId[], release?: { items: StudioWrite[]; photos: ReleasePhoto[] }) => {
      if (pending.current) return false
      const snapshot = current.current
      const selected = targets.filter(
        (id) => release || !equal(valueFor(snapshot, id), valueFor(saved.current, id)),
      )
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
          if (receipt?.ok !== true || !receipt.release_id)
            throw new Error('服务器未确认发布，请检查发布记录。')
          published = true
          setMessage('已发布 · 记录 ' + receipt.release_id)
          onPublish()
        } else {
          const count = await runContentAction('cms_save_items', { p_items: releaseItems(selected) })
          if (count !== selected.length) throw new Error('未能确认全部草稿已保存，请重新载入核对。')
        }
        const rows = await rowsFor()
        if (!mounted.current) return true
        const fresh = stateFor(rows)
        const dbStamps = stampsOf(rows)
        if (selected.some((id) => !equal(valueFor(fresh, id), valueFor(snapshot, id))))
          throw new Error('在核对期间另一位编辑修改了草稿，请重新载入服务器版本。')
        for (const id of selected) {
          stamps.current[id] = dbStamps[id]
          if (rows.find((r) => r.id === id)?.status === 'draft') savedDrafts.current.add(id)
          else savedDrafts.current.delete(id)
          if (id === styleId) {
            saved.current = { ...saved.current, homeStyle: snapshot.homeStyle }
          } else
            saved.current = {
              ...saved.current,
              book: { ...saved.current.book, [id]: snapshot.book[id] },
            }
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
  const dirty = studioIds.filter((id) => !equal(valueFor(state, id), valueFor(saved.current, id)))
  const dirtyIds = dirty.join(',')
  useEffect(() => {
    if (!ready || !dirtyIds || busy || blocked || reviewing) return
    const timer = setTimeout(() => void commit(studioIds), 1200)
    return () => clearTimeout(timer)
  }, [state, dirtyIds, ready, busy, blocked, commit, revision, reviewing])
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
    book: state.book,
    homeStyle: state.homeStyle,
    update,
    updateStyle,
    undo,
    redo,
    canUndo: !!history.current.past.length,
    canRedo: !!history.current.future.length,
    ready,
    busy,
    blocked,
    dirty,
    hasStyleDraft: dirty.includes(styleId) || savedDrafts.current.has(styleId),
    unpublished: chapterIds.filter((id) => dirty.includes(id) || savedDrafts.current.has(id)),
    commit,
    releaseItems,
    reload,
    error,
    message,
    retry: () => {
      setBlocked(false)
      setError('')
      void commit(studioIds)
    },
  }
}
