import { useCallback, useEffect, useState } from 'react'
import { chapterNames, type ChapterId } from '../../data/chapters'
import type { ArchiveData } from '../../data'
import StudioCanvas from '../StudioCanvas'

/** Runs the same camera at both release breakpoints without delaying the release. */
export default function Audit({
  archive,
  targets,
  hints,
}: {
  archive: ArchiveData
  targets: ChapterId[]
  hints: string[]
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
    if (!chapter) return
    const timer = setTimeout(() => complete(['画布检查超时，请在预览中核对'], auditId), 3500)
    return () => clearTimeout(timer)
  }, [chapter, auditId, complete])
  return (
    <section className="studio-audit" aria-label="真实画布构图检查">
      {chapter && (
        <div aria-hidden="true" inert>
          <StudioCanvas
            title="构图检查画布"
            archive={archive}
            device={device}
            chapter={chapter}
            paused
            auditId={auditId}
            onInspection={complete}
          />
        </div>
      )}
      {!!(notes.length || hints.length) && (
        <details>
          <summary>构图提示</summary>
          <ul>
            {[...new Set([...hints, ...notes])].map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
