import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const root = new URL((process.env.BASE_URL ?? 'http://127.0.0.1:5173').replace(/\/?$/, '/'))
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(root.hostname), 'Use a loopback site with built-in example content')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' })
const errors = []
async function open(width, height, mobile = false) {
  const page = await browser.newPage({
    baseURL: root.href, viewport: { width, height }, locale: 'zh-CN', isMobile: mobile, hasTouch: mobile,
    reducedMotion: mobile ? 'reduce' : 'no-preference',
  })
  page.setDefaultTimeout(12000)
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => new URL(route.request().url()).origin === root.origin ? route.continue() : route.abort())
  return page
}

const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const dialog = page => page.getByRole('dialog', { name: '照片放大浏览' })
const print = (page, id) => dialog(page).locator(`.photo-stage img[data-photo-transition="${id}"]`)
const fit = page => dialog(page).locator('[data-interaction="photo"]')
const zoom = page => dialog(page).locator('[data-interaction="zoomed"]')

async function verifySpread(page) {
  const viewer = dialog(page)
  await button(viewer, '展开照片信息').click()
  const details = viewer.locator('.photo-viewer-details')
  await details.waitFor()
  const viewport = page.viewportSize()
  await page.waitForFunction(({ width, height }) => innerWidth === width && innerHeight === height, viewport)
  // On rotation two Playwright boundingBox() calls may observe different frames.
  // Wait for decode and layout, then measure all three elements in one paint.
  const { image, panel, stage } = await viewer.evaluate(async node => {
    const print = node.querySelector('.photo-stage img')
    await Promise.all([print.decode(), document.fonts.ready])
    await Promise.allSettled(node.getAnimations({ subtree: true }).map(animation => animation.finished))
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const read = selector => node.querySelector(selector).getBoundingClientRect().toJSON()
    return { image: read('.photo-stage img'), panel: read('.photo-viewer-details'), stage: read('.photo-stage') }
  })
  const measurements = JSON.stringify({ viewport, image, panel, stage })
  assert.ok(image.width > 0 && image.height > 0 && panel.width > 0 && panel.height > 0, measurements)
  assert.ok(image.left >= stage.left - 1 && image.top >= stage.top - 1 &&
    image.right <= stage.right + 1 && image.bottom <= stage.bottom + 1, 'Print must fit the stage ' + measurements)
  assert.ok(image.right <= panel.left + 1 || image.bottom <= panel.top + 1,
    'Notes must not cover the print ' + measurements)
  assert.ok(stage.right <= panel.left + 1 || stage.bottom <= panel.top + 1,
    'Notes must have their own space ' + measurements)
  assert.ok(await viewer.evaluate(node => node.scrollWidth <= node.clientWidth + 1))
  console.log('  ', viewport.width + '×' + viewport.height, '照片', [image.left, image.top, image.right, image.bottom],
    '信息', [panel.left, panel.top, panel.right, panel.bottom])
  await button(viewer, '显示缩略图').click()
  assert.equal(await details.count(), 0)
  await viewer.locator('.photo-thumbs button[aria-current]').waitFor()
  await button(viewer, '隐藏缩略图').click()
}

