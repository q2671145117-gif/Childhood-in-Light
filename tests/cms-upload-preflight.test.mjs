import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyImports, dateRequired } from '../src/admin/uploadPreflight.ts'

const pick = (id, fields) => ({ identity: { id }, state: 'waiting', ...fields })

test('本地去重按实际内容和选择顺序，保留第一份并允许移除后重新选择', () => {
  const checks = new Map([
    ['b', { checksum: 'aa' }],
    ['a', { checksum: 'aa', date: '2026-01-03' }],
  ])
  const [first, duplicate] = classifyImports([pick('a'), pick('b')], checks)
  assert.equal(first.detectedDate, '2026-01-03')
  assert.equal(first.state, 'waiting')
  assert.deepEqual(duplicate, { state: 'skipped', outcome: 'repeated' })
  assert.equal(classifyImports([pick('b')], checks)[0].state, 'waiting')
  assert.equal(
    classifyImports([pick('a', { checksum: 'aa', state: 'skipped' }), pick('b')], checks)[1].state,
    'waiting',
  )
})

test('队列检查不重写已处理的状态，准确区分库中、回收站、损坏和新文件', () => {
  const entries = [
    pick('a', { checksum: 'aa', state: 'saved' }),
    pick('b'),
    pick('c'),
    pick('d'),
    pick('e'),
  ]
  const checks = new Map([
    ['a', { checksum: 'aa' }],
    ['b', { checksum: 'aa' }],
    ['c', { checksum: 'cc', duplicate: { state: 'trash' } }],
    ['d', new Error('无法读取原文件')],
    ['e', { checksum: 'ee' }],
  ])
  const result = classifyImports(entries, checks)
  assert.equal(result[0], null)
  assert.equal(result[1].outcome, 'repeated')
  assert.equal(result[2].duplicate.state, 'trash')
  assert.deepEqual(result[3], { state: 'failed', message: '无法读取原文件' })
  assert.equal(result[4].state, 'waiting')
})

test('没有相机日期时在导入前提示，不以文件修改日冒充实拍日期', () => {
  assert.match(dateRequired(false, '', 7), /7 张/)
  assert.match(dateRequired(true, '', 0), /统一/)
  assert.equal(dateRequired(false, '', 0), '')
  assert.equal(dateRequired(false, '2026-06-01', 7), '')
})
