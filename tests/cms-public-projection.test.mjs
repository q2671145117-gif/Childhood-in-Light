import test from 'node:test'
import assert from 'node:assert/strict'
import { projectCatalog } from '../supabase/functions/archive/catalog.ts'
import { createArchiveHandler } from '../supabase/functions/archive/handler.ts'
import { publicArchive } from '../src/data/publication.ts'
import { createArchive } from '../src/data/index.ts'
import { searchDocuments } from '../src/data/find.ts'
import { buildJourney } from '../src/motion/journey.ts'

const day = '2020-01-01'
const published = '2025-05-07T00:00:00Z'
const later = Date.parse('2025-05-08')
const base = 'https://example.invalid/functions/v1/archive'
const key = 'e32fb3a3-41b8-4f71-9adf-1173a2556030'
const row = (kind, id, data, extra) => ({ kind, id, data: { visibility: 'public', ...data }, published_at: published, ...extra })
const photo = row('photo', 'p', { takenAt: day, albumId: day, width: 480, height: 640,
  photographerType: 'child', photographerId: 'private-id', photographerLabel: 'private-label',
  subjectIds: ['c','private-id'], creatorId: 'private-id', downloadAllowed: true,
  src: 'https://example.invalid/private-url', variantWidths: {thumb: 300, medium: 480, display: 480} }, {media_key: key})
const album = row('album', day, { date: day, coverId: 'private-id', notes: 'private-notes' })

test('展厅策展保留有序选片、标题与副标题开关，只引用同来源的公开作品', () => {
  const second = { ...photo, id: 'second' }
  const teacher = { ...photo, id: 'teacher-photo', data: { ...photo.data, photographerType: 'teacher' } }
  const hidden = { ...photo, id: 'private-photo', data: { ...photo.data, visibility: 'private' } }
  const settings = row('settings', 'page-young', {
    title: '小小观察者', intro: ' 窗台发现 ', hideIntro: true, useOwnAmbient: true, ambient: '#ecded7',
    coverId: 'teacher-photo', featuredIds: ['second', 'teacher-photo', 'private-photo', 'p', 'second'],
  })
  const catalog = projectCatalog([album, photo, second, teacher, hidden, settings], base, later)
  const expected = {
    title: '小小观察者', hideIntro: true, useOwnAmbient: true, ambient: '#ecded7',
    featuredIds: ['second', 'p'],
  }
  assert.deepEqual(catalog.pageSettings.young, expected)
  assert.deepEqual(publicArchive(catalog, later).pageSettings.young, expected)
  assert.doesNotMatch(JSON.stringify(catalog.pageSettings), /窗台发现/)
  for (const hideIntro of [undefined, false, 'true'])
    assert.equal(projectCatalog([row('settings', 'page-teacher', { hideIntro })], base, later).pageSettings.teacher.hideIntro, undefined)
  assert.equal(projectCatalog([row('settings', 'page-albums', { hideIntro: true })], base, later).pageSettings.albums.hideIntro, undefined)
})

test('移动已发布照片后只按当前来源进入展厅，未关联孩子仍按实拍日归档', () => {
  const version = photographerType => {
    const current = { ...photo, data: { ...photo.data, photographerType, photographerId: '' } }
    return createArchive(publicArchive(projectCatalog([album, current], base, later), later))
  }
  const before = version('teacher')
  const after = version('child')
  assert.deepEqual(before.teacherPhotos().map(item => item.id), ['p'])
  assert.deepEqual(after.teacherPhotos(), [])
  assert.deepEqual(after.photosForAlbum(day, 'teacher'), [])
  assert.deepEqual(after.photosForAlbum(day, 'child').map(item => item.id), ['p'])
  assert.deepEqual(after.photosByChild(''), [])
  assert.equal(after.getPhoto('p').src, before.getPhoto('p').src)
  assert.equal(after.photographerName(after.getPhoto('p')), '未署名')
})

