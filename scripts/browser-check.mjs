import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { mockArchive, themes } from '../src/data/mock.ts'

const site = new URL(process.env.BASE_URL || 'http://127.0.0.1:5173')
const baseURL = site.origin
const sitePath = route => site.pathname.replace(/\/$/, '') + route
const screenshots = process.env.ARTIFACT_DIR
const executablePath = process.env.CHROMIUM_PATH || [
  chromium.executablePath(), '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
].find(existsSync)
if (screenshots) await mkdir(screenshots, { recursive: true })
const browser = await chromium.launch({ executablePath, headless: true })
const errors = []
const { children, photos, albums } = mockArchive
const desktop = await browser.newPage({ baseURL, viewport: { width: 1920, height: 1080 }, locale: 'zh-CN', reducedMotion: 'reduce' })
const mobile = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'zh-CN', reducedMotion: 'reduce' })
for (const page of [desktop, mobile]) {
  page.setDefaultTimeout(8000)
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    const url = new URL(response.url())
    if (url.origin === baseURL && (response.status() >= 400 || !url.pathname.startsWith(sitePath('/')))) {
      errors.push(response.status() + ' ' + response.url())
    }
  })
}

const tiles = page => page.getByRole('button', { name: /^放大查看/ })

async function openNavigation(page) {
  await page.getByRole('button', { name: /菜单|导航/ }).first().click()
  const navigation = page.getByRole('navigation').filter({ has: page.getByRole('link', { name: '首页', exact: true }) }).first()
  await navigation.waitFor()
  return navigation
}

async function navigate(page, label) {
  const navigation = await openNavigation(page)
  await navigation.getByRole('link', { name: label, exact: true }).click()
}

async function assertGallery(page, expected) {
  if (expected.length) {
    await page.getByRole('button', {name:'放大查看《' + expected[0].title + '》', exact:true}).waitFor()
  }
  await page.waitForFunction(count => document.querySelectorAll('button[aria-label^="放大查看"]').length === count, expected.length)
  const labels = await tiles(page).evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')))
  assert.deepEqual(labels.sort(), expected.map(photo => '放大查看《' + photo.title + '》').sort(), page.url())
}

async function checkLayout(page, screenshotName) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(Array.from(document.images, async img => {
      img.loading = 'eager'
      await img.decode()
      if (!img.naturalWidth) throw new Error('照片无法载入 ' + img.src)
    }))
  })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 1, page.url() + ' 横向溢出 ' + overflow + 'px')
  if (screenshots && screenshotName) {
    await page.screenshot({ path: join(screenshots, screenshotName + '.png'), animations: 'disabled' })
  }
}

async function checkCinematicOpening() {
  const page = await browser.newPage({ baseURL, viewport: { width: 1366, height: 768 } })
  // Hold the sharp exposure after HTML and CSS have loaded, as on a cold connection.
  const firstPhoto = photos.find(photo => photo.openingCrop)
  assert.ok(firstPhoto)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: 4 })
    Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: 8 })
  })
  let releasePhoto
  const heldPhoto = new Promise(resolve => { releasePhoto = resolve })
  const imageRoute = url => url.pathname.endsWith('/' + firstPhoto.id + '.webp')
  await page.route(imageRoute, async route => {
    await heldPhoto
    await route.continue()
  })
  try {
    await page.goto(sitePath('/'), { waitUntil: 'domcontentloaded' })
    assert.equal(await page.locator('html').getAttribute('data-film-opening'), 'waiting')
    assert.equal(await page.locator('#root').evaluate(node => getComputedStyle(node).visibility), 'hidden')
    releasePhoto()
    // Observe an actual intermediate optical state before any visibility assertion scrolls.
    await page.waitForFunction(() => {
      const soft = document.querySelector('.intro-soft-focus')
      const title = document.querySelector('.reel-name')
      return document.documentElement.dataset.filmOpening === 'playing' && soft && title &&
        Number(getComputedStyle(soft).opacity) >= .13 &&
        Number(getComputedStyle(title).opacity) < .12
    })
    await page.waitForFunction(() => !document.documentElement.dataset.filmOpening)
    assert.ok(await page.getByRole('button', { name: '打开导航' }).isVisible())
    assert.equal(await page.locator('.intro-lens').evaluate(node => getComputedStyle(node).transform), 'none')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('region', { name: '封面摄影作品' }).waitFor()
    assert.equal(await page.locator('html').getAttribute('data-film-opening'), null)
  } finally {
    releasePhoto()
    await page.close()
  }
}

