import test from 'node:test'
import assert from 'node:assert/strict'
import { fullNavigation, pageColors, projectPresentation } from '../supabase/functions/_shared/presentation.ts'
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

test('页面继承网站默认背景，只有明确选择独立样式才覆盖', () => {
  const global = { background: '#202820', ink: '#fbf6e7' }
  const legacy = { ambient: '#e0e9f1' }
  const own = { ...legacy, useOwnAmbient: true }
  assert.deepEqual(pageColors(legacy, global), global)
  assert.deepEqual(pageColors(own, global), { background: '#e0e9f1', ink: '#000000' })
  assert.equal(pageColors(legacy, {}).background, '#e0e9f1')
  assert.equal(pageColors({ ...legacy, useOwnAmbient: false }, {}).background, undefined)
  assert.equal(projectPresentation({ albums: { ...legacy, useOwnAmbient: false } }, {}, photos).pageSettings.albums.useOwnAmbient, false)
})

test('公共目录投影保留合法导航与页脚样式，过滤注入值', () => {
  const valid = { navStyle: 'solid', navBackground: '#efe1d3', navInk: '#203d52',
    footerStyle: 'centered', footerBackground: '#dab169', footerInk: '#1a252d' }
  assert.deepEqual(projectPresentation({}, valid, photos).siteAppearance, valid)
  assert.deepEqual(projectPresentation({}, { navStyle: 'url(image)', navBackground: 'var(--secret)',
    navInk: '#12', footerStyle: '<script>', footerBackground: '//', footerInk: 'red' }, photos).siteAppearance, {})
})
