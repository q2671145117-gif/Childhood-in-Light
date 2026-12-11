import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const {
  BASE_URL,
  CHROMIUM_PATH,
  ADMIN_TEST_EMAIL,
  ADMIN_TEST_PASSWORD,
  ARTIFACT_DIR,
  ALLOW_SYNTHETIC_DRAFT,
} = process.env
assert.ok(
  BASE_URL && ADMIN_TEST_EMAIL && ADMIN_TEST_PASSWORD && ARTIFACT_DIR,
  'Specify BASE_URL, ADMIN_TEST_EMAIL, ADMIN_TEST_PASSWORD and ARTIFACT_DIR',
)
const base = new URL(BASE_URL.endsWith('/') ? BASE_URL : BASE_URL + '/')
const testingLocal = ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)
if (ALLOW_SYNTHETIC_DRAFT === '1') assert.ok(testingLocal, 'Synthetic draft tests only run on loopback')
await mkdir(ARTIFACT_DIR, { recursive: true })
const browser = await chromium.launch({ executablePath: CHROMIUM_PATH || undefined })
const results = []
const settings = { ignoreHTTPSErrors: testingLocal, locale: 'zh-CN' }
const dashboard = 'admin/#dashboard'
const studio = 'admin/#home'
const issues = []
const waitFor = async (fn, message) => {
  for (let i = 0; i < 35; i++) {
    if (await fn()) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(message)
}
const frameTitle = '首页草稿真实画布'
const canvas = (p) =>
  p.frameLocator('iframe[title="' + frameTitle + '"]').locator('.depth-journey')
const box = async (loc) => {
  const dims = await loc.boundingBox()
  assert.ok(dims)
  return {
    x: Math.round(dims.x),
    y: Math.round(dims.y),
    w: Math.round(dims.width),
    h: Math.round(dims.height),
  }
}
const screen = (p) => p.locator('.studio-canvas .studio-screen').first()
const findButton = (p, name) => p.getByRole('button', { name, exact: typeof name === 'string' })
const screenshot = (p, file) => p.screenshot({ path: join(ARTIFACT_DIR, file), animations: 'disabled' })
const administer = async (width, height, mobile = false) => {
  const ctx = await browser.newContext({
    ...settings,
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: 1,
  })
  if (testingLocal)
    await ctx.route(
      /^(?:https?|wss?):\/\/(?!127\.0\.0\.1(?::|\/)|localhost(?::|\/)|\[::1\](?::|\/))/,
      (r) => r.abort(),
    )
  const page = await ctx.newPage()
  page.setDefaultTimeout(7000)
  page.on('pageerror', (e) => issues.push(e.message))
  await page.goto(new URL(dashboard, base).href)
  await page.getByLabel('管理员邮箱').fill(ADMIN_TEST_EMAIL)
  await page.getByLabel('密码', { exact: true }).fill(ADMIN_TEST_PASSWORD)
  await findButton(page, '登录工作台').click()
  await page.locator('.cms-shell').waitFor()
  return { page, ctx }
}
const pickPoint = (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect()
    for (const [x, y] of [
      [0.54, 0.68],
      [0.3, 0.69],
      [0.7, 0.55],
      [0.45, 0.45],
      [0.15, 0.55],
    ]) {
      const hit = document.elementFromPoint(r.x + x * r.width, r.y + y * r.height)
      if (hit && el.contains(hit)) return [x, y]
    }
    throw new Error('选中图层时没有可点击区域')
  })
