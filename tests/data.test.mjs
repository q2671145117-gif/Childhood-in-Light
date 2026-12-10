import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  albums, children, createArchive, getChild, getPhoto, mockRepository, photos, photosByChild,
  photosForAlbum, photosForChild, photographerName, recentAlbums, themes,
} from '../src/data/index.ts'

test('规范照片、相册和昵称 ID 唯一，封面与具体拍摄日对应', () => {
  for (const collection of [photos, albums, children]) {
    assert.equal(new Set(collection.map(item => item.id)).size, collection.length)
  }
  for (const album of albums) {
    assert.equal(getPhoto(album.coverId)?.albumId, album.id)
    assert.ok(photosForAlbum(album.id).every(photo => photo.takenAt === album.date))
  }
  for (const photo of photos) {
    assert.equal(albums.find(album => album.id === photo.albumId)?.date, photo.takenAt)
    assert.ok(photo.src && photo.alt && photo.title && photo.story)
    for (const id of photo.subjectIds) assert.ok(getChild(id))
    if (photo.creatorId) assert.ok(getChild(photo.creatorId))
    if (photo.photographerType === 'child') assert.ok(getChild(photo.photographerId))
  }
  for (const child of children) assert.ok(getPhoto(child.coverId)?.subjectIds.includes(child.id))
})

test('小创作的作者、拍照片的人和出镜人物可分别追溯', () => {
  const drawing = getPhoto('painting')
  assert.equal(photographerName(drawing), '周老师')
  assert.ok(getChild(drawing.creatorId))
  assert.ok(!photosByChild(drawing.creatorId).includes(drawing))
  assert.ok(!photosForChild(drawing.creatorId).includes(drawing))
  const friends = getPhoto('friends')
  assert.ok(friends.subjectIds.length >= 2)
  for (const id of friends.subjectIds) assert.ok(photosForChild(id).includes(friends))
})

test('两种拍摄来源的集合互斥并完整覆盖相册，老师的精选覆盖六个分类', () => {
  for (const album of albums) {
    const teacher = photosForAlbum(album.id, 'teacher')
    const child = photosForAlbum(album.id, 'child')
    assert.ok(teacher.length && child.length)
    assert.ok(teacher.every(photo => photo.photographerType === 'teacher'))
    assert.ok(child.every(photo => photo.photographerType === 'child'))
    assert.equal(teacher.length + child.length, photosForAlbum(album.id).length)
  }
  for (const theme of themes) {
    assert.ok(photos.some(photo => photo.photographerType === 'teacher' && photo.featured && photo.theme === theme))
  }
})

test('导入顺序改变时，最近三个日期相册和成长小册仍然按拍摄日期排列', async () => {
  const snapshot = await mockRepository.load()
  const archive = createArchive({ ...snapshot, photos: [...photos].reverse(), albums: [...albums].reverse() })
  assert.deepEqual(archive.recentAlbums().map(album => album.date), [...albums.map(album => album.date)].sort().reverse().slice(0, 3))
  assert.equal(recentAlbums().length, 3)
  for (const child of children) {
    const depicted = archive.photosForChild(child.id).map(photo => photo.takenAt)
    const authored = archive.photosByChild(child.id).map(photo => photo.takenAt)
    assert.ok(depicted.length && authored.length)
    assert.deepEqual(depicted, [...depicted].sort())
    assert.deepEqual(authored, [...authored].sort().reverse())
  }
})

test('本地示例的每个图片地址都能解析为独立的 WebP 文件', async () => {
  assert.equal(new Set(photos.map(photo => photo.src)).size, photos.length)
  for (const photo of photos) {
    const image = await readFile(new URL(`../public${photo.src}`, import.meta.url))
    assert.equal(image.toString('ascii', 0, 4), 'RIFF', photo.id)
    assert.equal(image.toString('ascii', 8, 12), 'WEBP', photo.id)
  }
})
