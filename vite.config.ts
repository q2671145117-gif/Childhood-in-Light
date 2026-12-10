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
  return {
    base: mode === 'production' ? '/Childhood-in-Light/' : '/',
    plugins: [react(), catalogPreload(Boolean(env.VITE_PUBLIC_ARCHIVE_URL?.trim())), pagesRouteEntries()],
  }
})
