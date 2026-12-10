import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { mockArchive } from './src/data/mock'

function pagesRouteEntries(): Plugin {
  const routes = [
    'teacher', 'young-photographers', 'albums', 'growth',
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

export default defineConfig(({ mode }) => ({
  base: mode === 'production' ? '/Childhood-in-Light/' : '/',
  plugins: [react(), pagesRouteEntries()],
}))
