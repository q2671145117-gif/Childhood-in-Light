import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mockArchive } from '../src/data/mock.ts'
import { createArchive } from '../src/data/index.ts'
import { findDocuments, searchDocuments, searchTerms } from '../src/data/find.ts'
import { publicArchive } from '../src/data/publication.ts'

const now = Date.parse('2026-12-10T12:00:00+08:00')
const [publicDay] = mockArchive.albums
const reference = mockArchive.photos.find(photo => photo.albumId === publicDay.id)

test('仅公开、已发布的内容进入公开档案，移除未授权的身份关联与增长手记', () => {
  const visible = { ...mockArchive.children[0], entries: [
    { date: '2025-06-01', text: '公开示例' },
    { date: '2025-06-01', text: '私密示例', visibility: 'private' },
    { date: '2025-06-01', text: '暂缓开放', publishedAt: '2026-12-11T00:00:00+08:00' },
  ] }
  const unlisted = { ...visible, id: 'unlisted', name: '未授权示例', searchable: false }
  const hidden = { ...publicDay, id: 'private-album', visibility: 'private' }
  const input = {
    albums: [{ ...publicDay, coverId: 'secret-shot' }, hidden], children: [visible, unlisted],
    photos: [
      { ...reference, id: 'secret-shot', visibility: 'private' },
      { ...reference, id: 'draft-shot', visibility: 'draft' },
      { ...reference, id: 'embargo', publishedAt: '2026-12-11T00:00:00+08:00' },
      { ...reference, id: 'private-day', albumId: 'private-album' },
      { ...reference, id: 'incorrect-day', takenAt: '2025-07-01' },
      { ...reference, id: 'unsafe-image', src: 'javascript:alert(1)' },
      { ...reference, id: 'test-public', photographerType: 'child', photographerId: 'unlisted', creatorId: 'unlisted',
        subjectIds: [visible.id, unlisted.id], srcSet: '/public.webp 400w, //host/secret.webp 900w', privateField: '去除额外字段', downloadAllowed: false },
    ],
    futurePhotoId: 'secret-shot',
  }
  const clean = publicArchive(input, now)
  assert.equal(clean.albums[0].coverId, 'test-public')
  assert.deepEqual(clean.photos.map(photo => photo.id), ['test-public'])
  assert.deepEqual(clean.photos[0].subjectIds, [visible.id])
  assert.equal(clean.photos[0].photographerId, '')
  assert.equal('privateField' in clean.photos[0], false)
  assert.equal(clean.photos[0].creatorId, undefined)
  assert.equal(clean.photos[0].srcSet, '/public.webp 400w')
  assert.equal(clean.photos[0].downloadAllowed, false)
  assert.equal(clean.futurePhotoId, undefined)
  assert.deepEqual(clean.children.map(child => child.id), [visible.id])
  assert.deepEqual(clean.children[0].entries.map(entry => entry.text), ['公开示例'])
})

test('搜索以实拍日、主题、活动、公开昵称分类，补传的照片仍留在拍摄日', () => {
  const clean = publicArchive(mockArchive, now)
  const archive = createArchive(clean)
  const index = searchDocuments({ ...archive, authorName: archive.photographerName })
  assert.deepEqual(searchTerms('2025年6月1日　ＡＢ'), ['2025-06-01', 'ab'])
  assert.ok(findDocuments(index.photos, searchTerms('2025年6月1日 奔跑')).some(photo => photo.id === 'pinwheel'))
  assert.ok(findDocuments(index.albums, searchTerms('春水上')).some(album => album.id === '2025-04-19'))
  assert.ok(findDocuments(index.children, searchTerms('小满'), '2025-02-01', '2025-02-28').some(child => child.id === 'xiaoman'))
  assert.equal(findDocuments(index.photos, searchTerms('把光'), '2026-12-10', '2026-12-10').length, 0)
  assert.equal(archive.getPhoto('prism')?.publishedAt?.slice(0, 10), '2026-12-10')
  assert.ok(archive.photosForAlbum('2025-06-01').some(photo => photo.id === 'prism'))
})