// Verify reversal on a known motion-capable profile even when the CI runner reports few cores.
async function checkScrollFocus(page) {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const scene = page.locator('#perspectives[data-scroll-profile="full"]')
  await scene.waitFor()
  const top = await scene.evaluate(element => element.getBoundingClientRect().top + scrollY)
  const focus = '.water-teacher-shot .water-soft'
  const waitForExposure = async (min, max) => {
    await page.waitForFunction(({ selector, min, max }) => {
      const opacity = parseFloat(getComputedStyle(document.querySelector(selector)).opacity)
      return opacity >= min && opacity <= max
    }, { selector: focus, min, max })
  }
  await page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), top)
  await waitForExposure(0, .03)
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await waitForExposure(.6, 1)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await scene.waitFor({ state: 'detached' })
  await waitForExposure(0, 0)
}

try {
  await checkCinematicOpening()
  console.log('✓ 冷启动开场等待原图解码，暗处显影，同一会话刷新时直接进入')
  await desktop.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: 4 })
    Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: 8 })
  })
  await desktop.goto(sitePath('/'))
  await desktop.getByRole('heading', { name: '童年有光', exact: true }).waitFor()
  await checkLayout(desktop, 'desktop-home')
  const favicon = await desktop.locator('link[rel="icon"]').getAttribute('href')
  assert.ok(new URL(favicon, site).pathname.startsWith(sitePath('/')))
  assert.ok((await desktop.request.get(favicon)).ok())
  const cover = desktop.getByRole('region', { name: '封面摄影作品' })
  await checkScrollFocus(desktop)
  console.log('✓ 前行显影、反向复现与减少动态时的静态照片')
  const firstCover = await cover.locator('img[data-cover-photo]').getAttribute('src')
  await cover.getByRole('button', {name:'下一张封面'}).click()
  assert.notEqual(await cover.locator('img[data-cover-photo]').getAttribute('src'), firstCover)
  await cover.getByRole('button', {name:'上一张封面'}).click()
  assert.equal(await cover.locator('img[data-cover-photo]').getAttribute('src'), firstCover)
  // The upright work must keep its original bounds both on the wall and after a viewer round trip.
  const upright = photos.find(photo => photo.home && photo.height > photo.width)
  assert.ok(upright, '主展包含竖幅日常照片')
  const uprightChoice = cover.locator('[data-select-photo="' + upright.id + '"]')
  await uprightChoice.click()
  assert.equal(await uprightChoice.getAttribute('aria-pressed'), 'true')
  const activeWork = cover.locator('[data-cover-photo]')
  const uprightBounds = await activeWork.evaluate(async image => {
    await image.decode()
    const { width, height } = image.getBoundingClientRect()
    return { width, height, ratio: image.naturalWidth / image.naturalHeight, fit: getComputedStyle(image).objectFit }
  })
  assert.ok(uprightBounds.width > 0 && (uprightBounds.fit === 'contain' || Math.abs(uprightBounds.width / uprightBounds.height - uprightBounds.ratio) < .005))
  await cover.getByRole('button', {name: '放大查看《' + upright.title + '》'}).click()
  const coverViewer = desktop.getByRole('dialog', {name: '照片放大浏览'})
  await coverViewer.waitFor()
  await coverViewer.getByRole('button', { name: '全屏欣赏', exact: true }).click()
  await desktop.waitForFunction(() => document.fullscreenElement !== null)
  await coverViewer.getByRole('button', { name: '退出全屏欣赏', exact: true }).click()
  await desktop.waitForFunction(() => document.fullscreenElement === null)
  await desktop.keyboard.press('ArrowRight')
  const lastWork = await coverViewer.locator('.photo-stage img').getAttribute('data-photo-transition')
  assert.notEqual(lastWork, upright.id)
  await desktop.keyboard.press('Escape')
  await coverViewer.waitFor({ state: 'hidden' })
  assert.equal(await activeWork.getAttribute('data-photo-transition'), lastWork)
  assert.ok(await activeWork.evaluate(image => image.closest('button') === document.activeElement))
  await navigate(desktop, '写给未来')
  await desktop.waitForURL('**/#future')
  await desktop.waitForFunction(() => {
    const r = document.getElementById('future')?.getBoundingClientRect()
    return r && r.top >= -1 && r.top < innerHeight
  })
  await desktop.getByRole('button', { name: '回到顶部' }).click()
  await desktop.waitForFunction(() => scrollY === 0)
  const datesOnFilm = desktop.locator('#memories [data-memory-date]')
  const albumDoor = desktop.locator('#memories .dayframe-album')
  assert.ok(await datesOnFilm.count() > 1)
  const originalDate = await albumDoor.getAttribute('href')
  await desktop.locator('#memories [data-memory-date][aria-pressed="false"]').first().click()
  assert.notEqual(await albumDoor.getAttribute('href'), originalDate)
  await albumDoor.click()
  assert.ok(albums.some(album => desktop.url().includes('/albums/' + album.id)))
  await desktop.goBack()
  await desktop.locator('#memories').waitFor()
  const filmDates = await desktop.locator(`main a[href^="${sitePath('/albums/')}"]`).evaluateAll(links => links.map(link => new URL(link.href).pathname.split('/').filter(Boolean).at(-1)))
  assert.ok(filmDates.length > 0, '首页可进入具体拍摄日')
  assert.ok(filmDates.every(id => albums.some(album => album.id === id)), '日期链接与档案一致')
  const nav = await openNavigation(desktop)
  for (const label of ['首页', '周老师的镜头', '小小摄影师', '时光相册', '成长小册']) {
    assert.ok(await nav.getByRole('link', { name: label, exact: true }).isVisible(), label)
  }

  await nav.getByRole('link', { name: '周老师的镜头' }).click()
  await desktop.waitForURL('**/teacher')
  const teachers = photos.filter(photo => photo.photographerType === 'teacher')
  await assertGallery(desktop, teachers)
  await checkLayout(desktop, 'desktop-teacher')
  const listView = desktop.getByRole('button', { name: '列表视图' })
  await listView.click()
  await desktop.waitForFunction(() => new URL(location.href).searchParams.get('view') === 'list')
  assert.ok((await desktop.reload()).ok())
  assert.equal(await listView.getAttribute('aria-pressed'), 'true')
  await assertGallery(desktop, teachers)
  await desktop.getByRole('button', { name: '网格视图' }).click()
  await desktop.waitForFunction(() => new URL(location.href).searchParams.get('view') !== 'list')
  await assertGallery(desktop, teachers)
  await tiles(desktop).first().click()
  const viewer = desktop.getByRole('dialog', { name: '照片放大浏览' })
  await viewer.waitFor()
  const firstTitle = await viewer.getByRole('heading').innerText()
  await desktop.keyboard.press('ArrowRight')
  assert.notEqual(await viewer.getByRole('heading').innerText(), firstTitle)
  await viewer.getByRole('button', { name: '上一张' }).click()
  assert.equal(await viewer.getByRole('heading').innerText(), firstTitle)
  await desktop.keyboard.press('Escape')
  await viewer.waitFor({ state: 'hidden' })
  const teacherTheme = desktop.getByRole('combobox', { name: '作品主题' })
  for (const theme of themes) {
    await teacherTheme.selectOption(theme)
    await assertGallery(desktop, teachers.filter(photo => photo.theme === theme))
  }
  const creation = teachers.find(photo => photo.creatorId)
  assert.ok(creation, '示例包含有创作者署名的作品')
  await teacherTheme.selectOption(creation.theme)
  await desktop.getByRole('button', {name:'放大查看《' + creation.title + '》', exact:true}).click()
  assert.ok(await viewer.getByText('作品创作者', { exact: true }).isVisible())
  assert.ok(await viewer.getByText('摄影者', { exact: true }).isVisible())
  assert.ok(await viewer.getByText(children.find(child => child.id === creation.creatorId).name, { exact: true }).isVisible())
  assert.ok(await viewer.getByText('周老师', { exact: true }).isVisible())
  await viewer.getByRole('button', {name: '关闭照片'}).click()
  console.log('✓ 五项导航、老师主题、网格与列表、左右切换、键盘关闭、摄影者和创作者署名')

  await navigate(desktop, '小小摄影师')
  const detailTool = desktop.getByRole('button', { name: /观察细节/ })
  const initialDetail = await detailTool.getAttribute('aria-pressed')
  await detailTool.click()
  assert.notEqual(await detailTool.getAttribute('aria-pressed'), initialDetail)
  await detailTool.click()
  assert.equal(await detailTool.getAttribute('aria-pressed'), initialDetail)
  const childPhotos = photos.filter(photo => photo.photographerType === 'child')
  await assertGallery(desktop, childPhotos)
  const work = childPhotos[0]
  const photographer = desktop.getByRole('combobox', { name: /小摄影师/ })
  const date = desktop.getByRole('combobox', { name: /拍摄日期/ })
  const theme = desktop.getByRole('combobox', { name: /作品主题/ })
  await photographer.selectOption(work.photographerId)
  await date.selectOption(work.takenAt)
  await theme.selectOption(work.theme)
  await assertGallery(desktop, childPhotos.filter(photo => photo.photographerId === work.photographerId && photo.takenAt === work.takenAt && photo.theme === work.theme))
  await desktop.reload()
  assert.equal(await date.inputValue(), work.takenAt)
  await desktop.getByRole('button', {name:'清除筛选'}).click()
  await assertGallery(desktop, childPhotos)
  console.log('✓ 孩子的独立作品、组合筛选、刷新恢复及清除筛选')

  await navigate(desktop, '时光相册')
  await checkLayout(desktop, 'desktop-albums')
  const dates = desktop.locator('nav[aria-label="按年月跳转"]')
  for (const prefix of ['year-', 'month-']) {
    const jump = dates.locator('a[href^="#' + prefix + '"]').last()
    const hash = await jump.getAttribute('href')
    await jump.click()
    assert.equal(new URL(desktop.url()).hash, hash)
    await desktop.waitForFunction(id => {
      const rect = document.getElementById(id)?.getBoundingClientRect()
      return rect && rect.top >= -1 && rect.top < innerHeight
    }, hash.slice(1))
  }
  await desktop.getByRole('button', {name:'孩子拍摄'}).click()
  const albumLink = desktop.locator(`a[href^="${sitePath('/albums/')}"]`).first()
  await albumLink.click()
  const selected = new URL(desktop.url())
  const id = selected.pathname.split('/').at(-1)
  assert.equal(selected.searchParams.get('source'), 'child')
  await assertGallery(desktop, childPhotos.filter(photo => photo.albumId === id))
  assert.ok((await desktop.reload()).ok())
  assert.equal(new URL(desktop.url()).searchParams.get('source'), 'child')
  await assertGallery(desktop, childPhotos.filter(photo => photo.albumId === id))
  await desktop.getByRole('button', {name:'全部照片'}).click()
  await assertGallery(desktop, photos.filter(photo => photo.albumId === id))
  console.log('✓ 年月跳转、日期相册、来源切换及完整照片数量')

  await navigate(desktop, '成长小册')
  const child = children[0]
  await desktop.locator(`a[href="${sitePath('/growth/' + child.id)}"]`).click()
  assert.ok((await desktop.reload()).ok())
  await desktop.getByText(child.wish, {exact:true}).waitFor()
  await desktop.getByText(child.letter, {exact:true}).waitFor()
  await assertGallery(desktop, photos.filter(photo => photo.subjectIds.includes(child.id)))
  await desktop.locator(`a[href^="${sitePath('/young-photographers?photographer=')}"]`).click()
  assert.equal(await photographer.inputValue(), child.id)
  await assertGallery(desktop, childPhotos.filter(photo => photo.photographerId === child.id))
  console.log('✓ 个人成长页、人物关联、小愿望及自己的作品入口')

  await desktop.emulateMedia({ reducedMotion: 'no-preference' })
  for (const route of ['/growth/', ...children.map(child => '/growth/' + child.id + '/')]) {
    await desktop.goto(sitePath(route))
    await desktop.locator('.memory-page[data-scroll-profile="full"]').waitFor()
    for (const viewport of [0, .55, 1.15]) {
      await desktop.evaluate(offset => scrollTo({ top: innerHeight * offset, behavior: 'instant' }), viewport)
      await desktop.waitForTimeout(180)
      const pageWidths = await desktop.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
      assert.equal(pageWidths[0], pageWidths[1], route + ' 的光影层不应拉宽页面')
    }
  }
  console.log('✓ 桌面成长目录和个人小册的动态侧光不会撑宽页面')

  await mobile.goto(sitePath('/'))
  await mobile.getByRole('heading', { name: '童年有光', exact:true }).waitFor()
  await checkLayout(mobile, 'mobile-home')
  await navigate(mobile, '周老师的镜头')
  await mobile.waitForURL('**/teacher')
  await tiles(mobile).first().click()
  await checkLayout(mobile, 'mobile-viewer')
  await mobile.getByRole('button', {name:'关闭照片'}).click()
  const routes = [
    '/teacher', '/young-photographers', '/albums', '/growth',
    ...children.map(item => '/growth/' + item.id),
    ...albums.map(album => '/albums/' + album.id),
  ]
  for (const route of routes) {
    assert.ok((await mobile.goto(sitePath(route))).ok(), route)
    await mobile.locator('h1').waitFor()
    await checkLayout(mobile, 'mobile-' + route.slice(1).replaceAll('/', '-'))
  }
  console.log('✓ 390px 手机导航、灯箱、五个页面及两类详情页布局与图片解码')
  await mobile.setViewportSize({ width: 320, height: 700 })
  await mobile.goto(sitePath('/'))
  await mobile.getByRole('heading', {name:'童年有光', exact:true}).waitFor()
  await checkLayout(mobile, 'mobile-home-narrow')
  console.log('✓ 320px 窄屏首页无横向溢出')
  assert.deepEqual(errors, [], '浏览器错误')
} finally {
  await browser.close()
}
