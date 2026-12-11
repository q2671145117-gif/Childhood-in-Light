import { useState, type FormEvent } from 'react'
import type { CmsItem } from './client'
import PeoplePicker from './PeoplePicker'
import { ContentDialog } from './ContentDialog'
import { errorText, labelOf, photoGroups, runContentAction, splitThemes } from './contentActions'

const fields: [string, string][] = [
  ['takenAt', '拍摄日期'],
  ['activity', '活动名称'],
  ['category', '摄影分类'],
  ['teacherGroup', '作品类别'],
  ['themes', '摄影主题'],
  ['subjectIds', '关联出镜孩子'],
  ['photographer', '摄影来源及摄影者'],
  ['featured', '精选作品'],
  ['downloadAllowed', '公开下载按钮'],
  ['visibility', '公开范围'],
]
export function BulkEditor({
  rows,
  children,
  close,
  saved,
}: {
  rows: CmsItem[]
  children: CmsItem[]
  close: () => void
  saved: (message: string) => void
}) {
  const [enabled, setEnabled] = useState<string[]>([])
  const [values, setValues] = useState<Record<string, string>>({ source: 'teacher' })
  const [subjects, setSubjects] = useState<string[]>([])
  const [subjectMode, setSubjectMode] = useState('append')
  const [completed, setCompleted] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function change(key: string, value: string) {
    setValues((old) => ({ ...old, [key]: value }))
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !enabled.length) return
    setBusy(true)
    setError('')
    try {
      const patch: Record<string, unknown> = {}
      for (const key of enabled) {
        const value = (values[key] || '').trim()
        if (key === 'photographer') {
          patch.photographerType = values.source
          patch.photographerLabel = values.source === 'teacher' ? values.label?.trim() || '' : ''
          patch.photographerId = values.source === 'child' ? values.author || '' : ''
        } else if (key === 'subjectIds') {
          if (subjectMode === 'append' && !subjects.length) throw Error('请选择要关联的孩子。')
        } else if (key === 'themes') {
          const themes = splitThemes(value)
          patch.themes = themes
          patch.theme = themes[0] || ''
        } else if (key === 'visibility') patch[key] = value || 'private'
        else if (key === 'featured' || key === 'downloadAllowed') patch[key] = value === 'yes'
        else patch[key] = value
      }
      for (let start = completed; start < rows.length; start += 1000) {
        const batch = rows.slice(start, start + 1000)
        const updates = batch.map((row) => {
          const data = { ...row.data, ...patch }
          if (enabled.includes('subjectIds')) {
            const old = Array.isArray(row.data.subjectIds) ? row.data.subjectIds : []
            data.subjectIds = subjectMode === 'append' ? [...new Set([...old, ...subjects])] : subjects
          }
          return { kind: row.kind, id: row.id, expected_updated_at: row.updated_at, data }
        })
        await runContentAction('cms_save_items', { p_items: updates })
        setCompleted(start + batch.length)
      }
      saved('已将勾选的字段写入 ' + rows.length + ' 张照片的草稿。')
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <ContentDialog title={'批量修改 ' + rows.length + ' 张照片'} close={close} busy={busy}>
      <form onSubmit={submit}>
        <fieldset disabled={busy || completed > 0} className="cms-bulk-fields">
          <p>勾选要统一写入草稿的字段。要同时更新已公开作品的归档，请在照片列表选择「移动到」。</p>
          <small>可选字段留空将清除原值。</small>
          {fields.map(([key, label]) => (
            <div key={key}>
              <label className="cms-check">
                <input
                  type="checkbox"
                  checked={enabled.includes(key)}
                  onChange={(e) =>
                    setEnabled(e.target.checked ? [...enabled, key] : enabled.filter((v) => v !== key))
                  }
                />
                {label}
              </label>
              {enabled.includes(key) &&
                (key === 'subjectIds' ? (
                  <div>
                    <label>
                      关联方式
                      <select value={subjectMode} onChange={(e) => setSubjectMode(e.target.value)}>
                        <option value="append">追加并保留原有关联</option>
                        <option value="replace">替换已选照片的出镜名单</option>
                      </select>
                    </label>
                    <PeoplePicker people={children} selected={subjects} onChange={setSubjects} />
                  </div>
                ) : key === 'photographer' ? (
                  <div className="cms-inline-inputs">
                    <select
                      aria-label="统一摄影来源"
                      value={values.source}
                      onChange={(e) => change('source', e.target.value)}
                    >
                      <option value="teacher">周老师的镜头</option>
                      <option value="child">小小摄影师</option>
                    </select>
                    {values.source === 'teacher' ? (
                      <input
                        aria-label="统一摄影署名"
                        placeholder="老师署名"
                        value={values.label || ''}
                        onChange={(e) => change('label', e.target.value)}
                      />
                    ) : (
                      <select
                        aria-label="统一摄影者"
                        value={values.author || ''}
                        onChange={(e) => change('author', e.target.value)}
                      >
                        <option value="">未指定</option>
                        {children.map((row) => (
                          <option key={row.id} value={row.id}>
                            {labelOf(row)}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ) : key === 'teacherGroup' ? (
                  <select
                    aria-label={label + '的新值'}
                    value={values[key] || ''}
                    onChange={(e) => change(key, e.target.value)}
                  >
                    <option value="">未分类</option>
                    {Object.entries(photoGroups).map(([value, name]) => (
                      <option key={value} value={value}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : key === 'visibility' ? (
                  <select
                    aria-label={label + '的新值'}
                    value={values[key] || 'private'}
                    onChange={(e) => change(key, e.target.value)}
                  >
                    <option value="private">私密 · 立即撤回公开版本</option>
                    <option value="public">可在授权确认后发布</option>
                  </select>
                ) : key === 'featured' || key === 'downloadAllowed' ? (
                  <select
                    aria-label={label + '的新值'}
                    value={values[key] || 'no'}
                    onChange={(e) => change(key, e.target.value)}
                  >
                    <option value="no">关闭</option>
                    <option value="yes">开启</option>
                  </select>
                ) : (
                  <input
                    aria-label={label + '的新值'}
                    type={key === 'takenAt' ? 'date' : 'text'}
                    required={key === 'takenAt'}
                    value={values[key] || ''}
                    onChange={(e) => change(key, e.target.value)}
                  />
                ))}
            </div>
          ))}
        </fieldset>
        {completed > 0 && (
          <p role="status">
            已保存 {completed} / {rows.length} 张。
          </p>
        )}
        {error && (
          <p className="cms-record-error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            取消
          </button>
          <button className="cms-primary" disabled={busy || !enabled.length}>
            {busy ? '正在保存…' : '保存所选字段'}
          </button>
        </footer>
      </form>
    </ContentDialog>
  )
}
