import { useMemo, useRef, useState } from 'react'
import { ContentDialog } from './ContentDialog'
import { errorText, runContentAction } from './contentActions'
import { readNicknames } from './libraryModel'
import type { CmsItem } from './client'

export default function ChildImport({
  people,
  close,
  saved,
}: {
  people: CmsItem[]
  close: () => void
  saved: (message: string) => void
}) {
  const [text, setText] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const ids = useRef(new Map<string, string>())
  const parsed = useMemo(() => {
    try {
      return {
        ...readNicknames(
          text,
          people.map((p) => String(p.data.name ?? '')),
        ),
        error: '',
      }
    } catch (e) {
      return { names: [], skipped: 0, error: errorText(e) }
    }
  }, [text, people])
  async function submit() {
    if (busy || !parsed.names.length || parsed.error) return
    setBusy(true)
    setError('')
    try {
      const rows = parsed.names.map((name) => {
        if (!ids.current.has(name)) ids.current.set(name, crypto.randomUUID())
        return {
          kind: 'child',
          id: ids.current.get(name),
          data: { name, entries: [], searchable: false, visibility: 'private' },
          expected_updated_at: null,
        }
      })
      await runContentAction('cms_save_items', { p_items: rows })
      saved('已创建 ' + rows.length + ' 本私密成长册。')
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <ContentDialog title="批量创建成长册" close={close} busy={busy}>
      <div className="cms-library-body">
        <p>粘贴一列昵称，每行一个。多列表格请使用“昵称”作为列名，系统仅读取这一列。</p>
        <label>
          导入表格
          <input
            disabled={busy}
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/plain"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (!file) return
              if (file.size > 1024 * 1024) {
                setError('表格超过 1 MiB，请分批导入。')
                return
              }
              try {
                setText(await file.text())
                setError('')
              } catch {
                setError('无法读取表格。')
              }
            }}
          />
        </label>
        <label>
          昵称表格
          <textarea
            rows={7}
            value={text}
            maxLength={1024 * 1024}
            disabled={busy}
            onChange={(e) => {
              setText(e.target.value)
              setError('')
            }}
          />
        </label>
        {text && !parsed.error && (
          <p>
            将新建 {parsed.names.length} 本 · 跳过已有或重复昵称 {parsed.skipped} 个
          </p>
        )}
        {parsed.names.length > 0 && (
          <p className="cms-import-sample">
            {parsed.names.slice(0, 12).join('、')}
            {parsed.names.length > 12 ? '…' : ''}
          </p>
        )}
        {(error || parsed.error) && (
          <p role="alert" className="cms-record-error">
            {error || parsed.error}
          </p>
        )}
      </div>
      <footer>
        <button onClick={close} disabled={busy}>
          取消
        </button>
        <button
          onClick={() => void submit()}
          disabled={!parsed.names.length || busy}
          className="cms-primary"
        >
          创建私密档案
        </button>
      </footer>
    </ContentDialog>
  )
}
