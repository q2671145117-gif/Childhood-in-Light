import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { CmsItem } from './client'
import { privateStorage } from './privateStorage'
import { ContentDialog } from './ContentDialog'
import { labelOf } from './contentActions'

export default function PhotoInspect({
  photo,
  photos = [photo],
  close,
  edit,
}: {
  photo: CmsItem
  photos?: CmsItem[]
  close: () => void
  edit?: (current: CmsItem) => void
}) {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      photos.findIndex((item) => item.id === photo.id),
    ),
  )
  const current = photos[index] ?? photo
  const [image, setImage] = useState<{ key: string | null; url: string }>(),
    [error, setError] = useState(''),
    [zoom, setZoom] = useState(false)
  const url = image?.key === current.media_key ? image?.url : undefined
  useEffect(() => {
    let active = true
    let src = ''
    setZoom(false)
    setError('')
    void privateStorage
      .download(current.media_key + '/display.webp')
      .then(({ data, error }) => {
        if (!active) return
        if (error || !data) {
          setError('无法读取私有原幅，请关闭后重试。')
          return
        }
        src = URL.createObjectURL(data)
        setImage({ key: current.media_key, url: src })
      })
      .catch(() => {
        if (active) setError('无法连接私有媒体库。')
      })
    return () => {
      active = false
      if (src) URL.revokeObjectURL(src)
    }
  }, [current.media_key])
  useEffect(() => {
    function navigate(event: KeyboardEvent) {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      if (event.altKey || event.ctrlKey || event.metaKey || zoom) return
      event.preventDefault()
      const delta = event.key === 'ArrowLeft' ? -1 : 1
      setIndex((previous) => Math.max(0, Math.min(previous + delta, photos.length - 1)))
    }
    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  }, [photos.length, zoom])
  return (
    <ContentDialog title={labelOf(current)} close={close}>
      <div className={'cms-inspect' + (zoom ? ' zoom' : '')} key={current.id}>
        {url ? (
          <img
            alt={current.data.alt || labelOf(current)}
            src={url}
            onDoubleClick={() => setZoom(!zoom)}
          />
        ) : (
          <p role="status">{error || '正在读取完整影像…'}</p>
        )}
      </div>
      <footer>
        <span>
          {current.data.takenAt} · {current.data.width} × {current.data.height}
        </span>
        {photos.length > 1 && (
          <div className="cms-inspect-switch">
            <button aria-label="上一张" disabled={index === 0} onClick={() => setIndex(index - 1)}>
              <ChevronLeft size={17} aria-hidden="true" />
            </button>
            <small aria-live="polite">
              {index + 1} / {photos.length}
            </small>
            <button
              aria-label="下一张"
              disabled={index + 1 >= photos.length}
              onClick={() => setIndex(index + 1)}
            >
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>
        )}
        <button disabled={!url} onClick={() => setZoom(!zoom)}>
          {zoom ? '适应窗口' : '原尺寸'}
        </button>
        {edit && <button onClick={() => edit(current)}>编辑照片</button>}
      </footer>
    </ContentDialog>
  )
}
