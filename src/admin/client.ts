import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export type ItemKind = 'photo' | 'child' | 'album' | 'chapter' | 'settings'
export interface CmsItem {
  kind: ItemKind
  id: string
  data: Record<string, any>
  status: 'draft' | 'published'
  consented: boolean
  media_key: string | null
  checksum: string | null
  deleted_at: string | null
  updated_at: string
  published_at: string | null
}

const project = (import.meta.env.VITE_SUPABASE_URL ?? '').trim()
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim()
function isPublicKey(value: string) {
  if (value.startsWith('sb_publishable_')) return true
  try {
    return JSON.parse(atob(value.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'
  } catch {
    return false
  }
}
function isProjectUrl(value: string) {
  try {
    const url = new URL(value)
    return (
      !url.username &&
      !url.password &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
    )
  } catch {
    return false
  }
}
export const configured = isProjectUrl(project) && isPublicKey(key)
export const projectUrl = project
// Only authenticated administration screens use this client, after the configuration gate.
export const client: SupabaseClient = configured
  ? createClient(project, key, {
      auth: { storageKey: 'childhood-in-light-admin', detectSessionInUrl: false },
    })
  : null!

export function chineseError(error: unknown, fallback = '操作未完成，请稍后重试。') {
  const message = typeof error === 'object' && error && 'message' in error ? String(error.message) : ''
  if (/[\u3400-\u9fff]/.test(message) && !/[<>]/.test(message)) return message
  if (/invalid login|invalid credentials/i.test(message)) return '邮箱或密码不正确。'
  if (/email not confirmed/i.test(message)) return '此管理员邮箱尚未确认。'
  if (/rate limit|too many/i.test(message)) return '请求过于频繁，请稍后再试。'
  if (/failed to fetch|network|timeout/i.test(message)) return '连接服务失败，请检查网络后重试。'
  if (/row.level|forbidden|permission denied|unauthorized/i.test(message))
    return '账号没有执行此操作的权限。'
  return fallback
}

export async function fetchItems() {
  const rows: CmsItem[] = []
  for (let offset = 0; ; offset += 500) {
    const result = await client
      .from('cms_items')
      .select('*')
      .order('kind')
      .order('id')
      .range(offset, offset + 499)
    if (result.error) throw result.error
    rows.push(...(result.data as CmsItem[]))
    if (result.data.length < 500) return rows
  }
}
