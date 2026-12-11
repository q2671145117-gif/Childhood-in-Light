import test from 'node:test'
import assert from 'node:assert/strict'
import { bookFrom, checkCuration, equal, uses } from '../src/admin/studio/model.ts'
import { createArchive } from '../src/data/index.ts'
import { photosForRelease, releasePhotos } from '../src/admin/studio/release.ts'

test('策展草稿与普通发布照片分离，重复使用只计明确选择的图位', () => {
  const photo = {
    kind: 'photo',
    id: 'fixture-photo',
    consented: true,
    status: 'published',
    published_at: '2026-11-01',
    data: {},
  }
  const book = bookFrom([photo])
  assert.equal(Object.keys(book).length, 6)
  assert.equal(uses(book).size, 0)
  book.opening.imageId = photo.id
  book.future.echoId = photo.id
  assert.deepEqual(uses(book).get(photo.id), [
    { chapter: 'opening', slot: 'main' },
    { chapter: 'future', slot: 'echo' },
  ])
  const checks = checkCuration(book, [photo], ['opening'])
  assert.equal(checks.length, 1)
  assert.equal(checks[0].blocking, false)
  assert.match(checks[0].text, /序章·主图、写给未来·副图/)
  assert.ok(!checkCuration(book, [{ ...photo, status: 'draft' }], ['future']).some((i) => i.blocking))
  assert.ok(
    checkCuration(book, [{ ...photo, deleted_at: '2026-12-11' }], ['opening']).some((i) => i.blocking),
  )
})

test('首次发布默认仅首页，已有线上版本默认沿用并提交它的版本戳', () => {
  const plan = {
    errors: [],
    photos: [
      { id: 'new', status: 'needs_publish', version: 'draft-1', canPublishCatalog: true },
      { id: 'old', status: 'live', hasDraft: true, version: 'draft-2', liveVersion: 'published-1' },
      { id: 'protected', status: 'private', version: 'draft-3', canPublishDraft: false },
    ],
  }
  assert.deepEqual(releasePhotos(plan, {}), [
    { id: 'new', expected_updated_at: 'draft-1', scope: 'home' },
    { id: 'old', reuse_live_version: 'published-1' },
  ])
  assert.deepEqual(releasePhotos(plan, { old: 'catalog', protected: 'catalog' }), [
    { id: 'new', expected_updated_at: 'draft-1', scope: 'home' },
    { id: 'old', expected_updated_at: 'draft-2', scope: 'catalog' },
  ])
  const restricted = {
    errors: [],
    photos: [{ ...plan.photos[0], canPublishCatalog: false }],
  }
  assert.deepEqual(releasePhotos(restricted, { new: 'catalog' }), [
    { id: 'new', expected_updated_at: 'draft-1', scope: 'home' },
  ])
})

test('审核构图可沿用仅首页的线上图源，档案索引仍只接收完整照片记录', () => {
  const draft = {
    photos: [
      { id: 'sample', takenAt: '2026-12-11', src: 'blob:draft', subjectIds: [] },
      { id: 'other', takenAt: '2026-12-10', src: 'blob:other', subjectIds: [] },
    ],
    albums: [],
    children: [],
  }
  const live = {
    photos: [],
    homePhotos: [{ id: 'sample', width: 600, height: 400, src: '/authorized.webp' }],
    albums: [],
    children: [],
  }
  const plan = {
    errors: [],
    photos: [{ id: 'sample', status: 'live', scope: 'home', hasDraft: true, version: 'draft', liveVersion: 'live' }],
  }
  const preview = createArchive(photosForRelease(draft, live, plan, {}))
  assert.equal(preview.getPhoto('sample'), undefined)
  assert.equal(preview.getHomePhoto('sample')?.src, '/authorized.webp')
  assert.equal(preview.getPhoto('other')?.src, 'blob:other')
})
test('草稿版本核对忽略对象键序和未设置项，保留设备构图区别', () => {
  assert.equal(
    equal(
      { layers: { main: { desktop: { x: 2, y: 3 } } }, title: undefined },
      { layers: { main: { desktop: { y: 3, x: 2 } } } },
    ),
    true,
  )
  assert.equal(
    equal({ layers: { main: { desktop: { x: 1 } } } }, { layers: { main: { mobile: { x: 1 } } } }),
    false,
  )
})
