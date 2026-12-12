import test from 'node:test'
import assert from 'node:assert/strict'
import { mockArchive } from '../src/data/mock.ts'
import { createArchive } from '../src/data/index.ts'
import { findDocuments, searchDocuments, searchTerms } from '../src/data/find.ts'
import { filterGallery, galleryMetadata, optionsForGallery, readGalleryFilters } from '../src/pages/galleryFilters.ts'

test('同一个公开老师 ID 的不同署名可分别查找，旧 ID 链接保持原范围', () => {
  const bylines = ['甲 & 乙', '冬青', '甲 & 乙', '', '周老师']
  const photos = bylines.map((photographerLabel, i) => ({
    ...mockArchive.photos[0], id: String(i), photographerType: 'teacher', photographerId: 'teacher', photographerLabel,
  }))
  const entries = galleryMetadata(photos)
  const { photographers } = optionsForGallery(entries)
  assert.equal(photographers.length, 3)
  const byAuthor = value => {
    const query = new URLSearchParams({ photographer: value }).toString()
    return filterGallery(entries, readGalleryFilters(new URLSearchParams(query)), 'latest').map(photo => photo.id)
  }
  for (const [label, ids] of [['甲 & 乙', ['0', '2']], ['冬青', ['1']], ['周老师', ['3', '4']]]) {
    assert.deepEqual(byAuthor(photographers.find(item => item.label === label).value), ids)
  }
  assert.deepEqual(byAuthor('teacher'), photos.map(photo => photo.id))
})

test('小小摄影师仍按获准的档案 ID 筛选，未署名者没有筛选选项', () => {
  const works = mockArchive.photos.filter(photo => photo.photographerType === 'child')
  const entries = galleryMetadata([...works, { ...works[0], id: 'unsigned', photographerId: '' }])
  const { photographers } = optionsForGallery(entries)
  assert.deepEqual(new Set(photographers.map(item => item.value)), new Set(works.map(photo => photo.photographerId)))
  for (const { value } of photographers) {
    const filters = readGalleryFilters(new URLSearchParams({ photographer: value }))
    assert.deepEqual(filterGallery(entries, filters, 'latest'), works.filter(photo => photo.photographerId === value))
  }
})

test('按公开昵称和日期可查出镜、创作者和拍摄者，兼任多种角色只返回一张', () => {
  const archive = createArchive(mockArchive)
  const { photos } = searchDocuments({ ...archive, authorName: archive.photographerName })
  const results = query => findDocuments(photos, searchTerms(query)).map(item => item.id)
  assert.deepEqual(results('小满 2025年4月19日'), ['painting'])
  assert.deepEqual(results('小满 阿木'), ['friends'])
  assert.deepEqual(results('小满 花草'), ['cosmos'])
  assert.deepEqual(results('阿木 船长'), ['boat'])
  assert.deepEqual(results('周老师 画一个晴天'), ['painting'])
})

test('未授权昵称和私密档案不会通过任一角色进入搜索索引', () => {
  const children = [
    { ...mockArchive.children[0], name: '未获授权', searchable: false },
    { ...mockArchive.children[1], name: '私密昵称', visibility: 'private' },
  ]
  const archive = createArchive({ ...mockArchive, children })
  const index = searchDocuments({ ...archive, authorName: archive.photographerName })
  assert.deepEqual(index.children, [])
  assert.doesNotMatch(JSON.stringify(index.photos), /未获授权|私密昵称|xiaoman|amu/)
})
