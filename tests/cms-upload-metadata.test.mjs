import assert from 'node:assert/strict'
import test from 'node:test'
import {
  batchMetadataPatch,
  blankUpload,
  metadataForPhoto,
  readPresets,
  uploadSettingsFromPhoto,
} from '../src/admin/uploadMetadata.ts'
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

test('后续批量修改只合并明确修改的字段，修改来源无需儿童身份，并保留 EXIF 日期', () => {
  const previous = {
    ...blankUpload,
    date: '2026-01-01',
    overrideDate: false,
    photographerLabel: '周老师',
  }
  const takenAt = '2026-01-02'
  const row = {
    ...metadataForPhoto(previous, takenAt, 21),
    takenAt,
    featured: true,
    story: '另一个编辑器的故事',
  }
  const values = {
    ...previous,
    date: '2026-02-01',
    photographerType: 'child',
    activity: '春游',
    themes: '花朵',
    category: '其他预设',
  }
  const result = batchMetadataPatch(
    row,
    previous,
    values,
    ['photographerType', 'date', 'activity', 'themes'],
    takenAt,
    takenAt,
    21,
  )
  assert.deepEqual(result.conflicts, [])
  assert.deepEqual(result.patch, {
    photographerType: 'child',
    photographerLabel: '',
    activity: '春游',
    theme: '花朵',
    themes: ['花朵'],
    title: '春游 · 2026-01-02 · 21',
  })
  assert.equal(result.takenAt, takenAt)
  assert.equal(result.settings.category, previous.category)
  const forced = batchMetadataPatch(
    row,
    previous,
    { ...values, overrideDate: true },
    ['overrideDate', 'date'],
    takenAt,
    takenAt,
    21,
  )
  assert.equal(forced.patch.takenAt, values.date)
  assert.equal(forced.patch.title, '2026-02-01 · 21')
})

test('修订恢复的照片保留原标题，目标字段被其他编辑器修改时提示冲突', () => {
  const row = {
    takenAt: '2026-04-20',
    title: '我画的云',
    activity: '绘画课',
    photographerType: 'child',
    themes: ['云'],
  }
  const previous = uploadSettingsFromPhoto(row, row.takenAt, false)
  const values = { ...previous, activity: '写生课' }
  const result = batchMetadataPatch(
    row,
    previous,
    values,
    ['activity'],
    row.takenAt,
    undefined,
    1,
    row,
  )
  assert.deepEqual(result.patch, { activity: '写生课' })
  const conflict = batchMetadataPatch(
    { ...row, activity: '其他编辑器' },
    previous,
    values,
    ['activity'],
    row.takenAt,
    undefined,
    1,
    row,
  )
  assert.deepEqual(conflict.conflicts, ['activity'])
  assert.deepEqual(conflict.patch, {})
})

test('新上传照片手填的日期样式标题也不会被批量编辑覆盖', () => {
  const previous = { ...blankUpload, date: '2026-04-20', overrideDate: false }
  const metadata = metadataForPhoto(previous, previous.date, 3)
  const row = { ...metadata, captionIndex: 3, takenAt: previous.date }
  const next = batchMetadataPatch(row, previous, { ...previous, activity: '写生课' },
    ['activity'], previous.date, undefined, 3)
  assert.deepEqual(next.patch, { activity: '写生课' })
})
