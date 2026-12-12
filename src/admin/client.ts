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
  const details = error && typeof error === 'object' ? error as Record<string, unknown> : {}
  const message = String(details.message ?? (typeof error === 'string' ? error : ''))
  const code = String(details.code ?? '')
  const status = Number(details.statusCode ?? details.status)
  if (/[\u3400-\u9fff]/.test(message) && !/[<>]/.test(message)) return message
  if (/invalid login|invalid credentials/i.test(message)) return '邮箱或密码不正确。'
  if (/email not confirmed/i.test(message)) return '此管理员邮箱尚未确认。'
  if (status === 401 || /jwt expired|invalid jwt|session.*expired/i.test(message))
    return '登录已过期，请重新登录后重试。'
  if (status === 429 || /rate limit|too many requests/i.test(message)) return '请求过于频繁，请稍后再试。'
  if (status === 413 || /payload too large|exceeded the maximum allowed size/i.test(message))
    return '文件超过存储服务允许的单文件大小。'
  if (status === 415 || /mime type.*not supported/i.test(message)) return '存储服务不接受该图片格式。'
  if (code === '53100' || /storage quota|disk full|no space left/i.test(message))
    return '服务端存储空间已满，请检查存储用量。'
  if (code === 'PT409' || code === '40001' || code === '40P01') return '档案正在另一处更新，请重新读取后重试。'
  if (code === 'PGRST202') return '数据库缺少当前版本所需的后台接口，请核对 CMS 部署版本。'
  if (/failed to fetch|network|timeout|timed out|load failed/i.test(message)) return '连接服务失败，请检查网络后重试。'
  if (status === 403 || code === '42501' || /row.level|forbidden|permission denied|unauthorized/i.test(message))
    return '账号没有执行此操作的权限。'
  if (status >= 500 && status <= 599) return `服务暂时不可用（HTTP ${status}），请稍后重试。`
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
