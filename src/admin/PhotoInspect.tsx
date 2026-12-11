import { useEffect, useState } from 'react'
import type { CmsItem } from './client'
import { privateStorage } from './privateStorage'
import { ContentDialog } from './ContentDialog'
import { labelOf } from './contentActions'

export default function PhotoInspect({
  photo,
  close,
  edit,
}: {
  photo: CmsItem
  close: () => void
  edit: () => void
}) {
  const [image, setImage] = useState(''),
    [error, setError] = useState(''),
    [zoom, setZoom] = useState(false)
  useEffect(() => {
    let active = true
    void privateStorage
      .download(photo.media_key + '/display.webp')
      .then(({ data, error }) => {
        if (!active) return
        if (error || !data) {
          setError('无法读取私有原幅，请关闭后重试。')
          return
        }
        url = URL.createObjectURL(data)
        setImage(url)
      })
      .catch(() => {
        if (active) setError('无法连接私有媒体库。')
      })
    let url = ''
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [photo.media_key])
  return (
    <ContentDialog title={labelOf(photo)} close={close}>
      <div className={'cms-inspect' + (zoom ? ' zoom' : '')}>
        {image ? (
          <img alt={photo.data.alt || labelOf(photo)} src={image} onDoubleClick={() => setZoom(!zoom)} />
        ) : (
          <p role="status">{error || '正在读取完整影像…'}</p>
        )}
      </div>
      <footer>
        <span>
          {photo.data.takenAt} · {photo.data.width} × {photo.data.height}
        </span>
        <button disabled={!image} onClick={() => setZoom(!zoom)}>
          {zoom ? '适应窗口' : '原尺寸'}
        </button>
        <button onClick={edit}>编辑照片</button>
      </footer>
    </ContentDialog>
  )
}
