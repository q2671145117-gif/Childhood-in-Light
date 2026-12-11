import test from 'node:test'
import assert from 'node:assert/strict'
import { fullNavigation, projectPresentation } from '../supabase/functions/_shared/presentation.ts'
const photos = new Map([
  ['warm', { id: 'warm', photographerType: 'teacher' }],
  ['leaf', { id: 'leaf', photographerType: 'child' }],
])
test('页面配置导出匹配展厅且已获准的封面和精选，删除访问已撤回的引用', () => {
  const raw = {
    teacher: {
      coverId: 'leaf',
      featuredIds: ['missing', 'leaf', 'warm', 'warm'],
      mode: 'grid',
      intro: ' 夏日 ',
    },
    young: { coverId: 'leaf', title: '摘叶' },
    'private-workflow': { title: '不公开' },
  }
  const project = projectPresentation(
    raw,
    { logoId: 'warm', iconId: 'missing', secret: 'invisible' },
    photos,
  )
  assert.deepEqual(project.pageSettings.teacher, { featuredIds: ['warm'], mode: 'grid', intro: '夏日' })
  assert.equal(project.pageSettings.young.coverId, 'leaf')
  assert.deepEqual(Object.keys(project.pageSettings), ['teacher', 'young'])
  assert.deepEqual(project.siteAppearance, { logoId: 'warm' })
  assert.equal(projectPresentation(raw, { logoId: 'warm' }, new Map()).siteAppearance.logoId, undefined)
})
test('全站参数仅接受安全的样式、固定导航与适度运动范围', () => {
  const { siteAppearance: s } = projectPresentation(
    {},
    {
      font: 'url(host)',
      background: 'url(private-image)',
      ink: '#123456',
      motion: { speed: 3, distance: 0, blur: '-24px' },
      nav: [
        { key: 'unlisted', label: 'X' },
        { key: 'directory', hidden: true },
        { key: 'home', hidden: true },
        { key: 'home', label: 'duplicate' },
      ],
    },
    photos,
  )
  assert.deepEqual(s.motion, { speed: 1.45, distance: 0.65 })
  assert.equal(s.font, undefined)
  assert.equal(s.background, undefined)
  assert.equal(s.ink, '#123456')
  assert.deepEqual(s.nav, [{ key: 'directory' }, { key: 'home', hidden: true }])
  assert.equal(fullNavigation(s.nav).length, 7)
})

test('旧版低对比度自定义配色得到可读文字，未配置的页面完全保留原色', () => {
  for (const [background, ink, expected] of [
    ['#ffffff', '#ffffff', '#000000'],
    ['#171717', '#171717', '#ffffff'],
    ['#212121', '#fafafa', '#fafafa'],
  ]) {
    assert.equal(projectPresentation({}, { background, ink }, photos).siteAppearance.ink, expected)
  }
  assert.deepEqual(projectPresentation({}, {}, photos).siteAppearance, {})
})
