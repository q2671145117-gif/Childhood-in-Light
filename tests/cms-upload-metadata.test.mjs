import assert from 'node:assert/strict'
import test from 'node:test'
import { blankUpload, metadataForPhoto, readPresets } from '../src/admin/uploadMetadata.ts'
import { photoTitle } from '../supabase/functions/_shared/photoTitle.ts'

test('批量导入按实际拍摄日命名，并分别保存出镜人、影像作者、分类和主题', () => {
  const meta = metadataForPhoto(
    {
      ...blankUpload,
      activity: '  户外游戏 ',
      themes: '叶子、雨滴，叶子',
      photographerType: 'child',
      photographerId: 'artist',
      photographerLabel: '不可沿用的老师署名',
      subjectIds: ['one', 'two', 'one'],
    },
    '2025-05-14',
    3,
  )
  assert.equal(meta.title, '户外游戏 · 2025-05-14 · 03')
  assert.deepEqual(meta.subjectIds, ['one', 'two'])
  assert.deepEqual(meta.themes, ['叶子', '雨滴'])
  assert.equal(meta.photographerId, 'artist')
  assert.equal(meta.photographerLabel, '')
  assert.ok(!('creatorId' in meta) && !('story' in meta) && !('home' in meta))
  assert.equal(
    metadataForPhoto({ ...blankUpload, photographerId: 'old-child' }, '2025-05-14').photographerId,
    '',
  )
})

test('预设按允许字段读取，导入锁定拍摄日与公开授权均需本批指定', () => {
  const presets = readPresets([
    {
      id: 'example',
      name: '自定义预设',
      fields: { ...blankUpload, overrideDate: true, date: '1999-01-02', consented: true },
    },
  ])
  assert.deepEqual(presets[0].fields, blankUpload)
  assert.equal(photoTitle('未命名作品', '春日', '2025-03-01'), '春日 · 2025-03-01')
  assert.equal(photoTitle('晴天', '', '2025-03-01'), '晴天')
  assert.equal(photoTitle('  ', '', '2025-03-01'), '2025-03-01')
})
