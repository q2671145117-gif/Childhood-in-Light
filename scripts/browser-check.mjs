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
  const navigation = page.getByRole('navigation', { name: '展览目录导航', exact: true })
  await navigation.waitFor()
  return navigation
}

async function navigate(page, label) {
  const navigation = await openNavigation(page)
  await navigation.getByRole('link', { name: label, exact: true }).click()
}

async function assertGallery(page, expected, scope = 'main') {
  const container = page.locator(scope)
  if (expected.length) {
    await container.getByRole('button', {name:'放大查看《' + expected[0].title + '》', exact:true}).waitFor()
  }
  await page.waitForFunction(({ scope, count }) => document.querySelector(scope)?.querySelectorAll('button[aria-label^="放大查看"]').length === count,
    { scope, count: expected.length })
  const labels = await tiles(container).evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')))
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

const originalFrame = page => page.frameLocator('#gallery-original-frame')

async function checkOriginalRoom(page, expected, title) {
  const frame = originalFrame(page)
  await frame.locator('#opening h1').waitFor()
  assert.equal((await frame.locator('#opening h1').innerText()).trim(), title)
  const expectedIds = new Set(expected.map(photo => photo.id))
  const intro = await frame.locator('#opening .gallery__grid [data-photo-id]').evaluateAll(
    elements => elements.map(element => element.dataset.photoId))
  assert.ok(intro.length > 0 && intro.every(id => expectedIds.has(id)), title + ' 开场作品来源')
  assert.equal(intro.length, 12, title + ' 开场十二个图位均已取图')
  const stops = await frame.locator('#opening .gallery__grid [tabindex="0"]').evaluateAll(
    elements => elements.map(element => element.dataset.photoId))
  assert.deepEqual(stops, [...new Set(intro)], title + ' 开场每幅作品只停留一次')
  const cells = frame.locator('#opening .gallery__grid .gallery__item')
  assert.equal(await cells.count(), 12, title + ' 保留十二个正方形展位')
  assert.ok(await cells.evaluateAll(items => items.every(
    item => item.offsetWidth > 0 && Math.abs(item.offsetHeight - item.offsetWidth) <= 1)), title + ' 原版 1:1 容器')
  await frame.locator('#opening img[src]').evaluateAll(images => Promise.all(images.map(image => image.decode())))
  await frame.locator('#works [data-photo-id]').first().waitFor({state:'attached'})
  const workIds = await frame.locator('#works [data-photo-id]').evaluateAll(elements => elements.map(element => element.dataset.photoId))
  assert.deepEqual(new Set(workIds), expectedIds, title + ' 完整展厅测试目录')
  const teacher = expected[0].photographerType === 'teacher'
  assert.equal(workIds.length, teacher ? 182 : 80, title + ' 原版图位全部绑定')
  assert.equal(await frame.locator('#works [data-photo-id][tabindex="0"]').count(), expectedIds.size, title + ' 键盘跳过重复图位')
  assert.ok(await page.getByRole('banner').isHidden(), title + ' 艺术画面独占视口')
  return frame
}

// Exercise the actual iframe entry with a catalogue large enough to cross a second edition.
async function checkRapidAppend() {
  for (const [kind, source, capacity] of [['teacher', 'teacher', 42], ['young', 'child', 21]]) {
    const page = await browser.newPage({baseURL, reducedMotion:'reduce'})
    try {
      const total = 2 * capacity + 1
      const example = photos.find(photo => photo.photographerType === source)
      const records = Array.from({length:total}, (_, i) => ({
        ...example, id:kind + '-' + i, src:sitePath('/exhibit/thumbs/' + example.id + '.webp'),
      }))
      await page.goto(sitePath('/gallery/index.html'))
      await page.evaluate(({kind, works}) => {
        window.mountOriginalGallery({kind, title:'展厅测试', economy:true, opening:works.slice(0,12), works,
          open() {}, navigate() {}})
      }, {kind, works:records})
      const selector = '#works [data-photo-id]'
      const ids = () => page.locator(selector).evaluateAll(items => [...new Set(items.map(item => item.dataset.photoId))])
      assert.equal((await ids()).length, capacity)
      // Do not wait between two successive visits to the sentinel: native input can
      // advance again before an IntersectionObserver has delivered a leave callback.
      for (const target of [capacity * 2, total]) {
        await page.evaluate(() => scrollTo({top:document.documentElement.scrollHeight, behavior:'instant'}))
        await page.waitForFunction(({selector, target}) =>
          new Set([...document.querySelectorAll(selector)].map(item => item.dataset.photoId)).size >= target,
        {selector, target})
      }
      assert.deepEqual(new Set(await ids()), new Set(records.map(photo => photo.id)))
    } finally {
      await page.close()
    }
  }
}

async function openFirstArtPhoto(page, frame) {
  const original = frame.locator('#opening .block--intro [data-photo-id]').first()
  const id = await original.getAttribute('data-photo-id')
  await original.click()
  const viewer = page.getByRole('dialog', {name:'照片放大浏览'})
  await viewer.waitFor()
  assert.equal(await viewer.locator('.photo-stage img').getAttribute('data-photo-transition'), id)
  return viewer
}

async function checkGalleryNavigation(page) {
  const masthead = page.getByRole('banner')
  const controls = page.locator('.exhibit-tools')
  assert.equal(await masthead.evaluate(element => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)')
  assert.equal(await controls.evaluate(element => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)')
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
  try {
    await page.waitForFunction(() => {
      const navigation = document.querySelector('.masthead')
      const filters = document.querySelector('.exhibit-tools')
      return navigation?.getBoundingClientRect().bottom <= 0 && filters?.getBoundingClientRect().bottom <= 0
    })
  } finally {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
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
    const waitingAppearance = await page.locator('#root').evaluate(node => {
      const style = getComputedStyle(node)
      return { visibility: style.visibility, opacity: Number(style.opacity) }
    })
    assert.deepEqual(waitingAppearance, { visibility: 'hidden', opacity: 0 })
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
    await page.getByRole('region', { name: '童年记忆空间' }).waitFor()
    assert.equal(await page.locator('html').getAttribute('data-film-opening'), null)
  } finally {
    releasePhoto()
    await page.close()
  }
}

// Reverse the orbit to a measured position and compare the focus of the same photographic plane.
async function checkScrollFocus(page) {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const scene = page.locator('.depth-journey[data-scroll-profile="full"]')
  await scene.waitFor()
  assert.equal(await page.getByRole('banner').evaluate(element => getComputedStyle(element).position), 'fixed')
  const camera = () => scene.evaluate(element => Number(element.dataset.camera))
  const geometry = () => scene.locator('.depth-print[data-active-print="true"]').evaluate(print => ({
    id: print.querySelector('img')?.dataset.photoTransition,
    transform: getComputedStyle(print).transform,
  }))
  const first = await geometry()
  const end = await scene.evaluate(element => element.offsetHeight - innerHeight)
  assert.ok(end > page.viewportSize().height * 2)
  const target = Math.round(end * .38)
  const seek = async value => {
    await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), value)
    await page.waitForTimeout(850)
  }
  await seek(target)
  const inward = await geometry()
  const forward = await camera()
  assert.ok(forward > 1)
  assert.notEqual(inward.id, first.id)
  assert.match(inward.transform, /^matrix3d/)
  await seek(Math.round(end * .66))
  assert.ok((await camera()) > forward + .5)
  await seek(target)
  assert.ok(Math.abs((await camera()) - forward) < .04)
  assert.deepEqual(await geometry(), inward)
  await seek(0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await scene.waitFor({ state: 'detached' })
  await page.locator('#opening article').waitFor()
}

async function checkFutureArrival(page, childId) {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(sitePath('/growth/' + childId + '/'))
  await page.locator('.growing-journal h1').waitFor()
  await navigate(page, '写给未来')
  await page.waitForURL('**/#future')
  // The scroll position alone can be correct while a newly mounted camera still shows the opening.
  await page.waitForFunction(() => {
    const journey = document.querySelector('.depth-journey')
    const photo = journey?.querySelector('[data-active-print="true"] img[data-photo-transition]')
    return journey?.dataset.activeBeat === 'future' && photo?.dataset.photoTransition === 'clouds' &&
      Number(journey.dataset.camera) > 4.92
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
}

try {
  await checkCinematicOpening()
  console.log('✓ 冷启动开场等待原图解码，暗处显影，同一会话刷新时直接进入')
  await desktop.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: 4 })
    Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: 8 })
  })
  await desktop.goto(sitePath('/'))
  await desktop.locator('main h1').waitFor({ state: 'attached' })
  assert.equal(await desktop.locator('main h1').textContent(), '童年有光')
  await checkLayout(desktop, 'desktop-home')
  const favicon = await desktop.locator('link[rel="icon"]').getAttribute('href')
  assert.ok(new URL(favicon, site).pathname.startsWith(sitePath('/')))
  assert.ok((await desktop.request.get(favicon)).ok())
  await checkScrollFocus(desktop)
  console.log('✓ 三维摄影移近、返回相同位置复现，并支持减少动态效果')
  const title = photos.find(photo => photo.id === 'pinwheel').title
  const original = desktop.locator('#opening').getByRole('button', { name: '放大查看《' + title + '》', exact: true })
  await original.click()
  const coverViewer = desktop.getByRole('dialog', {name: '照片放大浏览'})
  await coverViewer.waitFor()
  await coverViewer.getByRole('button', { name: '全屏欣赏', exact: true }).click()
  await desktop.waitForFunction(() => document.fullscreenElement !== null)
  await coverViewer.getByRole('button', { name: '退出全屏欣赏', exact: true }).click()
  await desktop.waitForFunction(() => document.fullscreenElement === null)
  await desktop.keyboard.press('ArrowRight')
  assert.notEqual(await coverViewer.locator('.photo-stage img').getAttribute('data-photo-transition'), 'pinwheel')
  await desktop.keyboard.press('Escape')
  await coverViewer.waitFor({ state: 'hidden' })
  assert.ok(await original.evaluate(element => element === document.activeElement))
  await navigate(desktop, '写给未来')
  await desktop.waitForURL('**/#future')
  await desktop.waitForFunction(() => {
    const r = document.getElementById('future')?.getBoundingClientRect()
    return r && r.top >= -1 && r.top < innerHeight
  })
  const memories = desktop.locator('#memories a[href*="/albums/"]')
  const selectedAlbum = await memories.getAttribute('href')
  assert.ok(albums.some(album => selectedAlbum.endsWith('/' + album.id)), selectedAlbum)
  await memories.click()
  await desktop.waitForURL(new URL(selectedAlbum, site).href)
  await desktop.goBack()
  await desktop.locator('#memories').waitFor()
  const nav = await openNavigation(desktop)
  for (const label of ['首页', '周老师的镜头', '小小摄影师', '时光相册', '成长小册']) {
    assert.ok(await nav.getByRole('link', { name: label, exact: true }).isVisible(), label)
  }

  await nav.getByRole('link', { name: '周老师的镜头' }).click()
  await desktop.waitForURL('**/teacher')
  const teachers = photos.filter(photo => photo.photographerType === 'teacher')
  const teacherArt = await checkOriginalRoom(desktop, teachers, '周老师的镜头')
  await checkLayout(desktop, 'desktop-teacher')
  const firstArtViewer = await openFirstArtPhoto(desktop, teacherArt)
  await desktop.keyboard.press('Escape')
  await firstArtViewer.waitFor({state:'hidden'})
  await teacherArt.locator('[data-action="list"]').first().click()
  const listView = desktop.getByRole('button', { name: '列表视图' })
  await desktop.waitForFunction(() => new URL(location.href).searchParams.get('view') === 'list')
  assert.ok((await desktop.reload()).ok())
  assert.equal(await listView.getAttribute('aria-pressed'), 'true')
  await assertGallery(desktop, teachers)
  await checkGalleryNavigation(desktop)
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
  await desktop.getByRole('button', { name: '查找与筛选' }).click()
  const teacherTheme = desktop.getByRole('combobox', { name: '作品主题' })
  for (const theme of themes) {
    await teacherTheme.selectOption(theme)
    await assertGallery(desktop, teachers.filter(photo => photo.theme === theme))
  }
  const creation = teachers.find(photo => photo.creatorId)
  assert.ok(creation, '示例包含有创作者署名的作品')
  await teacherTheme.selectOption(creation.theme)
  await desktop.getByRole('button', {name:'放大查看《' + creation.title + '》', exact:true}).click()
  await viewer.getByRole('button', {name:'展开照片信息', exact:true}).click()
  assert.ok(await viewer.getByText('作品创作者', { exact: true }).isVisible())
  assert.ok(await viewer.getByText('摄影者', { exact: true }).isVisible())
  assert.ok(await viewer.getByText(children.find(child => child.id === creation.creatorId).name, { exact: true }).isVisible())
  assert.ok(await viewer.getByText('周老师', { exact: true }).isVisible())
  await viewer.getByRole('button', {name: '关闭照片'}).click()
  console.log('✓ 五项导航、老师主题、网格与列表、左右切换、键盘关闭、摄影者和创作者署名')

  await navigate(desktop, '小小摄影师')
  const childPhotos = photos.filter(photo => photo.photographerType === 'child')
  const childArt = await checkOriginalRoom(desktop, childPhotos, '小小摄影师')
  await childArt.locator('[data-action="skip"]').first().click()
  await desktop.waitForFunction(() => {
    const frame = document.querySelector('#gallery-original-frame')
    const works = frame?.contentDocument?.getElementById('works')
    return works && frame.contentWindow.scrollY > 0 && works.getBoundingClientRect().top < frame.clientHeight
  })
  await childArt.locator('[data-action="grid"]').first().click()
  await desktop.getByRole('button', {name:'查找与筛选'}).click()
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
  await checkRapidAppend()
  console.log('✓ 双展厅连续快速滚过两个作品批次，直到最后一幅')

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
  await assertGallery(desktop, photos.filter(photo => photo.subjectIds.includes(child.id)), '#journal-portraits')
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

  await checkFutureArrival(desktop, child.id)
  await checkFutureArrival(mobile, child.id)
  console.log('✓ 桌面和手机从成长小册跳至写给未来后直接显示云朵，无需再滚动')

  await mobile.goto(sitePath('/'))
  await mobile.locator('main h1').waitFor({ state: 'attached' })
  await checkLayout(mobile, 'mobile-home')
  await navigate(mobile, '周老师的镜头')
  await mobile.waitForURL('**/teacher')
  await openFirstArtPhoto(mobile, await checkOriginalRoom(mobile, teachers, '周老师的镜头'))
  await checkLayout(mobile, 'mobile-viewer')
  await mobile.getByRole('button', {name:'关闭照片'}).click()
  const routes = [
    '/teacher', '/young-photographers', '/albums', '/growth', '/search', '/updates',
    ...children.map(item => '/growth/' + item.id),
    ...albums.map(album => '/albums/' + album.id),
  ]
  for (const route of routes) {
    assert.ok((await mobile.goto(sitePath(route))).ok(), route)
    if (route === '/teacher' || route === '/young-photographers') await originalFrame(mobile).locator('#opening h1').waitFor()
    else await mobile.locator('h1').waitFor()
    await checkLayout(mobile, 'mobile-' + route.slice(1).replaceAll('/', '-'))
  }
  console.log('✓ 390px 手机导航、灯箱、五个页面及两类详情页布局与图片解码')
  await mobile.setViewportSize({ width: 320, height: 700 })
  await mobile.goto(sitePath('/'))
  await mobile.locator('main h1').waitFor({ state: 'attached' })
  await checkLayout(mobile, 'mobile-home-narrow')
  console.log('✓ 320px 窄屏首页无横向溢出')
  assert.deepEqual(errors, [], '浏览器错误')
} finally {
  await browser.close()
}
