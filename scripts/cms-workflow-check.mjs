// Disposable loopback CMS only. Run after scripts/evaluation/start.sh with test.env loaded.
// Writes a new batch of synthetic drafts and leaves them private. No saved login or media URLs.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const {
  BASE_URL,
  ADMIN_TEST_EMAIL,
  ADMIN_TEST_PASSWORD,
  ALLOW_SYNTHETIC_DRAFT,
  BASELINE_URL,
  ARTIFACT_DIR,
  CHROMIUM_PATH,
  VITE_PUBLIC_ARCHIVE_URL,
  RECORD_WORKFLOW,
  PHONE,
} = process.env
const local = (url) => ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)
assert.ok(
  BASE_URL &&
    local(BASE_URL) &&
    ADMIN_TEST_EMAIL &&
    ADMIN_TEST_PASSWORD &&
    VITE_PUBLIC_ARCHIVE_URL &&
    local(VITE_PUBLIC_ARCHIVE_URL) &&
    ALLOW_SYNTHETIC_DRAFT === '1',
)
if (BASELINE_URL) assert.ok(local(BASELINE_URL))
if (ARTIFACT_DIR) await mkdir(ARTIFACT_DIR, { recursive: true })
const mobile = PHONE === '1'
const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }
const recording = !!ARTIFACT_DIR && RECORD_WORKFLOW === '1'
const browser = await chromium.launch({ executablePath: CHROMIUM_PATH || '/usr/bin/chromium' })
const issues = []
const start = (site) => new URL('admin/#upload', site).href
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' })
const pick = (page) => page.getByLabel('选择照片', { exact: true })
const pause = (page, ms = 600) => page.waitForTimeout(recording ? ms : 40)
const capture = async (page, file) => {
  await pause(page, 1150)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, file)
  if (ARTIFACT_DIR)
    await page.screenshot({ path: join(ARTIFACT_DIR, (mobile ? 'phone-' : '') + file + '.png') })
}
const activity = '风的练习 ' + randomBytes(3).toString('hex')
async function context(options = {}) {
  const ctx = await browser.newContext({
    viewport,
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'zh-CN',
    serviceWorkers: 'block',
    ...options,
  })
  await ctx.route('**/*', (route) => (local(route.request().url()) ? route.continue() : route.abort()))
  ctx.on('page', (page) => {
    page.setDefaultTimeout(12000)
    page.on('pageerror', (error) => issues.push(error.message))
  })
  return ctx
}
async function login(site) {
  const ctx = await context()
  const p = await ctx.newPage()
  await p.goto(start(site))
  await p.getByLabel('管理员邮箱').fill(ADMIN_TEST_EMAIL)
  await p.getByLabel('密码', { exact: true }).fill(ADMIN_TEST_PASSWORD)
  await button(p, '登录工作台').click()
  await pick(p).waitFor({ state: 'attached' })
  const state = await ctx.storageState()
  await ctx.close()
  return state
}
async function fixtures(page) {
  // Legal synthetic exhibit assets are re-encoded at a smaller size with a unique local run marker.
  const data = await page.evaluate(async () => {
    const files = []
    for (const id of ['pinwheel', 'clouds', 'rain-boots', 'boat', 'cosmos', 'kite', 'stream']) {
      const image = new Image()
      image.src = '../photos/' + id + '.webp'
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 520
      canvas.height = Math.round((520 * image.height) / image.width)
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      ctx.fillStyle = '#f8f8ec'
      ctx.font = '10px monospace'
      ctx.fillText(crypto.randomUUID().slice(0, 10), 8, canvas.height - 8)
      files.push(canvas.toDataURL('image/jpeg', 0.9))
    }
    return files
  })
  return data.map((file, index) => ({
    name: '夏日-' + String(index + 1).padStart(2, '0') + '.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(file.split(',')[1], 'base64'),
  }))
}
const live = async () => {
  const response = await fetch(VITE_PUBLIC_ARCHIVE_URL, { redirect: 'error' })
  assert.equal(response.status, 200)
  const catalog = await response.json()
  return catalog.photos.filter((photo) => photo.activity === activity)
}
async function navigate(page, name, group) {
  if (mobile) await button(page, '显示导航').click()
  const link = page.locator('#cms-sidebar').getByRole('link', { name, exact: true })
  if (!(await link.isVisible())) await button(page, group).click()
  await link.click()
  await page.locator('h1').filter({ hasText: name }).waitFor()
  await pause(page)
}