try {
  const desktop = await open(1366, 768)
  await desktop.goto('photo/?id=not-in-the-archive')
  await desktop.getByText('这张照片不可访问').waitFor()
  assert.equal(await desktop.locator('main img').count(), 0)
  await desktop.goto('photo/?id=cardboard-bus')
  await desktop.getByRole('link', { name: '下载照片' }).waitFor()
  await desktop.locator('.photo-detail-sequence a[aria-label="上一张"]').click()
  await desktop.getByRole('heading', { name: '画一个晴天' }).waitFor()
  assert.equal(await desktop.locator('[download]').count(), 0)
  assert.ok(new URL(desktop.url()).searchParams.get('id') === 'painting')
  await desktop.locator('.photo-byline').getByText('作品创作者').waitFor()
  await desktop.locator('.photo-byline').getByText('摄影者').waitFor()

  await desktop.goto('photo/?id=pinwheel')
  const viewer = dialog(desktop)
  const opener = button(desktop, '放大查看《追风的下午》')
  await opener.click()
  await print(desktop, 'pinwheel').waitFor()
  await print(desktop, 'pinwheel').click()
  await zoom(desktop).waitFor()
  await desktop.keyboard.press('0')
  await fit(desktop).waitFor()
  await desktop.keyboard.press('=')
  await zoom(desktop).waitFor()
  await desktop.keyboard.press('-')
  await fit(desktop).waitFor()
  await verifySpread(desktop)
  await button(viewer, '全屏欣赏').click()
  await desktop.waitForFunction(() => !!document.fullscreenElement)
  await button(viewer, '退出全屏欣赏').click()
  await desktop.waitForFunction(() => !document.fullscreenElement)
  await desktop.keyboard.press('ArrowRight')
  await print(desktop, 'hero').waitFor()
  await desktop.goBack()
  await viewer.waitFor({ state: 'detached' })
  assert.ok(await opener.evaluate(element => document.activeElement === element))
  await desktop.goForward()
  await print(desktop, 'hero').waitFor()
  await desktop.keyboard.press('Escape')
  await viewer.waitFor({ state: 'detached' })
  await opener.click()
  await button(viewer, '展开照片信息').click()
  await viewer.getByRole('link', { name: /当天相册/ }).click()
  await desktop.waitForURL('**/albums/2025-06-01')
  await desktop.goBack()
  await desktop.locator('.photo-detail').waitFor()
  assert.equal(await viewer.count(), 0)
  await desktop.close()

  const interrupted = await open(390, 844, true)
  const outage = '**/pinwheel.webp'
  await interrupted.route(outage, route => route.abort())
  await interrupted.goto('photo/?id=pinwheel')
  await interrupted.getByText('照片暂时无法载入，点击重试原幅').waitFor()
  await interrupted.locator('.photo-detail-print button').tap()
  await interrupted.locator('.photo-retry').waitFor()
  await interrupted.unroute(outage)
  await interrupted.locator('.photo-retry').tap()
  await print(interrupted, 'pinwheel').evaluate(image => image.decode())
  await button(dialog(interrupted), '关闭照片').tap()
  await interrupted.locator('.photo-detail-print img').evaluate(image => image.decode())
  assert.equal(await interrupted.getByText('照片暂时无法载入，点击重试原幅').count(), 0)
  await interrupted.close()
  console.log('✓ 断网后重试原幅，关闭灯箱回到已恢复的详情页')
  console.log('✓ 公开作品、授权下载、创作者与摄影者、同日换片、鼠标与键盘缩放、全屏、后退与前进、日期跳转')

  const phone = await open(390, 844, true)
  await phone.goto('photo/?id=pinwheel')
  await button(phone, '放大查看《追风的下午》').tap()
  await print(phone, 'pinwheel').waitFor()
  const touch = await phone.context().newCDPSession(phone)
  const send = (type, xs) => touch.send('Input.dispatchTouchEvent', {
    type, touchPoints: xs.map((x, id) => ({ x, y: 422, id })),
  })
  async function drag() {
    await send('touchStart', [270])
    // Give Chromium a real drag trajectory. An instantaneous fling suppresses the next tap.
    for (let i = 1; i <= 12; i++) {
      await send('touchMove', [270 - 18 * i])
      await phone.waitForTimeout(24)
    }
    await phone.waitForTimeout(120)
    await send('touchEnd', [])
  }
  await send('touchStart', [160, 230])
  await send('touchMove', [90, 300])
  await send('touchEnd', [])
  await zoom(phone).waitFor()
  await drag()
  await print(phone, 'pinwheel').waitFor()
  await button(dialog(phone), '恢复原幅大小').tap()
  await fit(phone).waitFor()
  await drag()
  await print(phone, 'hero').waitFor()
  await verifySpread(phone)
  for (const [width, height] of [[320, 640], [844, 390]]) {
    await phone.setViewportSize({ width, height })
    await verifySpread(phone)
  }
  await button(dialog(phone), '关闭照片').tap()
  await dialog(phone).waitFor({ state: 'detached' })
  await phone.close()
  console.log('✓ 390、320 和横屏手机，双指缩放、放大后拖动、单指换片、详情与缩略图互斥、原幅未遮挡')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
