import type { CmsItem } from './client'

export type GroupBy = 'none' | 'date' | 'activity'
export const keyOf = (item: CmsItem) => item.kind + ':' + item.id
export const groupName = (row: CmsItem, grouping: GroupBy) =>
  grouping === 'activity'
    ? String(row.data.activity || '未填写活动')
    : String(row.data.takenAt || '未填写日期')

export function relatesTo(photo: CmsItem, person: string) {
  return (
    photo.kind === 'photo' &&
    (photo.data.creatorId === person ||
      (photo.data.photographerType === 'child' && photo.data.photographerId === person) ||
      (Array.isArray(photo.data.subjectIds) && photo.data.subjectIds.includes(person)))
  )
}

export function selectRecord(
  keys: string[],
  previous: ReadonlySet<string>,
  key: string,
  anchor: string | undefined,
  additive: boolean,
  range: boolean,
) {
  if (range && anchor) {
    const start = keys.indexOf(anchor),
      end = keys.indexOf(key)
    if (start !== -1 && end !== -1) {
      const result = new Set<string>(additive ? previous : [])
      for (const entry of keys.slice(Math.min(start, end), Math.max(start, end) + 1)) result.add(entry)
      return result
    }
  }
  if (!additive) return new Set([key])
  const result = new Set(previous)
  if (result.has(key)) result.delete(key)
  else result.add(key)
  return result
}

/** Accept a pasted single column or a CSV/TSV with a named nickname column; preserve quoted separators. */
export function readNicknames(source: string, existing: string[]) {
  const input = source
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim()
  const names: string[] = []
  let skipped = 0
  if (!input) return { names, skipped }
  const first = input.split('\n', 1)[0]
  const separator = first.includes('\t') ? '\t' : ','
  const rows: string[][] = []
  let record: string[] = [],
    value = '',
    quoted = false
  for (let i = 0; i < input.length; i++) {
    const c = input[i]
    if (c === '"') {
      if (quoted && input[i + 1] === '"') {
        value += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && (c === separator || c === '\n')) {
      record.push(value.trim())
      value = ''
      if (c === '\n') {
        rows.push(record)
        record = []
      }
    } else value += c
  }
  if (quoted) throw Error('引号未配对，请检查表格格式。')
  record.push(value.trim())
  rows.push(record)
  let column = rows[0].findIndex((cell) => /^(昵称|孩子昵称|儿童昵称|nickname)$/i.test(cell))
  if (column !== -1) rows.shift()
  else if (rows.some((row) => row.length > 1)) throw Error('多列表格请在第一行标出“昵称”列。')
  else column = 0
  const known = new Set(existing.map((name) => name.trim().normalize('NFC')))
  for (const row of rows) {
    const name = (row[column] || '').normalize('NFC')
    if (!name) continue
    if (name.length > 80 || /[\u0000-\u001f\u007f]/.test(name))
      throw Error('有昵称过长或含换行，请检查后再导入。')
    if (known.has(name)) {
      skipped++
      continue
    }
    known.add(name)
    names.push(name)
  }
  if (names.length > 1000) throw Error('单次最多导入 1,000 个昵称，请分批操作。')
  return { names, skipped }
}
