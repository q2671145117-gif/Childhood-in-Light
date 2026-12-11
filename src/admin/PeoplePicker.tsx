import { useState } from 'react'
import type { CmsItem } from './client'
import { labelOf } from './contentActions'

export default function PeoplePicker({
  people,
  selected,
  onChange,
  legend = '出镜孩子',
}: {
  people: CmsItem[]
  selected: string[]
  onChange: (ids: string[]) => void
  legend?: string
}) {
  const [query, setQuery] = useState('')
  const matches = people.filter((person) =>
    labelOf(person).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  )
  return (
    <fieldset className="cms-person-picker cms-wide">
      <legend>
        {legend} · 已选 {selected.length}
      </legend>
      <input
        aria-label={'搜索' + legend}
        placeholder="输入昵称查找"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="cms-person-options">
        {matches.map((person) => (
          <label key={person.id} className="cms-check">
            <input
              type="checkbox"
              checked={selected.includes(person.id)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...selected, person.id]
                    : selected.filter((id) => id !== person.id),
                )
              }
            />
            {labelOf(person)}
          </label>
        ))}
        {!matches.length && (
          <small>{people.length ? '没有匹配的昵称。' : '请先在成长小册中建立档案。'}</small>
        )}
      </div>
    </fieldset>
  )
}