const drag = async (p, control, deltaX, deltaY, startAt = [0.5, 0.5]) => {
  const start = await control.boundingBox()
  assert.ok(start)
  const x = start.x + start.width * startAt[0],
    y = start.y + start.height * startAt[1]
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + deltaX, y + deltaY, { steps: 8 })
  await p.mouse.up()
}
async function verifyStudio(p, state) {
  const studio = p.locator('.studio')
  const group = p.locator('.studio-viewbar')
  const panelSlots = [
    ['left', '章节与图层'],
    ['right', '属性'],
    ['film', '摄影作品'],
  ]
  const viewport = p.locator('.studio-viewport').first()
  const controls = (element) => findButton(group, element)
  const dims = []
  for (const [key, label] of panelSlots) {
    const button = controls(label)
    const panel = p.locator('#studio-' + key)
    const open = (await studio.getAttribute('data-' + key)) === 'true'
    if (!open) await button.click()
    assert.ok(await panel.isVisible(), label)
    const before = await box(viewport)
    await button.click()
    await panel.waitFor({ state: 'hidden' })
    const after = await box(viewport)
    assert.ok(key === 'film' ? after.h > before.h : after.w > before.w, label + ' 未归还画布空间')
    dims.push({ key, before, after })
    if (open) await button.click()
  }
  for (const [key, label] of panelSlots) {
    const button = controls(label)
    if ((await studio.getAttribute('data-' + key)) !== 'true') await button.click()
    const control = p.locator('.studio-resize-' + key)
    const before = Number(await control.getAttribute('aria-valuenow'))
    await drag(p, control, key === 'left' ? 36 : key === 'right' ? -32 : 0, key === 'film' ? -32 : 0)
    const after = Number(await control.getAttribute('aria-valuenow'))
    assert.ok(after > before, key + ' 手柄未调整尺寸')
    await control.dblclick()
    if (key === 'film') await button.click()
  }
  state.panels = dims
  const stage = p.locator('.studio-canvas').first()
  const zoom = stage.getByLabel('画布缩放比例')
  const fit = await zoom.innerText()
  await stage.getByRole('button', { name: '100% 实际尺寸', exact: true }).click()
  assert.equal(await zoom.innerText(), '100%')
  const first = await box(screen(p))
  await stage.getByRole('button', { name: '拖动画布', exact: true }).click()
  await drag(p, stage.locator('.studio-pan-surface'), 41, 31)
  const last = await box(screen(p))
  assert.ok(first.x !== last.x || first.y !== last.y)
  await stage.getByRole('button', { name: '拖动画布', exact: true }).click()
  await stage.getByRole('button', { name: '缩小画布', exact: true }).click()
  assert.ok(parseInt(await zoom.innerText(), 10) < 100)
  await stage.getByRole('button', { name: '放大画布', exact: true }).click()
  await stage.getByRole('button', { name: '适应工作区', exact: true }).click()
  assert.equal(await zoom.innerText(), fit)
  await stage.getByRole('button', { name: '全屏预览', exact: true }).click()
  await waitFor(() => p.evaluate(() => !!document.fullscreenElement), '未进入原生全屏')
  await p.evaluate(() => document.exitFullscreen())
  const f = p.frameLocator('iframe[title="' + frameTitle + '"]')
  for (const [label, width] of [
    ['平板', 820],
    ['手机', 390],
    ['电脑', 1440],
  ]) {
    await findButton(p, label).click()
    await waitFor(
      () => f.locator('html').evaluate((el, expected) => el.clientWidth === expected, width),
      '设备视口未切换',
    )
  }
  // Full scrolling uses the real public renderer in the draft iframe.
  await findButton(p, '预览').click()
  await f.locator('#future').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }))
  await f.locator('.depth-journey[data-active-beat="future"]').waitFor()
  await f.locator('#opening').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }))
  await f.locator('.depth-journey[data-active-beat="opening"]').waitFor()
  await findButton(p, '编辑').click()
  state.zoomPanFullscreenAndScroll = true
  const main = f
    .locator('.depth-world [data-curation-chapter="opening"][data-curation-layer="main"]')
    .first()
  const title = f.locator('[data-curation-text="title"]').first()
  const point = await pickPoint(main)
  const target = await main.boundingBox()
  const hit = { x: target.x + target.width * point[0], y: target.y + target.height * point[1] }
  await p.mouse.click(hit.x, hit.y)
  await p.locator('#studio-right').getByRole('slider', { name: '大小', exact: true }).waitFor()
  await screenshot(p, 'editor-selected.png')
  await p.mouse.dblclick(hit.x, hit.y)
  await p.locator('#studio-film').waitFor({ state: 'visible' })
  await controls('摄影作品').click()
  await title.dblclick()
  const field = p.locator('#studio-right [data-studio-text-entry]')
  await field.waitFor()
  await waitFor(() => field.evaluate((el) => el === document.activeElement), '双击文字没有聚焦属性输入')
  state.directSelectionAndDoubleClick = true
  if (ALLOW_SYNTHETIC_DRAFT !== '1') return
  const old = await field.inputValue()
  const changed = old + ' · 验收'
  await field.fill(changed)
  await field.press('End')
  await field.press('f')
  assert.equal(await studio.getAttribute('data-focus'), 'false')
  await field.fill(changed)
  await controls('属性').click()
  await controls('章节与图层').click()
  await findButton(p, '专注模式').click()
  await findButton(p, /退出专注/).click()
  assert.equal(await studio.getAttribute('data-right'), 'false')
  assert.equal(await studio.getAttribute('data-left'), 'false')
  await controls('属性').click()
  await controls('章节与图层').click()
  assert.equal(await field.inputValue(), changed)
  await field.fill(old)
  await p.mouse.click(hit.x, hit.y)
  const position = p.locator('#studio-right').getByRole('slider', { name: '水平位置', exact: true })
  const size = p.locator('#studio-right').getByRole('slider', { name: '大小', exact: true })
  const originalX = await position.inputValue()
  const originalSize = await size.inputValue()
  await drag(p, main, -30, 15, await pickPoint(main))
  await waitFor(async () => (await position.inputValue()) !== originalX, '直接拖动没有更新位置')
  await findButton(p, '撤销').click()
  assert.equal(await position.inputValue(), originalX)
  const handle = f.getByRole('button', { name: '调整图层大小' })
  await handle.waitFor()
  await drag(p, handle, 22, 20)
  await waitFor(async () => (await size.inputValue()) !== originalSize, '尺寸控制点没有更新缩放')
  await findButton(p, '撤销').click()
  assert.equal(await size.inputValue(), originalSize)
  await findButton(p, '锁定主图').click()
  await drag(p, main, 25, 0, await pickPoint(main))
  assert.equal(await position.inputValue(), originalX)
  await findButton(p, '解锁主图').click()
  await findButton(p, '隐藏主图').click()
  await findButton(p, '显示主图').waitFor()
  await findButton(p, '撤销').click()
  await findButton(p, '隐藏主图').waitFor()
  await waitFor(
    async () => (await p.locator('.studio-save-state').innerText()).includes('同步'),
    '草稿未恢复为已同步',
  )
  state.editStateRetained = true
  state.directMoveResizeLockAndHide = true
}

