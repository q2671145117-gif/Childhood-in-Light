import test from 'node:test'
import assert from 'node:assert/strict'
import { bookFrom, checkCuration, equal, uses } from '../src/admin/studio/model.ts'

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
  assert.ok(checkCuration(book, [{ ...photo, status: 'draft' }], ['future']).some((i) => i.blocking))
  assert.ok(
    checkCuration(book, [{ ...photo, deleted_at: '2026-12-11' }], ['opening']).some((i) => i.blocking),
  )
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
