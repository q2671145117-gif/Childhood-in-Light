import assert from 'node:assert/strict'
import test from 'node:test'
import { editionSlots } from '../src/pages/gallery-original/editions.ts'
import { openingPhotos } from '../src/pages/gallery-art/openingPhotos.ts'

const room = Array.from({ length: 55 }, (_, i) => ({
  id: 'shot-' + i, src: 'images/' + i, takenAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
}))
test('开场优先采用本厅可用的封面和人工顺序，同一图源只使用一次', () => {
  const alias = { ...room[5], id: 'alias' }
  const selected = openingPhotos([...room, alias], { coverId: 'shot-5', featuredIds: ['another-room', 'shot-3', 'alias', 'shot-5', 'shot-2'] })
  assert.deepEqual(selected.map(photo => photo.id), ['shot-5', 'shot-3', 'shot-2'])
})
test('未编排精选时尊重作品精选标记，未标记的展厅自动覆盖本厅拍摄时段', () => {
  const featured = { ...room[8], featured: true }
  assert.deepEqual(openingPhotos([room[4], featured, room[2]]), [featured, room[4], room[2]])
  const sampled = openingPhotos(room, { coverId: 'shot-8' })
  assert.equal(sampled.length, 12)
  assert.equal(new Set(sampled.map(photo => photo.id)).size, 12)
  assert.deepEqual([sampled[0], sampled[1], sampled.at(-1)], [room[8], room.at(-1), room[0]])
  assert.deepEqual(openingPhotos([]), [])
  assert.deepEqual(openingPhotos([room[0]]), [room[0]])
})

test('原版图位绑定只重复当前展厅的已选作品，小批次与临界批次均无空位', () => {
  for (const size of [21, 42]) {
    const first = room.slice(0, size)
    const slots = editionSlots(size)
    assert.deepEqual(slots([]), [])
    assert.deepEqual(slots(first), first)
    const tail = slots([room[size]])
    assert.equal(tail.length, size)
    assert.equal(tail[0], room[size])
    assert.equal(new Set(tail).size, size)
    assert.ok(tail.slice(1).every(photo => first.includes(photo)))
    const short = editionSlots(size)(first.slice(0, 5))
    assert.equal(short.length, size)
    assert.ok(short.every((photo, i) => photo === first[i % 5]))
  }
})