try {
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [1366, 768],
    [390, 844],
  ]) {
    const { ctx, page: p } = await administer(width, height, width < 600)
    const state = { width, height }
    const shell = p.locator('.cms-shell'),
      sidebar = p.locator('#cms-sidebar')
    const mobile = width < 600
    if (!mobile) {
      await sidebar.waitFor()
      const full = await box(sidebar)
      assert.ok(full.w > 150)
      await findButton(p, '切换紧凑导航').click()
      await waitFor(async () => Number((await box(sidebar)).w) <= 60, '导航不会缩小')
      const compact = await box(sidebar)
      assert.ok(compact.w >= 48 && compact.w <= 60)
      await findButton(p, '隐藏导航').click()
      await sidebar.waitFor({ state: 'detached' })
      await p.reload()
      await shell.waitFor()
      assert.equal(await shell.getAttribute('data-sidebar'), 'hidden')
      const body = await box(p.locator('.cms-body'))
      assert.ok(body.x <= 1 && body.w >= width - 1)
      await findButton(p, '显示导航').click()
      await sidebar.waitFor()
      if (await findButton(p, '展开完整导航').count()) await findButton(p, '展开完整导航').click()
      await findButton(p, '摄影档案').click()
      assert.ok(await sidebar.getByRole('link', { name: '全部照片' }).isVisible())
      await findButton(p, '网站编辑').click()
      assert.equal(await findButton(p, '摄影档案').getAttribute('aria-expanded'), 'false')
      assert.ok(await sidebar.getByRole('link', { name: '首页管理' }).isVisible())
      await findButton(p, '系统管理').click()
      for (const text of ['草稿箱', '回收站', '发布记录', '数据备份', '存储管理', '账号设置'])
        assert.ok(await sidebar.getByRole('link', { name: text }).isVisible())
      if (width === 1440) {
        await findButton(p, '摄影档案').click()
        await screenshot(p, 'management.png')
      }
      await findButton(p, '切换紧凑导航').click()
      state.sidebar = [full.w, compact.w, body.x]
    }
    await p.goto(new URL(studio, base).href)
    await p.locator('.cms-shell-editor').waitFor()
    assert.equal(await sidebar.count(), 0)
    assert.equal(await p.locator('.cms-bar').count(), 0)
    await canvas(p).waitFor({ state: 'attached' })
    await waitFor(async () => (await box(screen(p))).w > 150, '网站未渲染')
    const main = await box(p.locator('.cms-main-studio'))
    assert.equal(main.x, 0)
    assert.ok(main.w >= width - 1)
    const noOverflow = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
    assert.equal(noOverflow, true)
    state.editorFrame = await box(screen(p))
    if (!mobile && width === 1366) {
      await verifyStudio(p, state)
      await screenshot(p, 'editor.png')
      const before = await box(screen(p))
      const focus = findButton(p, '专注模式')
      await focus.click()
      const exit = findButton(p, /退出专注/)
      await exit.waitFor()
      await waitFor(async () => (await box(screen(p))).w > before.w, '专注模式画布不会扩大')
      state.focusFrame = await box(screen(p))
      await screenshot(p, 'focus.png')
      await exit.click()
      await focus.waitFor()
      await waitFor(async () => Math.abs((await box(screen(p))).w - before.w) <= 1, '退出后画布未恢复')
      assert.equal(await findButton(p, '专注模式').evaluate((el) => el === document.activeElement), true)
      await p.keyboard.press('f')
      await exit.waitFor()
      await p.keyboard.press('Escape')
      await focus.waitFor()
    }
    if (mobile) await screenshot(p, 'editor-phone.png')
    await p.getByRole('link', { name: /返回工作台/ }).click()
    if (!mobile) {
      await sidebar.waitFor()
      assert.equal(await shell.getAttribute('data-sidebar'), 'compact')
    } else {
      const open = findButton(p, /打开功能菜单|打开导航|显示导航/)
      await open.click()
      await sidebar.waitFor({ state: 'visible' })
      await findButton(p, '摄影档案').click()
      assert.ok(await sidebar.getByRole('link', { name: '全部照片' }).isVisible())
      await findButton(p, '关闭导航').click()
      await sidebar.waitFor({ state: 'hidden' })
    }
    results.push(state)
    await ctx.close()
  }
  assert.deepEqual(issues, [])
  await writeFile(
    join(ARTIFACT_DIR, 'layout.json'),
    JSON.stringify({ results, errors: issues }, null, 2),
  )
  console.log(JSON.stringify(results, null, 2))
} finally {
  await browser.close()
}
