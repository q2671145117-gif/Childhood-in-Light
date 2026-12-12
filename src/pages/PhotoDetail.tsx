import { ArrowLeft, ArrowRight, Maximize2 } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { PhotoNotes } from '../components/PhotoNotes'
import { openPhotoViewer, PhotoViewer, useRestorePhotoViewer } from '../components/PhotoViewer'
import { photosForAlbum, publicPhotoPath, type Photo } from '../data'
import './photo-detail.css'

export function PhotoDetail({ photo, style }: { photo: Photo; style?: CSSProperties }) {
  const [opened, setOpened] = useState<string>()
  const [failed, setFailed] = useState(false)
  const scope = 'photo-' + photo.id
  const works = photosForAlbum(photo.albumId)
  const position = works.findIndex(work => work.id === photo.id)
  const adjacent = (step: number) => works[(position + step + works.length) % works.length]
  useRestorePhotoViewer(scope, id => {
    if (works.some(work => work.id === id)) setOpened(id)
  })

  return <article className="photo-detail" style={style} data-portrait={photo.height > photo.width || undefined}>
    {!style && photo.ambientSrc && <div className="photo-detail-air" aria-hidden="true" style={{ backgroundImage: 'url("' + photo.ambientSrc + '")' }}/>}
    <div className="photo-detail-spread">
      <figure className="photo-detail-print">
        <button type="button" aria-label={`放大查看《${photo.title}》`} aria-haspopup="dialog"
          onClick={event => openPhotoViewer(event.currentTarget, () => setOpened(photo.id), true)}>
          {failed ? <span role="status">照片暂时无法载入，点击重试原幅</span> :
            <img src={photo.src} srcSet={photo.srcSet} sizes="(max-width: 800px) 100vw, 66vw"
              width={photo.width} height={photo.height} alt={photo.alt || photo.title}
              data-photo-transition={photo.id} fetchPriority="high" onError={() => setFailed(true)}/>}
          <span className="photo-detail-expand"><Maximize2 size={15} aria-hidden="true"/>原幅欣赏</span>
        </button>
        {works.length > 1 && <nav className="photo-detail-sequence" aria-label="同日作品">
          <Link replace aria-label="上一张" to={publicPhotoPath(adjacent(-1).id)}><ArrowLeft aria-hidden="true"/></Link>
          <span aria-live="polite">{String(position + 1).padStart(2, '0')}<i>/</i>{String(works.length).padStart(2, '0')}</span>
          <Link replace aria-label="下一张" to={publicPhotoPath(adjacent(1).id)}><ArrowRight aria-hidden="true"/></Link>
        </nav>}
      </figure>
      <PhotoNotes photo={photo} standalone/>
    </div>
    {opened && works.some(work => work.id === opened) && <PhotoViewer photos={works} initialId={opened} historyScope={scope} onClose={() => {
      setOpened(undefined)
      // The original may have been retried successfully while the viewer was open.
      setFailed(false)
    }}/>}
  </article>
}
