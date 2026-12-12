import { useState } from 'react'
import { type CmsItem } from './client'
import { errorText, labelOf, photoGroups, runContentAction } from './contentActions'
import {
  readPresets,
  suggestedPresets,
  templateFields,
  uploadDestinations,
  type UploadMetadata,
} from './uploadMetadata'

type Props = {
  items: CmsItem[]
  values: UploadMetadata
  update: (values: Partial<UploadMetadata>) => void
  chooseSource: (source: UploadMetadata['photographerType']) => void
  explicitSource?: UploadMetadata['photographerType']
  running: boolean
  onDone: () => void
  restoring: boolean
  sourceChanged: boolean
  groupChanged: boolean
  dateWarning: string
  date: string
  setDate: (date: string) => void
  overrideDate: boolean
  setOverrideDate: (override: boolean) => void
}
export default function UploadBatchFields({
  items,
  values,
  update,
  chooseSource,
  explicitSource,
  running,
  onDone,
  restoring,
  sourceChanged,
  groupChanged,
  dateWarning,
  date,
  setDate,
  overrideDate,
  setOverrideDate,
}: Props) {
  const [name, setName] = useState('')
  const [pick, setPick] = useState('')
  const [personSearch, setPersonSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const settings = items.find(
    (item) => item.kind === 'settings' && item.id === 'upload-presets' && !item.deleted_at,
  )
  const saved = readPresets(settings?.data.presets)
  const children = items.filter((item) => item.kind === 'child' && !item.deleted_at)
  const visibleChildren = children.filter((item) =>
    labelOf(item).toLocaleLowerCase().includes(personSearch.trim().toLocaleLowerCase()),
  )
  const existing = saved.find((preset) => preset.name === name.trim())

  function usePreset(id: string) {
    setPick(id)
    const preset = [...suggestedPresets, ...saved].find((p) => p.id === id)
    if (!preset) return
    const valid = new Set(children.map((child) => child.id))
    const fields = templateFields(id) ?? preset.fields
    const subjectIds = fields.subjectIds?.filter((person) => valid.has(person))
    const author = fields.photographerId
    const missing = subjectIds?.length !== fields.subjectIds?.length || (!!author && !valid.has(author))
    update({
      ...fields,
      ...(subjectIds && { subjectIds }),
      ...(author !== undefined && { photographerId: valid.has(author) ? author : '' }),
    })
    const locked =
      explicitSource && fields.photographerType && fields.photographerType !== explicitSource
    setNotice(
      (locked ? '已沿用当前展厅，预设中的其他字段已套用。' : '已套用预设。') +
        (missing ? '已归档或删除的人物关联已略过。' : ''),
    )
    setName(saved.some((p) => p.id === id) ? preset.name : '')
  }
  async function savePreset() {
    if (!name.trim() || saving) return
    setSaving(true)
    try {
      const preset = { id: existing?.id || crypto.randomUUID(), name: name.trim(), fields: values }
      await runContentAction('cms_save_items', {
        p_items: [
          {
            kind: 'settings',
            id: 'upload-presets',
            expected_updated_at: settings?.updated_at ?? null,
            data: {
              visibility: 'private',
              presets: [...saved.filter((item) => item.id !== preset.id), preset],
            },
          },
        ],
      })
      await onDone()
      setPick(preset.id)
      setNotice('已保存预设。拍摄日期和发布授权需每批确认。')
    } catch (e) {
      setNotice(errorText(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <fieldset disabled={running || saving} className="cms-import-options">
      <legend>本批归档</legend>
      {restoring && (
        <small>
          恢复为私密草稿，仅更新本批明确修改的字段。{!sourceChanged && '不选展厅时保留原归类。'}
        </small>
      )}
      <div className="cms-upload-source-choice" role="group" aria-label="摄影来源">
        {(['teacher', 'child'] as const).map((source) => (
          <button
            key={source}
            type="button"
            aria-pressed={(!restoring || sourceChanged) && values.photographerType === source}
            onClick={() => chooseSource(source)}
          >
            {uploadDestinations[source]}
          </button>
        ))}
      </div>
      <label>
        批量拍摄日期
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-invalid={!!dateWarning}
          aria-describedby="batch-date-hint"
        />
      </label>
      <small id="batch-date-hint" className={dateWarning ? 'cms-date-warning' : ''} role="status">
        {dateWarning ||
          (overrideDate
            ? '已选择统一日期，所有照片按此日期归档。'
            : '优先使用相机日期，仅补齐没有日期的照片。')}
      </small>
      <label className="cms-upload-check">
        <input
          type="checkbox"
          checked={overrideDate}
          onChange={(e) => setOverrideDate(e.target.checked)}
        />
        所有照片统一使用此日期
      </label>
      <div className="cms-upload-fields cms-upload-basic">
        <label>
          作品类别
          <select
            value={restoring && !groupChanged ? '' : values.teacherGroup}
            onChange={(e) => update({ teacherGroup: e.target.value })}
          >
            {restoring && !groupChanged && (
              <option value="" disabled>
                保留原类别
              </option>
            )}
            {Object.entries(photoGroups).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          活动名称
          <input
            value={values.activity}
            maxLength={160}
            placeholder="选填"
            onChange={(e) => update({ activity: e.target.value })}
          />
        </label>
      </div>
      {values.photographerType === 'child' && (
        <label>
          拍摄这组照片的孩子
          <select
            value={values.photographerId}
            onChange={(e) => update({ photographerId: e.target.value })}
          >
            <option value="">暂不关联</option>
            {children.map((child) => (
              <option key={child.id} value={child.id}>
                {labelOf(child)}
              </option>
            ))}
          </select>
        </label>
      )}
      <details className="cms-upload-extra">
        <summary>预设和更多拍摄信息</summary>
        <div className="cms-upload-preset">
          <label>
            常用上传预设
            <select value={pick} onChange={(e) => usePreset(e.target.value)}>
              <option value="">自定义本批信息</option>
              <optgroup label="常用分类">
                {suggestedPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
              {saved.length > 0 && (
                <optgroup label="我的预设">
                  {saved.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
        </div>
        <div className="cms-upload-fields">
          {values.photographerType === 'teacher' && (
            <label>
              摄影者署名
              <input
                maxLength={80}
                value={values.photographerLabel}
                onChange={(e) => update({ photographerLabel: e.target.value })}
              />
            </label>
          )}
          <label>
            摄影分类
            <input
              value={values.category}
              maxLength={80}
              onChange={(e) => update({ category: e.target.value })}
            />
          </label>
          <label>
            摄影主题
            <input
              value={values.themes}
              maxLength={240}
              placeholder="多个主题用顿号分隔"
              onChange={(e) => update({ themes: e.target.value })}
            />
          </label>
        </div>
        <details className="cms-upload-people">
          <summary>关联出镜孩子（已选 {values.subjectIds.length} 人）</summary>
          <label>
            查找昵称
            <input
              type="search"
              value={personSearch}
              onChange={(e) => setPersonSearch(e.target.value)}
            />
          </label>
          <div>
            {visibleChildren.map((child) => (
              <label className="cms-upload-check" key={child.id}>
                <input
                  type="checkbox"
                  checked={values.subjectIds.includes(child.id)}
                  onChange={(e) =>
                    update({
                      subjectIds: e.target.checked
                        ? [...values.subjectIds, child.id]
                        : values.subjectIds.filter((id) => id !== child.id),
                    })
                  }
                />
                {labelOf(child)}
              </label>
            ))}
          </div>
          {!visibleChildren.length && (
            <p>{children.length ? '没有匹配的昵称。' : '还没有成长档案，可在成长小册中创建。'}</p>
          )}
        </details>
        <details className="cms-save-preset">
          <summary>保存常用预设</summary>
          <div className="cms-upload-actions">
            <label>
              预设名称
              <input maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <button type="button" disabled={!name.trim()} onClick={() => void savePreset()}>
              {existing ? '更新同名预设' : '保存为新预设'}
            </button>
          </div>
        </details>
        {notice && <p role="status">{notice}</p>}
      </details>
    </fieldset>
  )
}
