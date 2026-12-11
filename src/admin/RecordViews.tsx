import { Fragment, type CSSProperties, type MouseEvent } from 'react'
import { Check, Image as ImageIcon, Maximize2, Pencil } from 'lucide-react'
import { itemTypes, labelOf, statusOf } from './contentActions'
import { keyOf, groupName, type GroupBy } from './libraryModel'
import type { CmsItem } from './client'

type Props = {
  rows: CmsItem[]
  thumbs: Record<string, string>
  media: (row: CmsItem) => string | null | undefined
  grid: boolean
  size: number
  selected: Set<string>
  group: GroupBy
  choose: (row: CmsItem, modifier: { add?: boolean; range?: boolean }) => void
  selectPage: (add: boolean) => void
  inspect: (row: CmsItem) => void
  edit: (row: CmsItem) => void
  trash: boolean
}
export default function RecordViews({
  rows,
  thumbs,
  media,
  grid,
  size,
  selected,
  group,
  choose,
  selectPage,
  inspect,
  edit,
  trash,
}: Props) {
  function picture(row: CmsItem) {
    const key = media(row),
      src = key && thumbs[key]
    return src ? (
      <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
    ) : (
      <ImageIcon size={22} aria-hidden="true" />
    )
  }
  function select(row: CmsItem, event: MouseEvent) {
    choose(row, { add: event.ctrlKey || event.metaKey, range: event.shiftKey })
  }
  function actions(row: CmsItem) {
    return (
      <>
        <button onClick={() => edit(row)}>{trash ? '恢复' : '编辑'}</button>
        {row.kind === 'photo' && !trash && (
          <button aria-label={'放大' + labelOf(row)} onClick={() => inspect(row)}>
            <Maximize2 size={15} />
          </button>
        )}
        {row.kind === 'child' && !trash && (
          <a className="cms-related" href={'#photos?child=' + encodeURIComponent(row.id)}>
            关联照片
          </a>
        )}
      </>
    )
  }
  const groups: { name: string; rows: CmsItem[] }[] = []
  for (const row of rows) {
    const name = group === 'none' ? '' : groupName(row, group),
      last = groups.at(-1)
    if (last?.name === name) last.rows.push(row)
    else groups.push({ name, rows: [row] })
  }
  if (grid)
    return (
      <div className="cms-collection" style={{ '--tile-size': size + 'px' } as CSSProperties}>
        {groups.map(({ name, rows: groupRows }) => (
          <section key={name}>
            {name && <h3>{name}</h3>}
            <div className="cms-thumb-grid">
              {groupRows.map((row) => {
                const checked = selected.has(keyOf(row))
                return (
                  <article key={keyOf(row)} className="cms-image-tile" data-selected={checked}>
                    <button
                      className="cms-tile-pick"
                      onClick={(e) => select(row, e)}
                      onDoubleClick={() => inspect(row)}
                      aria-pressed={checked}
                      aria-label={'选择' + labelOf(row)}
                    >
                      <span className="cms-tile-print">{picture(row)}</span>
                      <span className="cms-tile-info">
                        <strong>{labelOf(row)}</strong>
                        <small>
                          {row.data.takenAt} · {statusOf(row)}
                        </small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="cms-tile-toggle"
                      aria-pressed={checked}
                      aria-label={(checked ? '移出所选' : '加入所选') + labelOf(row)}
                      onClick={(e) => choose(row, { add: true, range: e.shiftKey })}
                    >
                      <span className="cms-tile-check">{checked && <Check size={14} />}</span>
                    </button>
                    <div className="cms-tile-tools">
                      <button aria-label={'编辑' + labelOf(row)} onClick={() => edit(row)}>
                        <Pencil size={14} />
                        编辑
                      </button>
                      <button aria-label={'放大' + labelOf(row)} onClick={() => inspect(row)}>
                        <Maximize2 size={14} />
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    )
  return (
    <div className="cms-record-table-wrap">
      <table className="cms-record-table">
        <thead>
          <tr>
            <th>
              <input
                type="checkbox"
                aria-label="选择本页所有项目"
                checked={rows.every((row) => selected.has(keyOf(row)))}
                onChange={(e) => selectPage(e.target.checked)}
              />
            </th>
            <th>档案</th>
            <th>日期 / 来源</th>
            <th>状态</th>
            <th>
              <span className="cms-reader-only">操作</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map(({ name, rows: groupRows }) => (
            <Fragment key={name}>
              {name && (
                <tr className="cms-group-title">
                  <th scope="rowgroup" colSpan={5}>
                    {name}
                  </th>
                </tr>
              )}
              {groupRows.map((row) => {
                const source =
                  row.kind === 'photo'
                    ? row.data.photographerType === 'child'
                      ? '小小摄影师'
                      : '周老师的镜头'
                    : itemTypes[row.kind]
                return (
                  <tr
                    key={keyOf(row)}
                    data-selected={selected.has(keyOf(row))}
                    onClick={(e) => {
                      if (!(e.target as HTMLElement).closest('button,a,input,label')) select(row, e)
                    }}
                    onDoubleClick={(e) => {
                      if (
                        row.kind === 'photo' &&
                        !trash &&
                        !(e.target as HTMLElement).closest('button,a,input,label')
                      )
                        inspect(row)
                    }}
                  >
                    <td>
                      <input
                        type="checkbox"
                        aria-label={'选择' + labelOf(row)}
                        checked={selected.has(keyOf(row))}
                        onClick={(e) => choose(row, { add: true, range: e.shiftKey })}
                        onChange={() => {}}
                      />
                    </td>
                    <td>
                      <div className="cms-record-identity">
                        <span className="cms-record-thumb">{picture(row)}</span>
                        <div>
                          <strong>{labelOf(row)}</strong>
                          <small>{row.data.activity || row.data.category || itemTypes[row.kind]}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div>{row.data.takenAt || row.data.date || row.updated_at.slice(0, 10)}</div>
                      <small>{source}</small>
                    </td>
                    <td>
                      <span className="cms-state-label" data-live={row.status === 'published'}>
                        {statusOf(row)}
                      </span>
                    </td>
                    <td>
                      <div className="cms-row-tools">{actions(row)}</div>
                    </td>
                  </tr>
                )
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}
