// Verify the ZIP in Chromium, offline by default. --http uses a fixed loopback server.
// Default uses an intercepted document (no server); --file tests the direct file path on hosts that allow it.
const fs = require('node:fs')
const {join, resolve} = require('node:path')
const {pathToFileURL} = require('node:url')
const assert = require('node:assert/strict')
const root = resolve(process.argv[2] || process.cwd())
const here = resolve((!process.argv[3]?.startsWith('--') && process.argv[3]) || join(root, 'test-results/offline'))
const requireFromProject = require('node:module').createRequire(join(root,'package.json'))
const {unzipSync} = requireFromProject('fflate')
const {chromium} = requireFromProject('playwright-core')
const edition = join(here, 'edition','index.html')
const zip = unzipSync(fs.readFileSync(join(here,'Childhood-in-Light-offline.zip')))
const body = Buffer.from(zip['index.html'])
assert.deepEqual(body,fs.readFileSync(edition))
const file = process.argv.includes('--file')
const http = process.argv.includes('--http')
assert.ok(!file || !http)
const doc = file ? pathToFileURL(edition).href : 'http://127.0.0.1:43212/index.html'
console.log('ZIP verified, '+body.length+' bytes in '+doc)
async function run(browser, mobile){
  const viewport = mobile ? {width:390,height:844} : {width:1366,height:768}
  const p = await browser.newPage({viewport,locale:'zh-CN',hasTouch:mobile,isMobile:mobile,offline:!http})
  p.setDefaultTimeout(12000)
  let requests = 0
  const issues = []
  p.on('pageerror',e=>issues.push(e.message.slice(0,200)))
  p.on('console',m=> {if(m.type()==='error')issues.push(m.text().slice(0,200))})
  p.on('request',r=>{if(r.url().split('#')[0]===doc)requests++
    else if(!/^(blob:|data:|about:)/.test(r.url()))issues.push('unexpected request: '+r.url().slice(0,160))})
  if (!file) await p.route('**/*', r => {
    if (r.request().url().split('#')[0] !== doc) return r.abort()
    return http ? r.continue() : r.fulfill({body,contentType:'text/html;charset=UTF-8'})
  })
  async function verify(stage) {
    await p.waitForTimeout(250)
    for(const frame of p.frames()){
      const result = await frame.evaluate(()=>({
        overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
        broken:[...document.images].filter(i=>i.complete && !i.naturalWidth).length
      }))
      assert.equal(result.broken,0,stage+' broken images')
      assert.ok(result.overflow<=1,stage+' overflow '+result.overflow)
    }
    console.log(viewport.width,stage,decodeURI(p.url().split('index.html').at(-1)))
    assert.deepEqual(issues,[])
  }
  const dialog=p.getByRole('dialog',{name:'照片放大浏览'})
  async function zoom(trigger){
    await trigger.first().click()
    await dialog.waitFor()
    await dialog.locator('.photo-stage img').evaluate(img=>img.decode())
    await p.keyboard.press('Escape')
    await dialog.waitFor({state:'hidden'})
  }
  async function navigate(slug){
    await p.locator('.masthead .directory-toggle').click()
    await p.locator('.site-directory[open] a[href="#/'+slug+'"]').first().click()
    await p.locator('.site-directory[open]').waitFor({state:'hidden'})
  }
  try{
    const loaded = await p.goto(doc)
    if (http) assert.deepEqual(await loaded.body(), body)
    await p.locator('.depth-journey[data-scroll-profile]').waitFor()
    await p.waitForFunction(()=>!document.documentElement.dataset.filmOpening)
    await verify('home')
    if(!mobile){
      await p.locator('a.depth-stop-link[href="#perspectives"]').click()
      await p.waitForFunction(()=>Math.abs(Number(document.querySelector('.depth-journey').dataset.camera)-1)<.1)
      await verify('camera anchor')
    }
    await navigate('albums')
    const projection=p.locator('.projection-window')
    const first=await projection.getAttribute('href')
    await p.locator('[aria-label="下一个拍摄日"]').click()
    await p.waitForFunction(old=>document.querySelector('.projection-window').getAttribute('href')!==old,first)
    await projection.click()
    await zoom(p.locator('.memory-enlarge'))
    await verify('day & viewer')
    await p.goBack()
    await projection.waitFor()
    await verify('back to album')
    await navigate('growth')
    await p.locator('a[href="#/growth/xiaoman"]').first().click()
    await p.locator('a[href$="#journal-letter"]').first().click()
    await p.waitForFunction(()=>document.getElementById('journal-letter').getBoundingClientRect().top<innerHeight)
    await verify('growth letter')
    await navigate('search')
    await p.locator('[aria-label="搜索关键词"]').fill('小满')
    const photos=p.locator('.find-result[href^="#/photo/"]')
    await photos.first().waitFor()
    assert.equal(await photos.count(),6)
    await verify('search')
    await photos.first().click()
    await zoom(p.locator('.photo-detail-print button'))
    await verify('photo & viewer')
    for(const [room,slots] of [['teacher',182],['young-photographers',80]]) {
      await navigate(room)
      const fr=p.frameLocator('#gallery-original-frame')
      await fr.locator('#opening h1').waitFor()
      await fr.locator('#opening img').evaluateAll(imgs=>Promise.all(imgs.map(i=>i.decode())))
      assert.equal(await fr.locator('#opening .gallery__grid [data-photo-id]').count(),12)
      assert.equal(await fr.locator('#works [data-photo-id]').count(),slots)
      await zoom(fr.locator('#opening .block--intro [data-photo-id]'))
      await verify(room+' srcdoc, 12 + '+slots+' slots, viewer')
      await fr.locator('[data-action="skip"]').first().click()
      await p.waitForFunction(()=>{const f=document.querySelector('#gallery-original-frame');return f.contentWindow.scrollY>0 && f.contentDocument.getElementById('works').getBoundingClientRect().top<f.clientHeight})
      await verify(room+' works')
      await fr.locator('[data-action="grid"]').first().click()
      await p.getByRole('button',{name:'查找与筛选'}).click()
      const theme=p.getByRole('combobox',{name:'作品主题'})
      // The router commits the controlled select after the input event. Verify both
      // the recorded selection and the URL before reloading, even on a busy device.
      const [selected] = await theme.selectOption({index:1})
      assert.ok(selected)
      const verifySelection = async () => {
        await p.waitForURL(url => new URL(url.hash.slice(1),url).searchParams.get('theme') === selected)
        await theme.evaluate((el, expected) => new Promise((resolve,reject) => {
          const deadline = performance.now() + 4000
          function check() {
            if (el.value === expected) resolve()
            else if (performance.now() > deadline) reject(new Error('Theme did not update'))
            else requestAnimationFrame(check)
          }
          check()
        }),selected)
        assert.equal(await theme.inputValue(),selected)
      }
      await verifySelection()
      await p.reload()
      await verifySelection()
      await verify(room+' grid, filter, reload')
    }
    assert.deepEqual(issues,[])
    console.log('PASS',viewport.width,requests+' document loads, no other network requests')
  } catch(e) {
    console.error('Failed',p.url(),issues,await p.locator('body').innerText().then(t=>t.slice(0,160)).catch(()=>{}))
    await p.screenshot({path:join(here,'check-failure.jpg')}).catch(()=>{})
    throw e
  } finally {await p.context().close()}
}
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium'})
 try { for(const mobile of [false,true]) await run(browser,mobile) }
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
