import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chapterHref, publicChapters } from '../supabase/functions/_shared/chapters.ts'
import { publicArchive } from '../src/data/publication.ts'
import { mockArchive } from '../src/data/mock.ts'

test('首页三张图可独立替换，只导出公开作品及站内公开链接', () => {
  const [one,two,three] = mockArchive.photos
  const feed = publicArchive({...mockArchive, chapters:[
    {id:'opening',imageId:one.id,echoId:two.id,foregroundId:three.id,title:'草地来信',mood:{background:'#123456',blob1:'#131313',blob2:'#04567a'},href:'/teacher',src:'https://private.test/view'},
    {id:'future',echoId:'private-photo',foregroundId:one.id,href:'/growth/?child=private-child'},
    {id:'unapproved',title:'未审核'}, {id:'memories',visibility:'private',title:'私密文字'},
  ]}, Date.UTC(2100,0,1))
  const [opening,future] = feed.chapters
  assert.equal(feed.chapters.length,2)
  assert.deepEqual([opening.imageId,opening.echoId,opening.foregroundId],[one.id,two.id,three.id])
  assert.equal(opening.href,'/teacher')
  assert.equal(opening.mood.background,'#123456')
  assert.equal(opening.src,undefined)
  assert.deepEqual([future.echoId,future.foregroundId,future.href],[undefined,undefined,undefined])
})
test('章节链接仅接受固定页面和已获授权的目标', () => {
  const photos = new Set(['p']), albums = new Set(['2025-06-01']), children = new Set(['c'])
  for (const value of ['/','/updates/','/#future','/albums/?date=2025-06-01','/growth/?child=c','/photo/?id=p']) {
    assert.equal(chapterHref(value,photos,albums,children),value)
  }
  for (const value of ['//example.test','https://private.test','/admin/','/growth/?child=private','/photo/?id=p&access_token=secret','/\\example.test','/#unknown','/albums/?date=%']) {
    assert.equal(chapterHref(value,photos,albums,children),undefined)
  }
  assert.deepEqual(publicChapters([{id:['opening']},{id:'constructor'}],photos),[])
})

test('本地明文媒体仅在回环地址运行的前台生效', async () => {
  const { localDevelopmentUrl } = await import('../src/data/localUrls.ts')
  const prior = Object.getOwnPropertyDescriptor(globalThis,'location')
  try {
    Object.defineProperty(globalThis,'location',{value:new URL('https://example.github.io/'), configurable:true})
    assert.equal(localDevelopmentUrl(new URL('http://127.0.0.1:55321/')),false)
    Object.defineProperty(globalThis,'location',{value:new URL('http://localhost:5173/'), configurable:true})
    assert.equal(localDevelopmentUrl(new URL('http://127.0.0.1:55321/')),true)
    assert.equal(localDevelopmentUrl(new URL('http://example.com/')),false)
  } finally {
    if (prior) Object.defineProperty(globalThis,'location',prior)
    else delete globalThis.location
  }
})
