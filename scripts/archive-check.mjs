// Exercise real history entries, image decoding, touch and the deployed Pages base using synthetic photos.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const base = new URL((process.env.BASE_URL || 'http://127.0.0.1:5173/').replace(/\/?$/, '/'))
assert.ok(['localhost','127.0.0.1','[::1]'].includes(base.hostname))
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' })
const errors = []
const viewports = [[1440,900],[390,844],[320,568],[844,390],[768,1024],[1024,768]]

async function start(width, height) {
  const mobile = width < 900
  const p = await browser.newPage({ baseURL: base.href, viewport: { width, height }, locale:'zh-CN', hasTouch:mobile, isMobile:mobile })
  p.setDefaultTimeout(12000)
  p.on('pageerror', error => errors.push(error.message))
  await p.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort())
  return p
}
async function swipe(p) {
  const client = await p.context().newCDPSession(p)
  const r = await p.locator('.projection-window').boundingBox()
  for (let i=0; i<=10; i++) {
    const point = { x: r.x + r.width * (.85 - i * .065), y:r.y + r.height * .48 }
    await client.send('Input.dispatchTouchEvent',{type: i === 0 ? 'touchStart' : 'touchMove', touchPoints:[point]})
  }
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await client.detach()
}
async function flows(width, height) {
  const p = await start(width, height)
  const open = async route => {
    assert.ok((await p.goto(route)).ok())
    await p.locator('main h1').first().waitFor({state:'attached'})
  }
  await open('albums/?year=2024')
  const time = p.locator('.projection-label time')
  assert.equal(await time.getAttribute('datetime'), '2024-09-22')
  assert.equal(await p.locator('.projection-step').count(), 0)
  await open('albums/')
  if (width < 900) await swipe(p)
  else {
    await p.locator('.projection-window').focus()
    await p.keyboard.press('ArrowRight')
  }
  await p.locator('.projection-label time[datetime="2025-04-19"]').waitFor()
  await p.locator('.projection-window').click()
  await p.locator('.memory-day h1').waitFor()
  assert.match(p.url(), /2025-04-19/)
  await p.locator('.memory-back').click()
  await p.locator('.projection-label time[datetime="2025-04-19"]').waitFor()
  await p.reload()
  assert.equal(await time.getAttribute('datetime'), '2025-04-19')
  const calendar = p.locator('a[href="#memory-calendar"]')
  await calendar.click()
  await p.waitForURL(url => url.hash === '#memory-calendar')
  const anchorIndex = await p.evaluate(() => history.state.idx)
  await p.evaluate(() => scrollTo({top:0,behavior:'instant'}))
  await calendar.click()
  assert.equal(await p.evaluate(() => history.state.idx), anchorIndex)
  await p.waitForFunction(() => scrollY > 0)
  await p.getByRole('button', {name:'日历',exact:true}).click()
  await p.getByLabel('查找拍摄日').fill('2025-02-23')
  await p.getByRole('button', { name:'查找相册' }).click()
  await p.locator('.archive-find-day a').click()
  await p.locator('.memory-day h1').waitFor()
  assert.match(p.url(), /2025-02-23/)
  await open('growth/?q=小满')
  await p.locator('.growing-directory-grid a').click()
  await p.locator('a[href="#journal-notes"]').click()
  await p.locator('.growing-pictures button').first().click()
  await p.locator('.photo-viewer[open]').waitFor()
  await p.keyboard.press('Escape')
  await p.locator('.photo-viewer[open]').waitFor({state:'detached'})
  await p.locator('.memory-back').click()
  await p.locator('.growing-directory-grid a').waitFor()
  assert.equal(new URL(p.url()).searchParams.get('q'), '小满')
  assert.equal(await p.locator('.growing-directory-grid a').count(), 1)
  await open('search/')
  await p.getByRole('searchbox').fill('小满 2025年4月19日')
  await p.locator('section[aria-labelledby="find-photos"] a').first().click()
  await p.locator('.photo-detail .photo-notes h1').waitFor()
  assert.equal(new URL(p.url()).searchParams.get('id'), 'painting')
  await p.goBack()
  await p.locator('.find-result').first().waitFor()
  assert.equal(await p.getByRole('searchbox').inputValue(), '小满 2025年4月19日')
  await p.close()
  console.log('✓',width,'筛选与封面一致、换日、返回与刷新、日历、手记灯箱、原筛选还原、按角色搜索与详情后退')
}

async function sweep(width,height) {
  const p = await start(width,height)
  const routes = ['albums/', 'albums/?view=calendar', 'albums/?view=covers', 'albums/2025-06-01/', 'growth/', 'growth/?view=spreads', 'growth/xiaoman/', 'photo/?id=prism', 'search/', 'updates/']
  for (const route of routes) {
    assert.ok((await p.goto(route)).ok())
    await p.locator('main h1').first().waitFor()
    const info = await p.evaluate(async () => {
      await document.fonts.ready
      const inView = Array.from(document.querySelectorAll('main img')).filter(el => el.getBoundingClientRect().top < innerHeight)
      await Promise.all(inView.map(el => el.decode()))
      return {
        overflow:document.documentElement.scrollWidth-innerWidth,
        head:document.querySelector('.masthead').getBoundingClientRect().bottom,
        title: document.querySelector('main h1').getBoundingClientRect().top,
      }
    })
    assert.ok(info.overflow <= 1 && info.title >= info.head - 1, JSON.stringify({ route,width,info }))
  }
  console.log('✓',width,height,routes.length,'个页面无横向溢出、主标题未与导航重叠、首屏图已解码')
  await p.close()
}
try {
  for(const vp of viewports.slice(0,2)) await flows(...vp)
  for(const vp of viewports) await sweep(...vp)
  assert.deepEqual(errors, [])
} finally { await browser.close() }
