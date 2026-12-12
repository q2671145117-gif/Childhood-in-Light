import type { PhotoMatch } from './media'

export type ImportCheck = { checksum: string; date?: string; duplicate?: PhotoMatch }
type Candidate = {
  identity: { id: string }
  state: string
  checksum?: string
}

/** Checks complete in selection order. Ignore results for removed entries and keep the first identical file. */
export function classifyImports(entries: Candidate[], checks: ReadonlyMap<string, ImportCheck | Error>) {
  const seen = new Set<string>()
  return entries.map((entry) => {
    const check = checks.get(entry.identity.id)
    if (!check || entry.state !== 'waiting') {
      if (entry.checksum && entry.state !== 'skipped') seen.add(entry.checksum)
      return null
    }
    if (check instanceof Error) return { state: 'failed' as const, message: check.message }
    if (seen.has(check.checksum)) return { state: 'skipped' as const, outcome: 'repeated' as const }
    seen.add(check.checksum)
    return {
      state: check.duplicate ? ('duplicate' as const) : ('waiting' as const),
      checksum: check.checksum,
      detectedDate: check.date,
      duplicate: check.duplicate,
      percent: check.duplicate ? 100 : 0,
    }
  })
}

export function dateRequired(override: boolean, date: string, undated: number) {
  if (date) return ''
  if (override) return '请先填写统一拍摄日期。'
  return undated ? `有 ${undated} 张没有相机日期，请补填拍摄日。` : ''
}