test('首页样式仅从已发布设置导出，过滤未知章节与任意样式', () => {
  const settings = row('settings', 'home-style', {
    mood: { background: '#182A30', blob1: 'url(private-image)', private: '#212121' },
    environment: { intensity: 5, brightness: .7, grain: -1, private: .5 },
    overrides: {
      opening: { useOwnStyle: true, mood: { blob2: '#baaa86' }, title: 'private-title' },
      memories: { useOwnStyle: false, environment: { intensity: .4 } },
      future: { useOwnStyle: 'true', mood: { background: '#123456' } },
      'private-chapter': { useOwnStyle: true, mood: { background: '#fefefe' } },
    },
  })
  const publicStyle = {
    mood: { background: '#182a30' },
    environment: { intensity: 1.5, brightness: .7, grain: 0 },
    overrides: {
      opening: { useOwnStyle: true, mood: { blob2: '#baaa86' } },
      memories: { useOwnStyle: false, environment: { intensity: .4 } },
    },
  }
  const catalog = projectCatalog([settings], base, later)
  assert.deepEqual(catalog.homeStyle, publicStyle)
  assert.deepEqual(publicArchive(catalog, later).homeStyle, publicStyle)
  assert.doesNotMatch(JSON.stringify(catalog), /private-/)
  assert.equal(projectCatalog([{ ...settings, data: { ...settings.data, visibility: 'private' } }], base, later).homeStyle, undefined)
  assert.equal(projectCatalog([{ ...settings, published_at: '2099-01-01' }], base, later).homeStyle, undefined)
})

test('公开快照只序列化授权关联、显式公开的成长手记及有效媒体', () => {
  const child = row('child','c',{searchable: true, name: '示例', coverId: 'p', entries: [
    {date:day,text:'公开手记',visibility:'public'}, {date:day,text:'private-note',visibility:'private'},
    {date:day,text:'private-legacy-note'}, {date:day,text:'private-scheduled',visibility:'public',publishedAt:'2099-01-01'},
  ]})
  const chapter = row('chapter','opening',{imageId:'p',echoId:'private-id',href:'/growth/?child=private-id'})
  const data = projectCatalog([album,photo,child,chapter,row('child','private-id',{searchable:false,name:'private-child'})], base, later)
  assert.equal(data.albums[0].coverId,'p')
  assert.equal(data.children[0].entries.length, 1)
  assert.deepEqual(data.photos[0].subjectIds, ['c'])
  assert.equal(data.photos[0].photographerId,'')
  assert.equal(data.photos[0].originalSrc, base + '/media/' + key + '/display.webp')
  assert.equal(data.photos[0].downloadSrc, base + '/media/' + key + '/display.webp?download=1')
  assert.equal(data.photos[0].srcSet, base + '/media/' + key + '/thumb.webp 300w, ' + base + '/media/' + key + '/display.webp 480w')
  assert.doesNotMatch(JSON.stringify(data), /private-/)
  const rendered = publicArchive(data,later)
  assert.equal(rendered.photos[0].src,data.photos[0].src)
  assert.equal(rendered.photos[0].downloadSrc,data.photos[0].downloadSrc)
  assert.equal(rendered.children[0].entries[0].text,'公开手记')
})

test('撤下相册或照片后相关图片和未来章节引用不会留在目录中', () => {
  const chapter = row('chapter','future',{imageId:'p',href:'/photo/?id=p'})
  for (const input of [[album,chapter],[photo,chapter],[album,chapter,{...photo,published_at:'2099-01-01'}],[album,chapter,{...photo,data:{...photo.data,visibility:'private'}}]]) {
    const catalog = projectCatalog(input,base,later)
    assert.equal(catalog.photos.length,0)
    assert.equal(catalog.chapters[0].imageId,undefined)
    assert.equal(catalog.chapters[0].href,undefined)
  }
  const catalog = projectCatalog([album,{...photo,data:{...photo.data,downloadAllowed:false}}],base,later)
  assert.equal(catalog.photos[0].downloadSrc,undefined)
})

test('首页专用素材脱离相册，只保留引用图位与安全图源，不进入归档或详情', () => {
  const homeOnly = { ...photo, data: {
    ...photo.data, homeOnly: true, title: 'private-title', alt: 'private-description', story: 'private-story',
    activity: 'private-activity', openingCrop: { x: 120, y: 35 },
  } }
  const chapter = row('chapter', 'opening', { imageId: 'p', foregroundId: 'p', href: '/photo/?id=p',
    caption: '已审核章节图注' })
  const settings = row('settings', 'page-young', { coverId: 'p', featuredIds: ['p'] })
  const catalog = projectCatalog([homeOnly, chapter, settings], base, later)
  assert.deepEqual(catalog.photos, [])
  assert.deepEqual(catalog.albums, [])
  assert.equal(catalog.homePhotos[0].id, 'p')
  assert.equal(catalog.homePhotos[0].src, base + '/media/' + key + '/display.webp')
  assert.deepEqual(catalog.homePhotos[0].openingCrop, { x: 100, y: 35 })
  assert.deepEqual(Object.keys(catalog.homePhotos[0]).sort(), [
    'ambientSrc', 'focusSrc', 'height', 'id', 'openingCrop', 'originalSrc', 'publishedAt', 'src', 'srcSet',
    'thumbSrc', 'visibility', 'width',
  ])
  assert.doesNotMatch(JSON.stringify(catalog), /private-|download|2020-01-01/)
  assert.equal(catalog.chapters[0].foregroundId, 'p')
  assert.equal(catalog.chapters[0].href, undefined)
  assert.equal(catalog.pageSettings.young.coverId, undefined)
  assert.equal(catalog.pageSettings.young.featuredIds, undefined)

  const projected = publicArchive(catalog, later)
  const archive = createArchive(projected)
  assert.equal(archive.getPhoto('p'), undefined)
  assert.deepEqual(archive.photosForAlbum(day), [])
  assert.deepEqual(archive.teacherPhotos(), [])
  assert.deepEqual(archive.photosForChild('c'), [])
  assert.deepEqual(searchDocuments({ ...archive, authorName: archive.photographerName }).photos, [])
  const [opening] = buildJourney(archive)
  assert.equal(opening.image.id, 'p')
  assert.equal(opening.image.homeOnly, true)
  assert.equal(opening.image.title, '首页展览影像')
  assert.equal(opening.caption, '已审核章节图注')
})

