import { createRoot } from 'react-dom/client'
import { lazy, Suspense } from 'react'
import Admin from './Admin'
import './admin.css'

const preview = new URLSearchParams(location.search).has('draftPreview') && window.parent !== window
const DraftPreview = lazy(() => import('./DraftPreview'))
createRoot(document.getElementById('admin-root')!).render(
  preview ? (
    <Suspense fallback={<p>正在打开预览…</p>}>
      <DraftPreview />
    </Suspense>
  ) : (
    <Admin />
  ),
)
