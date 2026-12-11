import { useCallback, useEffect, useState } from 'react'
import { chapterNames, type ChapterId } from '../../data/chapters'
import type { ArchiveData } from '../../data'
import StudioCanvas from '../StudioCanvas'

/** Runs the same camera at both release breakpoints. A time limit leaves a visible manual-review item. */
export default function Audit({
  archive,
  targets,
  done,
}: {
  archive: ArchiveData
  targets: ChapterId[]
  done: () => void
}) {
  const [cursor, setCursor] = useState(0),
    [notes, setNotes] = useState<string[]>([])
  const [token] = useState(() => crypto.randomUUID())
  const chapter = targets[Math.floor(cursor / 2)],
    device = cursor % 2 ? 'mobile' : 'desktop'
  const label = chapterNames[chapter] + ' · ' + (device === 'desktop' ? '电脑' : '手机')
  const auditId = token + '-' + cursor
  const complete = useCallback(
    (findings: string[], key: string) => {
      if (key !== auditId || !chapter) return
      setNotes((old) => [...new Set([...old, ...findings.map((f) => label + '：' + f)])])
      setCursor((old) => (old === cursor ? old + 1 : old))
    },
    [auditId, chapter, cursor, label],
  )
  useEffect(() => {
    if (!chapter) {
      done()
      return
    }
    const timer = setTimeout(() => complete(['自动检查超时，请在相应画布内核对'], auditId), 3500)
    return () => clearTimeout(timer)
  }, [chapter, done, auditId, complete])
  return (
    <section className="studio-audit" aria-label="真实画布构图检查">
      <strong>{chapter ? '正在检查 ' + label : '电脑及手机画面已检查'}</strong>
      {chapter && (
        <StudioCanvas
          title="构图检查画布"
          archive={archive}
          device={device}
          chapter={chapter}
          paused
          auditId={auditId}
          onInspection={complete}
        />
      )}
      {notes.length > 0 && (
        <ul>
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
