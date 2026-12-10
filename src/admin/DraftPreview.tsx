import { useEffect, useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { setPublicArchive, type ArchiveData } from '../data'
import '../style.css'

/** Isolated, in-memory rendering. The iframe never retrieves a draft from a public URL. */
export default function DraftPreview() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const token = new URLSearchParams(location.search).get('draftPreview')
    if (!token || window.parent === window) return
    document.documentElement.dataset.draftPreview = 'true'
    const receive = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== location.origin || event.data?.type !== 'cms:draft' || event.data.token !== token) return
      const draft: ArchiveData = event.data.archive
      if (!draft || !Array.isArray(draft.photos) || !Array.isArray(draft.albums) || !Array.isArray(draft.children)) return
      setPublicArchive(draft)
      if (event.data.chapter === 'opening' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        document.documentElement.dataset.filmOpening = 'waiting'
      }
      setReady(true)
      const chapter = event.data.chapter
      if (chapter !== 'opening') {
        requestAnimationFrame(() => requestAnimationFrame(() => {
          document.getElementById(chapter)?.scrollIntoView({behavior:'instant'})
        }))
      }
      clearInterval(heartbeat)
    }
    const hello = () => window.parent.postMessage({type:'cms:preview-ready',token},location.origin)
    const heartbeat = window.setInterval(hello,600)
    window.addEventListener('message',receive)
    hello()
    return () => {
      clearInterval(heartbeat)
      window.removeEventListener('message',receive)
      delete document.documentElement.dataset.draftPreview
      setPublicArchive({photos:[],albums:[],children:[]})
    }
  },[])
  return ready ? <MemoryRouter><App/></MemoryRouter> : <p>正在载入本次草稿预览…</p>
}
