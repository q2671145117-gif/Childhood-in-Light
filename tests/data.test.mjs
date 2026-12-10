import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  albums, children, createArchive, getChild, getPhoto, homeExhibits, homePerspectives, mockRepository,
  photos, photosByChild, photosForAlbum, photosForChild, photographerName, recentAlbums,
  teacherGroups, teacherPhotos, themes,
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
    if (photo.originalSrc) {
      assert.notEqual(photo.originalSrc, photo.src)
      const original = await readFile(new URL(`../public${photo.originalSrc}`, import.meta.url))
      assert.equal(original.toString('ascii', 8, 12), 'WEBP', photo.originalSrc)
    }
    for (const path of [photo.ambientSrc, photo.focusSrc]) {
      if (!path) continue
      assert.notEqual(path, photo.src)
      const atmosphere = await readFile(new URL(`../public${path}`, import.meta.url))
      assert.equal(atmosphere.toString('ascii', 8, 12), 'WEBP', path)
      assert.ok(atmosphere.length < image.length, path)
    }
    for (const candidate of photo.srcSet?.split(', ') ?? []) {
      const [path, width] = candidate.split(' ')
      assert.match(width, /^\d+w$/)
      const derivative = await readFile(new URL(`../public${path}`, import.meta.url))
      assert.equal(derivative.toString('ascii', 8, 12), 'WEBP', path)
    }
  }
})

test('老师作品可按五类检索，手工创作者与摄影者分开', () => {
  assert.deepEqual(teacherPhotos(), photos.filter(photo => photo.photographerType === 'teacher'))
  for (const { id } of teacherGroups) {
    const collection = teacherPhotos(id)
    assert.ok(collection.length, id)
    assert.ok(collection.every(photo => photo.teacherGroup === id && photo.photographerType === 'teacher'))
  }
  const [handcraft] = teacherPhotos('handcraft')
  assert.equal(photographerName(handcraft), '周老师')
  assert.ok(getChild(handcraft.creatorId))
  assert.ok(!photosByChild(handcraft.creatorId).includes(handcraft))
  assert.ok(!photosForChild(handcraft.creatorId).includes(handcraft))
})

test('首页展品支持加入新记录，并为未选择首页展品的旧数据提供后备结果', () => {
  const [first] = homeExhibits(1)
  const future = { ...first, id: 'new-photo', homeRank: 0, srcSet: undefined, ambientSrc: undefined, focusSrc: undefined }
  const archive = createArchive({ albums, children, photos: [...photos].reverse().concat(future) })
  assert.deepEqual(archive.homeExhibits(2).map(photo => photo.id), [future.id, first.id])
  assert.equal(archive.homeExhibits(1)[0].srcSet, undefined)
  assert.equal(archive.homeExhibits(1)[0].ambientSrc, undefined)
  assert.equal(archive.homeExhibits(1)[0].focusSrc, undefined)
  const legacy = { ...first, home: false, homeRank: undefined, srcSet: undefined }
  const unfeatured = { ...legacy, id: 'old-photo', featured: false }
  assert.deepEqual(createArchive({ albums, children, photos: [unfeatured, legacy] }).homeExhibits(), [legacy])
  assert.deepEqual(createArchive({ albums, children, photos: [unfeatured] }).homeExhibits(), [unfeatured])
  assert.deepEqual(createArchive({ albums, children, photos: [] }).homeExhibits(), [])
})

test('首页两种视角优先选择指定相册数据，并始终来自同一天', () => {
  const preferred = homePerspectives()
  assert.ok(preferred.album.homeStory)
  assert.equal(preferred.teacher.id, 'stream')
  assert.equal(preferred.child.id, 'boat')
  const remaining = photos.filter(photo => photo.albumId !== preferred.album.id || photo.photographerType !== 'child')
  const fallback = createArchive({ albums, children, photos: remaining }).homePerspectives()
  assert.ok(fallback && fallback.album.id !== preferred.album.id)
  assert.equal(fallback.teacher.albumId, fallback.child.albumId)
  assert.equal(fallback.teacher.takenAt, fallback.album.date)
  assert.equal(fallback.child.takenAt, fallback.album.date)
  assert.equal(createArchive({ albums, children, photos: [preferred.teacher, fallback.child] }).homePerspectives(), undefined)
})

test('照片可保留高清原图、响应式图源和带海报字幕的纪实视频', () => {
  const original = getPhoto('hero')
  const future = {
    ...original,
    originalSrc: '/media/original.webp',
    srcSet: '/media/640.webp 640w, /media/1280.webp 1280w',
    video: {
      src: '/media/documentary.mp4', poster: '/media/poster.webp', label: '当日影像',
      captions: { src: '/media/captions.vtt', srcLang: 'zh-CN', label: '中文字幕' },
    },
  }
  const archive = createArchive({ albums, children, photos: photos.map(photo => photo.id === original.id ? future : photo) })
  assert.deepEqual(archive.getPhoto(future.id), future)
  assert.deepEqual(archive.photosForAlbum(future.albumId).find(photo => photo.id === future.id)?.video, future.video)
  assert.equal(archive.getPhoto('boat').originalSrc, undefined)
  assert.equal(archive.getPhoto('boat').video, undefined)
})
