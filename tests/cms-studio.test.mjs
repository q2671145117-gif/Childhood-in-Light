import test from 'node:test'
import assert from 'node:assert/strict'
import { bookFrom, checkCuration, equal, restoreUnchangedChapter, uses } from '../src/admin/studio/model.ts'
import { createArchive } from '../src/data/index.ts'
import { photosForRelease, releasePhotos } from '../src/admin/studio/release.ts'
import { applyGlobalStyle, chapterStyle, setChapterStyle } from '../src/admin/studio/homeStyleModel.ts'
import { homeStyle } from '../src/data/chapters.ts'

test('输入后清空默认文字不会新建待发布章节，删除已保存的文案仍须写入', () => {
  const initial = { id: 'opening' }
  const cleared = { id: 'opening', version: 2, title: '' }
  assert.equal(restoreUnchangedChapter(cleared, initial), initial)
  assert.equal(restoreUnchangedChapter(cleared, { ...initial, title: '光' }), cleared)
  const moved = { ...cleared, layers: { main: { desktop: { x: 1 } } } }
  assert.equal(restoreUnchangedChapter(moved, initial), moved)
})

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

test('同步指定首页样式时清除同名覆盖并保留其他样式和章节草稿', () => {
  const book = bookFrom([
    {
      kind: 'chapter', id: 'opening',
      data: { title: '未发布文案', imageId: 'draft-photo', layers: { main: { desktop: { x: 9 } } }, mood: { background: '#213c40' } },
    },
    {
      kind: 'chapter', id: 'future',
      data: { useOwnStyle: true, mood: { background: '#514946', blob1: '#aa794c' }, environment: { grain: 0.1 } },
    },
  ])
  const before = structuredClone(book)
  const draft = setChapterStyle(
    { mood: { background: '#506477' }, environment: { intensity: 0.5 } },
    'little-view',
    { useOwnStyle: true, mood: { background: '#447ab4' }, environment: { blur: 0.8 } },
  )

  assert.equal(chapterStyle(draft, book.opening).useOwnStyle, false)
  const selective = homeStyle(applyGlobalStyle(draft, book, 'background'))
  assert.deepEqual(selective, {
    mood: draft.mood,
    environment: draft.environment,
    overrides: {
      opening: { useOwnStyle: false },
      'little-view': { useOwnStyle: true, environment: { blur: 0.8 } },
      future: { useOwnStyle: true, mood: { blob1: '#aa794c' }, environment: { grain: 0.1 } },
    },
  })
  const all = homeStyle(applyGlobalStyle(selective, book, 'all'))
  assert.ok(Object.values(all.overrides).every((override) => equal(override, { useOwnStyle: false })))
  assert.deepEqual(book, before)
})
