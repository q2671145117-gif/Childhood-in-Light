import { mediaKeyPattern, projectCatalog } from './catalog.ts'
import { createMediaReader } from './privateStorage.ts'

type Options = { supabaseUrl: string; serverKey: string; publicBase?: string }

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Cache-Control': 'private, no-store, max-age=0',
  'CDN-Cache-Control': 'no-store',
  'Surrogate-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

function error(status: number, message: string, head: boolean) {
  return new Response(head ? null : JSON.stringify({ error: message }), {
    status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8', ...(status === 405 && { Allow: 'GET, HEAD, OPTIONS' }) },
  })
}

function publicBaseURL(value: string) {
  if (/[\s\\?#]/.test(value)) throw new Error('公开档案地址无效')
  if (/^\/(?!\/)/.test(value)) return value.replace(/\/+$/, '')
  const url = new URL(value)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.protocol === 'http:'
  if ((url.protocol !== 'https:' && !local) || url.username || url.password) throw new Error('公开档案地址必须使用 HTTPS')
  return url.href.replace(/\/+$/, '')
}

export function createArchiveHandler(options: Options) {
  const upstream = new URL(options.supabaseUrl).origin
  const base = publicBaseURL(options.publicBase || upstream + '/functions/v1/archive')
  if (!options.serverKey) throw new Error('缺少服务端配置')
  const credentials = new Headers({ apikey: options.serverKey })
  // New Supabase secret keys are API keys, while legacy service_role keys are JWTs.
  if (!options.serverKey.startsWith('sb_secret_')) credentials.set('Authorization', 'Bearer ' + options.serverKey)

  const readMedia = createMediaReader(upstream, credentials)

  async function rpc(name: 'cms_live_catalog' | 'cms_media_is_live', data: object, signal: AbortSignal) {
    const requestHeaders = new Headers(credentials)
    requestHeaders.set('Content-Type', 'application/json')
    const res = await fetch(upstream + '/rest/v1/rpc/' + name, {
      method: 'POST', headers: requestHeaders, body: JSON.stringify(data), redirect: 'error', cache: 'no-store', signal,
    })
    if (!res.ok) {
      await res.body?.cancel()
      throw new Error('公开档案读取失败')
    }
    return res.json() as Promise<unknown>
  }

  return async function handle(req: Request): Promise<Response> {
    const head = req.method === 'HEAD'
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (req.method !== 'GET' && !head) return error(405, '此入口只支持读取', head)
    const url = new URL(req.url)
    const path = url.pathname
    const match = /^(?:\/functions\/v1)?\/archive(?:\/media\/([^/]+)\/(display|medium|thumb|focus|ambient)\.webp|\/?)$/.exec(path)
    if (!match) return error(404, '未找到公开内容', head)
    try {
      const key = match[1]
      if (!key) {
        const snapshot = await rpc('cms_live_catalog', {}, req.signal)
        const catalog = projectCatalog(snapshot, base)
        return new Response(head ? null : JSON.stringify(catalog), {
          headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
        })
      }
      const download = url.searchParams.get('download') === '1'
      if (!mediaKeyPattern.test(key) || (download && match[2] !== 'display') ||
          await rpc('cms_media_is_live', { p_media_key: key, p_download: download }, req.signal) !== true) {
        return error(404, '未找到公开内容', head)
      }
      // Always authorize the current version before reading from private Storage. Only bytes cross this boundary.
      const asset = await readMedia(key, match[2], req)
      if (!asset.ok) {
        await asset.body?.cancel()
        return asset.status === 404 || asset.status === 400 ? error(404, '未找到公开内容', head) : error(503, '照片暂时无法读取', head)
      }
      return new Response(head ? null : asset.body, { headers: {
        ...headers, 'Content-Type': 'image/webp',
        ...(download && { 'Content-Disposition': 'attachment; filename="childhood-' + key + '.webp"' }),
      } })
    } catch {
      return error(503, '公开档案暂时无法读取，请稍后再试', head)
    }
  }
}
