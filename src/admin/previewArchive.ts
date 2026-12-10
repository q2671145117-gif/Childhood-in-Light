import { createArchive, type Album, type ArchiveData, type Child, type Photo } from '../data'
import { publicChapters, type HomeChapter } from '../data/chapters'
import { buildJourney } from '../motion/journey'
import type { CmsItem } from './client'
import { privateStorage } from './privateStorage'

/** Assemble the same six shots as the public renderer, then sign only media those shots need. */
export async function previewArchive(items: CmsItem[], edit: HomeChapter): Promise<ArchiveData> {
  const active = items.filter(row => !row.deleted_at)
  const rows = active.filter(row => row.kind === 'photo' && row.media_key)
  if (!rows.length) throw new Error('请先上传一张照片，再预览首页。')
  const chapters = [...active.filter(row => row.kind === 'chapter' && row.id !== edit.id)
    .map(row => ({...row.data, visibility:undefined, id: row.id})), edit]
  const albums: Album[] = active.filter(row => row.kind === 'album').map(({id,data:d}) =>
    ({id, date:id, title:d.title || id, coverId:d.coverId || '', story:d.story || '', homeStory:d.homeStory === true}))
  const children: Child[] = active.filter(row => row.kind === 'child').map(({id,data:d}) =>
    ({id, name:d.name || '', coverId:d.coverId || '', wish:d.wish || '', letter:'', entries:[], homeStory:d.homeStory === true}))
  const photos: Photo[] = rows.map(({id,data:d}) => ({
    id, src:'', width:d.width, height:d.height, takenAt:d.takenAt, albumId:d.takenAt,
    photographerType:d.photographerType || 'teacher', photographerId:d.photographerId || '', photographerLabel:d.photographerLabel,
    subjectIds:Array.isArray(d.subjectIds) ? d.subjectIds : [], theme:d.theme || '',
    featured:d.featured === true, home:d.home === true, homeRank:d.homeRank, homePerspective:d.homePerspective === true,
    title:d.title || '未命名作品', story:d.story || '', alt:d.alt || d.title || '摄影作品',
  }))
  const chapterList = publicChapters(chapters, new Set(photos.map(p => p.id)), new Set(albums.map(a => a.id)), new Set(children.map(c => c.id)))
  const futurePhotoId = active.find(row => row.kind === 'settings' && row.id === 'site')?.data.futurePhotoId
  const beats = buildJourney(createArchive({photos,albums,children,chapters:chapterList,futurePhotoId}))
  const shown = new Set(beats.flatMap(beat => [beat.image.id, beat.echo.id, beat.foreground?.id]))
  const keys = new Map(rows.filter(row => shown.has(row.id)).map(row => [row.id, row.media_key!]))
  const variants = ['display','ambient','focus'] as const
  const paths = [...keys.values()].flatMap(key => variants.map(variant => key + '/' + variant + '.webp'))
  const signed = await privateStorage.createSignedUrls(paths, 300)
  if (signed.error || !signed.data || signed.data.some(object => !object.path || !object.signedUrl)) {
    throw new Error('读取私密预览图失败，请检查登录状态及素材是否完整。')
  }
  const links = new Map(signed.data.map(object => [object.path,object.signedUrl!]))
  const displayed = photos.filter(photo => keys.has(photo.id)).map(photo => {
    const key = keys.get(photo.id)
    return {...photo,src:links.get(key + '/display.webp')!,focusSrc:links.get(key + '/focus.webp'),ambientSrc:links.get(key + '/ambient.webp')}
  })
  const usedDates = new Set(displayed.map(photo => photo.takenAt))
  const usedAuthors = new Set(displayed.filter(photo => photo.photographerType === 'child').map(photo => photo.photographerId))
  return {
    photos:displayed, albums:albums.filter(a => usedDates.has(a.id)), children:children.filter(c => usedAuthors.has(c.id)),
    chapters:beats.map(beat => ({
      id:beat.id as HomeChapter['id'], title:beat.title, line:beat.line, href:beat.customAction || beat.id !== 'opening' ? beat.href : undefined,
      action:beat.customAction || beat.id !== 'opening' ? beat.action : undefined, mood:beat.mood, imageId:beat.image.id, echoId:beat.echo.id,
      foregroundId:beat.foreground?.id, caption:beat.caption, echoCaption:beat.echoCaption, foregroundCaption:beat.foregroundCaption,
    })),
  }
}