test('撤下最后一个有效章节引用后，首页专用素材不会留在目录或被直接搜索', () => {
  const homeOnly = { ...photo, data: { ...photo.data, homeOnly: true } }
  const invalidReference = row('chapter', 'future', { foregroundId: 'p' })
  assert.deepEqual(projectCatalog([homeOnly, invalidReference], base, later).homePhotos, [])
  assert.deepEqual(projectCatalog([homeOnly], base, later).homePhotos, [])

  const projected = projectCatalog([homeOnly, row('chapter', 'future', { backgroundId: 'p' })], base, later)
  const { homePhotos } = projected
  assert.equal(homePhotos.length, 1)
  assert.deepEqual(publicArchive({ ...projected, chapters: [] }, later).homePhotos, [])
  assert.deepEqual(publicArchive({ ...projected, homePhotos: [{ ...homePhotos[0], src: 'javascript:alert(1)' }] }, later).homePhotos, [])

  const leaked = { ...homeOnly.data, ...homePhotos[0] }
  const browser = publicArchive({ ...projected, photos: [leaked], albums: [{
    id: day, date: day, visibility: 'public', publishedAt: published,
  }] }, later)
  assert.deepEqual(browser.photos, [])
  assert.equal(browser.homePhotos.length, 1)
})

test('公开函数只开放读取目录与固定派生图，拒绝其他路径和写操作', async () => {
  const handler = createArchiveHandler({supabaseUrl:'https://example.invalid',serverKey:'unused'})
  for (const path of ['/archive/media/file/private.webp', '/archive/media/abc/display.webp', '/archive/sign', '/other']) {
    const res = await handler(new Request('https://example.invalid' + path))
    assert.equal(res.status,404)
    assert.match(res.headers.get('cache-control'), /no-store/)
  }
  const res = await handler(new Request(base,{method:'POST'}))
  assert.equal(res.status,405)
  assert.equal((await handler(new Request(base,{method:'OPTIONS'}))).status,204)
})

test('开发环境仅接受 HTTP 回环地址，拒绝其他明文媒体地址', () => {
  const options = {supabaseUrl:'http://kong:8000', serverKey:'unused'}
  for (const host of ['localhost','127.0.0.1','[::1]']) {
    assert.doesNotThrow(() => createArchiveHandler({...options,publicBase:'http://' + host + ':55321/functions/v1/archive'}))
  }
  assert.throws(() => createArchiveHandler({...options,publicBase:'http://example.invalid/functions/v1/archive'}))
})

test('新上传照片的空标题随归档日和活动更新，保留手写标题且不公开原始编号字段', () => {
  const nextDay = '2020-02-02'
  const revised = { ...photo, data: { ...photo.data, captionIndex: 7, title: '', takenAt: nextDay, albumId: nextDay, activity: '风车' } }
  const destination = row('album', nextDay, { date: nextDay })
  const label = projectCatalog([destination, revised], base, later).photos[0]
  assert.equal(label.title, '风车 · 2020-02-02 · 07')
  assert.equal(label.alt, label.title)
  assert.equal('captionIndex' in label, false)
  revised.data.title = '我记得 2020-01-01'
  assert.equal(projectCatalog([destination, revised], base, later).photos[0].title, revised.data.title)
  revised.data.title = ''
  revised.data.captionIndex = 'private-label'
  assert.equal(projectCatalog([destination, revised], base, later).photos[0].title, '风车 · 2020-02-02')
})
