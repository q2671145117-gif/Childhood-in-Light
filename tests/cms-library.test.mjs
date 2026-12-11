import test from 'node:test'
import assert from 'node:assert/strict'
import { readNicknames, relatesTo, selectRecord } from '../src/admin/libraryModel.ts'

test('表格导入只提取指定昵称列，并跳过现有昵称、重复及空行', () => {
  assert.deepEqual(
    readNicknames(
      '\uFEFF编号,昵称,其他\r\n1,"小,鹿",只在本机\r\n2,晨星,忽略\r\n3,小鱼,忽略\r\n4,小鱼,忽略',
      ['晨星'],
    ),
    { names: ['小,鹿', '小鱼'], skipped: 2 },
  )
  assert.deepEqual(readNicknames('昵称\t编号\n小桔\tA', ['山竹']), { names: ['小桔'], skipped: 0 })
  assert.throws(() => readNicknames('其他,字段\nA,B', []), /昵称/)
  assert.throws(() => readNicknames('"未闭合', []), /引号/)
})

test('选择区间沿排序顺序跨页，支持反向区间及追加选择', () => {
  const keys = ['p3', 'p1', 'p2', 'p0']
  assert.deepEqual([...selectRecord(keys, new Set(['p3']), 'p1', 'p0', false, true)], ['p1', 'p2', 'p0'])
  assert.deepEqual([...selectRecord(keys, new Set(['p3']), 'p2', 'p1', true, true)], ['p3', 'p1', 'p2'])
  assert.deepEqual([...selectRecord(keys, new Set(['p3', 'p1']), 'p3', undefined, true, false)], ['p1'])
})

test('摄影者、出镜、创作者分别参与人物筛选；教师署名不关联同名孩子', () => {
  for (const data of [
    { photographerType: 'child', photographerId: 'a' },
    { subjectIds: ['a', 'b'] },
    { creatorId: 'a' },
  ]) {
    assert.equal(relatesTo({ kind: 'photo', data }, 'a'), true)
  }
  assert.equal(
    relatesTo({ kind: 'photo', data: { photographerType: 'teacher', photographerId: 'a' } }, 'a'),
    false,
  )
})
