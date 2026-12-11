import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { mockArchive } from './src/data/mock'

function pagesRouteEntries(): Plugin {
  const routes = [
    'teacher', 'young-photographers', 'albums', 'growth', 'search', 'updates', 'photo',
    ...mockArchive.albums.map(album => `albums/${album.id}`),
    ...mockArchive.children.map(child => `growth/${child.id}`),
  ]

  return {
    name: 'pages-route-entries',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const entry = bundle['index.html']
        if (entry?.type !== 'asset') this.error('Missing built index.html')

        // Pages serves directory indexes for direct visits and 404.html for unknown routes.
        for (const fileName of ['404.html', ...routes.map(route => `${route}/index.html`)]) {
          this.emitFile({ type: 'asset', fileName, source: entry.source })
        }
      },
    },
  }
}

function catalogPreload(enabled: boolean): Plugin {
  return {
    name: 'public-catalog-preload',
    transformIndexHtml: html => enabled ? html.replace('<html ', '<html data-public-catalog ') : html,
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const project = env.VITE_SUPABASE_URL?.trim()
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  let anon = false
  if (key) {
    try { anon = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'anon' } catch { /* A publishable key is not a JWT. */ }
  }
  if (Boolean(project) !== Boolean(key) || (key && !key.startsWith('sb_publishable_') && !anon)) {
    throw new Error('请同时设置 Supabase 项目网址与可公开的 publishable 或 anon 密钥。')
  }
  if (project) {
    const url = new URL(project)
    const loopback = ['localhost','127.0.0.1','[::1]'].includes(url.hostname)
    if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) || url.username || url.password || url.search || url.hash) {
      throw new Error('Supabase 项目网址无效。')
    }
  }
  return {
    build: { rollupOptions: { input: ['index.html','admin/index.html','gallery/index.html'] } },
    base: mode === 'production' ? '/Childhood-in-Light/' : '/',
    plugins: [react(), catalogPreload(Boolean(env.VITE_PUBLIC_ARCHIVE_URL?.trim())), pagesRouteEntries()],
  }
})
