import { Link } from 'react-router-dom'
import { getPhoto, pageSettings, publicPhotoPath } from '../data'
import { type PageKey } from '../../supabase/functions/_shared/presentation'

/** Optional curated material. A withdrawn photo simply disappears from this presentation. */
export function PagePrints({ page, cover = true }: { page: PageKey; cover?: boolean }) {
  const config = pageSettings[page]
  if (!config) return null
  const ids = [
    ...new Set([...(cover && config.coverId ? [config.coverId] : []), ...(config.featuredIds ?? [])]),
  ]
  const photos = ids.flatMap((id) => {
    const photo = getPhoto(id)
    return photo ? [photo] : []
  })
  if (!photos.length) return null
  return (
    <div className="curated-prints" aria-label="策展选片">
      {photos.map((photo) => (
        <Link
          key={photo.id}
          to={publicPhotoPath(photo.id)}
          className={cover && photo.id === config.coverId ? 'curated-cover' : undefined}
        >
          <img
            data-photo-transition={photo.id}
            src={photo.thumbSrc || photo.src}
            srcSet={photo.srcSet}
            sizes="(max-width:640px) 78vw, 30vw"
            width={photo.width}
            height={photo.height}
            loading="lazy"
            alt={photo.alt || photo.title}
          />
          <span>{photo.title}</span>
        </Link>
      ))}
    </div>
  )
}
