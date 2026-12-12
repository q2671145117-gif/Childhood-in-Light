import { ArrowUpRight, Check, Download, Link2 } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEventHandler } from 'react'
import { Link } from 'react-router-dom'
import { archiveAlbumPath, archiveChildPath, getAlbum, getChild, photographerName, publicPhotoPath, type Photo } from '../data'
import './photo-notes.css'

type NotesProps = {
  photo: Photo
  standalone?: boolean
  replace?: boolean
  onFollow?: MouseEventHandler<HTMLAnchorElement>
}

/** Both surfaces describe the same public record. Exhibition assets have no archive links. */
export function PhotoNotes({ photo, standalone, replace, onFollow }: NotesProps) {
  const archived = !photo.exhibitionAsset && !photo.homeOnly
  const creator = photo.creatorId ? getChild(photo.creatorId) : undefined
  const subjects = photo.subjectIds.map(getChild).filter(child => child !== undefined)
  const byChild = photo.photographerType === 'child'
  const author = byChild ? getChild(photo.photographerId) : undefined
  const photographer = byChild ? author?.id : 'teacher:' + photographerName(photo).trim()
  const authorLink = photographer && (byChild ? '/young-photographers?' : '/teacher?') +
    new URLSearchParams({ photographer, view: 'grid' })
  const links = { replace, onClick: onFollow }
  const album = getAlbum(photo.albumId)
  const Heading = standalone ? 'h1' : 'h3'

  return <div className="photo-notes">
    {archived ? <div className="photo-notes-meta">
      <time dateTime={photo.takenAt}>{photo.takenAt.replaceAll('-', '.')}</time>
      {photo.theme && <span>{photo.theme}</span>}
    </div> : <div className="photo-notes-meta">{photo.homeOnly ? '首页展览素材' : '展览素材 · 合成影像'}</div>}
    <Heading>{photo.title}</Heading>
    {photo.story && <p>{photo.story}</p>}
    {archived && <>
      <dl className="photo-byline">
        <div><dt>{byChild ? '小摄影师' : '摄影者'}</dt><dd>
          {!authorLink ? '未署名' : <Link to={authorLink} {...links}>{photographerName(photo)}<ArrowUpRight/></Link>}
        </dd></div>
        {creator && <div><dt>作品创作者</dt><dd><Link to={archiveChildPath(creator.id)} {...links}>{creator.name}<ArrowUpRight/></Link></dd></div>}
        {subjects.length > 0 && <div><dt>镜头里</dt><dd>{subjects.map((child, position) => <span key={child.id}>
          {position > 0 && '、'}<Link to={archiveChildPath(child.id)} {...links}>{child.name}<ArrowUpRight/></Link>
        </span>)}</dd></div>}
        {photo.activity && photo.activity !== album?.title && <div><dt>拍摄活动</dt><dd>{photo.activity}</dd></div>}
        <div><dt>当日相册</dt><dd><Link to={archiveAlbumPath(photo.albumId)} {...links} aria-label={'查看 ' + photo.takenAt + ' 当天相册'}>
          {album?.title || photo.takenAt}<ArrowUpRight/>
        </Link></dd></div>
      </dl>
      <PhotoActions photo={photo}/>
    </>}
  </div>
}

function PhotoActions({ photo }: { photo: Photo }) {
  const [state, setState] = useState<'ready' | 'copied' | 'manual'>('ready')
  const field = useRef<HTMLInputElement>(null)
  const shareUrl = new URL(publicPhotoPath(photo.id).slice(1), new URL(import.meta.env.BASE_URL, window.location.origin))
  useEffect(() => {
    if (state !== 'copied') return
    const timer = window.setTimeout(() => setState('ready'), 2800)
    return () => window.clearTimeout(timer)
  }, [state])

  useEffect(() => {
    if (state !== 'manual') return
    field.current?.focus()
    field.current?.select()
  }, [state])

  async function copyShare() {
    try {
      await navigator.clipboard.writeText(shareUrl.href)
      setState('copied')
    } catch {
      setState('manual')
    }
  }

  return <>
    <div className="photo-info-actions">
      <button type="button" onClick={copyShare} aria-live="polite">
        {state === 'copied' ? <><Check/>已复制链接</> : <><Link2/>复制作品链接</>}
      </button>
      {photo.downloadAllowed === true && <a href={photo.downloadSrc || photo.originalSrc || photo.src} download><Download/>下载照片</a>}
    </div>
    {state === 'manual' && <label className="photo-share-field">作品链接<input ref={field} type="url" readOnly value={shareUrl.href} onFocus={event => event.target.select()}/></label>}
  </>
}
