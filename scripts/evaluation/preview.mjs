// Run the unmodified Edge Function handler locally, without the Deno runtime's network imports.
import { createServer } from 'node:http'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { createArchiveHandler } from '../../supabase/functions/archive/handler.ts'
import { endpoint, publicBase, publicEnv, root, serverKey } from './local.mjs'

const handler = createArchiveHandler({ supabaseUrl: endpoint, serverKey, publicBase })
const base = new URL(publicBase)
const archive = createServer(async (req, res) => {
  try {
    const response = await handler(new Request(base.origin + req.url, { method: req.method }))
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(new Uint8Array(await response.arrayBuffer()))
  } catch {
    res.writeHead(503).end()
  }
})
archive.listen(Number(base.port), base.hostname)
await once(archive, 'listening')
try {
  const response = await fetch(publicBase, { redirect: 'error' })
  if (!response.ok || !Array.isArray((await response.json()).photos)) throw new Error('无法读取本地公开档案')
  // Keep all private service values out of Vite and any inherited production URLs out of the browser.
  process.chdir(fileURLToPath(root))
  Object.assign(process.env, publicEnv)
  const site = await createViteServer({
    mode: 'evaluation',
    envFile: false,
    server: { host: '127.0.0.1', port: 5179, strictPort: true },
  })
  await site.listen()
  site.printUrls()
} catch (error) {
  archive.close()
  throw error
}