let page
try {
  const storageState = await login(BASE_URL)
  const setup = await context({ storageState })
  const prep = await setup.newPage()
  await prep.goto(start(BASE_URL))
  const files = await fixtures(prep)
  await setup.close()
  if (BASELINE_URL) {
    const before = await context({ storageState: await login(BASELINE_URL) })
    const p = await before.newPage()
    await p.goto(start(BASELINE_URL))
    await pick(p).setInputFiles(files.slice(0, 6))
    await p.getByLabel('批量拍摄日期').fill('2025-07-16')
    await p.getByLabel('活动名称').fill(activity)
    await p.locator('.cms-queue-preview img').first().waitFor()
    await p.evaluate(() => scrollTo(0, 0))
    await capture(p, 'upload-before')
    await before.close()
  }
  const ctx = await context({
    storageState,
    ...(recording && { recordVideo: { dir: ARTIFACT_DIR, size: viewport } }),
  })
  page = await ctx.newPage()
  const video = page.video()
  const writes = []
  const count = new Map()
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.pathname.includes('/rest/v1/rpc/')) {
      const fn = url.pathname.split('/').pop()
      count.set(fn, (count.get(fn) ?? 0) + 1)
    }
    if (req.method() === 'POST' && url.pathname.includes('/object/cms-media/')) writes.push(url.pathname)
  })
  await page.goto(start(BASE_URL))
  await pick(page).waitFor({ state: 'attached' })
  await pause(page, 900)
  await pick(page).setInputFiles([...files, { ...files[2], name: '副本.jpg' }])
  await page.getByText('已自动略过本批中 1 份内容相同的副本。').waitFor()
  await page.getByText(/有 7 张没有相机日期/).waitFor()
  assert.ok(await button(page, /开始导入/).isDisabled())
  assert.equal(writes.length, 0)
  assert.equal(count.get('cms_claim_photo_import'), undefined)
  await pause(page, 1050)
  await button(page, '放大预览 夏日-06.jpg').click()
  await page.locator('.cms-queue-lightbox img').waitFor()
  await pause(page)
  if (mobile) {
    const device = await ctx.newCDPSession(page)
    const stage = await page.locator('.cms-queue-lightbox-stage').boundingBox()
    const swipe = (type, x) =>
      device.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: x ? [{ x: stage.x + x * stage.width, y: stage.y + 0.5 * stage.height }] : [],
      })
    await swipe('touchStart', 0.8)
    await swipe('touchMove', 0.45)
    await swipe('touchMove', 0.18)
    await swipe('touchEnd')
    await page.locator('.cms-queue-lightbox h2').filter({ hasText: '夏日-07.jpg' }).waitFor()
    await device.detach()
  } else await button(page, '下一张预览').click()
  await pause(page)
  await button(page, '移出队列').click()
  await pause(page)
  await button(page, '关闭预览').click()
  assert.equal(await page.locator('.cms-queue-card').count(), 6)
  await page.getByLabel('批量拍摄日期').fill('2025-07-16')
  await page.getByLabel('活动名称').fill(activity)
  await page.getByLabel('作品类别').selectOption('activity')
  await page.evaluate(() => scrollTo(0, 0))
  await capture(page, 'upload-after')
  await button(page, /开始导入/).click()
  const review = page.getByRole('dialog', { name: '检查本批照片' })
  await review.locator('.cms-upload-review img').last().waitFor()
  assert.equal(writes.length, 30)
  assert.equal(new Set(writes).size, 30)
  assert.equal((await live()).length, 0)
  const publish = button(review, '发布至周老师的镜头')
  assert.ok(await publish.isDisabled())
  await capture(page, 'review')
  await review.locator('.cms-review-zoom').first().click()
  await page.locator('.cms-inspect img').waitFor()
  await pause(page)
  await button(page, '下一张').click()
  await pause(page)
  await page.keyboard.press('Escape')
  await review.locator('.cms-upload-consent input').check()
  await pause(page)
  await publish.click()
  await page.getByText(/已向周老师的镜头发布 6 张照片/).waitFor()
  const first = await live()
  assert.equal(first.length, 6)
  assert.ok(first.every((p) => p.photographerType === 'teacher' && p.albumId === '2025-07-16'))
  await pause(page)
  await navigate(page, '全部照片', '摄影档案')
  const search = page.getByLabel('搜索当前栏目')
  await search.fill(activity)
  await page.getByText('共 6 项', { exact: true }).waitFor()
  await pause(page)
  await button(page, '本页全选').click()
  await pause(page)
  await button(page, '移动到').click()
  const dialog = page.getByRole('dialog', { name: '移动到' })
  await button(dialog, '小小摄影师').click()
  await dialog.getByLabel('作品类别').selectOption('daily')
  await dialog.getByLabel('摄影分类（可选）').fill('夏日观察')
  await dialog.getByLabel('移至日期相册').fill('2025-07-17')
  await capture(page, 'move')
  await button(dialog, '确认移动').click()
  await page.getByText(/已移动 6 张照片/).waitFor()
  assert.equal(count.get('cms_move_photos'), 1)
  const moved = await live()
  assert.equal(moved.length, 6)
  assert.ok(
    moved.every(
      (p) =>
        p.photographerType === 'child' &&
        p.albumId === '2025-07-17' &&
        p.takenAt === p.albumId &&
        p.title.includes(p.takenAt) &&
        !('captionIndex' in p) &&
        p.teacherGroup === 'daily' &&
        p.category === '夏日观察' &&
        p.src === first.find((before) => before.id === p.id)?.src,
    ),
  )
  await pause(page, 1100)
  await navigate(page, '上传照片', '摄影档案')
  await pick(page).setInputFiles(files.slice(0, 6))
  await page.getByText('待导入 0 张').waitFor()
  assert.equal(await page.locator('[data-upload-state="duplicate"]').count(), 6)
  await capture(page, 'duplicates')
  await button(page, /跳过库中已有/).click()
  await navigate(page, '全部照片', '摄影档案')
  await search.fill(activity)
  await page.getByText('共 6 项', { exact: true }).waitFor()
  await button(page, '本页全选').click()
  await button(page, '移入回收站').click()
  await pause(page, 800)
  await button(page, '确认移入回收站').click()
  await page.getByText(/已完成“移入回收站”/).waitFor()
  assert.equal((await live()).length, 0)
  await pause(page)
  await navigate(page, '回收站', '系统管理')
  await search.fill(activity)
  await page.getByText('共 6 项', { exact: true }).waitFor()
  await page.locator('tbody input[type=checkbox]').first().check()
  await page.locator('tbody input[type=checkbox]').nth(1).check()
  await capture(page, 'trash')
  await page.locator('.cms-record-actions').getByText('恢复为草稿').click()
  await page.getByText(/已恢复 2 项为草稿/).waitFor()
  await pause(page)
  await navigate(page, '上传照片', '摄影档案')
  await pick(page).setInputFiles(files.slice(0, 6))
  await button(page, '批量恢复并导入（4）').waitFor()
  await button(page, '周老师的镜头').click()
  await capture(page, 'recover')
  await button(page, '批量恢复并导入（4）').click()
  await page.getByText(/已恢复 4 张照片为草稿/).waitFor()
  await pause(page)
  await button(page, '预览并发布本批照片').click()
  await review.locator('.cms-upload-review img').first().waitFor()
  assert.equal(await review.locator('input:checked').count(), 0)
  assert.ok(await review.locator('.cms-upload-consent input').isDisabled())
  await capture(page, 'private')
  await button(review, '保留为草稿').click()
  assert.equal(writes.length, 30)
  assert.equal(count.get('cms_restore_photos'), 2)
  assert.equal((await live()).length, 0)
  await pause(page)
  assert.deepEqual(issues, [])
  console.log(
    JSON.stringify({ viewport, derivatives: writes.length, calls: Object.fromEntries(count), issues }),
  )
  await ctx.close()
  if (video) await video.saveAs(join(ARTIFACT_DIR, mobile ? 'admin-phone.webm' : 'admin.webm'))
} catch (e) {
  if (page && !page.isClosed() && ARTIFACT_DIR) {
    console.error(
      await page
        .locator('.cms-main')
        .innerText()
        .catch(() => ''),
    )
    await page.screenshot({ path: join(ARTIFACT_DIR, 'error.png') })
  }
  throw e
} finally {
  await browser.close()
}
