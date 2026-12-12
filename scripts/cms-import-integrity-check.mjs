// Run against a dedicated loopback instance with ALLOW_SYNTHETIC_DRAFT=1, BASE_URL,
// ADMIN_TEST_EMAIL, ADMIN_TEST_PASSWORD and optional CHROMIUM_PATH. Leaves two synthetic
// private drafts in that instance so their rows and derivative files can be inspected.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { chromium } from 'playwright-core'

const { BASE_URL, ADMIN_TEST_EMAIL, ADMIN_TEST_PASSWORD, ALLOW_SYNTHETIC_DRAFT, CHROMIUM_PATH } = process.env
const local = url => ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
assert.ok(ALLOW_SYNTHETIC_DRAFT === '1' && BASE_URL && ADMIN_TEST_EMAIL && ADMIN_TEST_PASSWORD,
  'Set the isolated test account, BASE_URL and ALLOW_SYNTHETIC_DRAFT=1.')
const base = new URL(BASE_URL.endsWith('/') ? BASE_URL : BASE_URL + '/')
assert.ok(local(base) && ['http:', 'https:'].includes(base.protocol), 'A loopback test site is required.')
const browser = await chromium.launch({ executablePath: CHROMIUM_PATH || undefined })
const writes = new Set()

async function login() {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, serviceWorkers: 'block' })
  await context.route('**/*', route => local(new URL(route.request().url())) ? route.continue() : route.abort())
  const page = await context.newPage()
  page.on('request', req => {
    const key = new URL(req.url()).pathname.match(/\/object\/cms-media\/([0-9a-f-]+)\/[a-z]+\.webp$/)
    if (key && ['POST', 'PUT'].includes(req.method())) writes.add(key[1])
  })
  await page.goto(new URL('admin/#upload', base).href)
  await page.locator('input[type=email]').fill(ADMIN_TEST_EMAIL)
  await page.locator('input[type=password]').fill(ADMIN_TEST_PASSWORD)
  await page.getByRole('button', { name: '登录工作台' }).click()
  await page.getByLabel('选择照片', { exact: true }).waitFor({ state: 'attached' })
  return page
}

async function fixture(page) {
  const data = await page.evaluate(label => {
    const canvas = document.createElement('canvas')
    canvas.width = 420
    canvas.height = 80
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#eef4ef'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#275d5d'
    ctx.fillText(label, 12, 40)
    return canvas.toDataURL('image/jpeg')
  }, randomUUID())
  return { name: 'synthetic-integrity.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(data.split(',')[1], 'base64') }
}

async function select(page, file) {
  await page.getByLabel('选择照片', { exact: true }).setInputFiles(file)
  await page.getByLabel('批量拍摄日期').fill('2048-10-16')
}
const submit = page => page.getByRole('button', { name: /开始导入/ }).click()

async function checkSaved(page, claim, file) {
  const endpoint = new URL(claim.url())
  assert.ok(local(endpoint))
  const requestHeaders = await claim.allHeaders()
  const headers = { apikey: requestHeaders.apikey, authorization: requestHeaders.authorization }
  const records = new URL('../cms_items', endpoint)
  records.search = new URLSearchParams({
    kind: 'eq.photo', checksum: 'eq.' + createHash('sha256').update(file.buffer).digest('hex'),
    select: 'media_key,status,consented,published_at',
  }).toString()
  const stored = await page.request.get(records.href, { headers, maxRedirects: 0 })
  assert.equal(stored.status(), 200)
  const rows = await stored.json()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].status, 'draft')
  assert.equal(rows[0].consented, false)
  assert.equal(rows[0].published_at, null)
  assert.deepEqual([...writes], [rows[0].media_key], 'An unreferenced upload folder was written.')
  const storage = endpoint.href.replace(/\/rest\/v1\/rpc\/cms_claim_photo_import$/, '/storage/v1/object/list/cms-media')
  const listed = await page.request.post(storage, { headers, data: { prefix: rows[0].media_key }, maxRedirects: 0 })
  assert.equal(listed.status(), 200)
  assert.deepEqual((await listed.json()).map(item => item.name).sort(),
    ['ambient.webp', 'display.webp', 'focus.webp', 'medium.webp', 'thumb.webp'])
}

try {
  const pages = await Promise.all([login(), login()])
  const file = await fixture(pages[0])
  const claims = []
  const requests = []
  const gate = Promise.withResolvers()
  await Promise.all(pages.map(async page => {
    await page.route('**/rest/v1/rpc/cms_claim_photo_import', async route => {
      assert.ok(local(new URL(route.request().url())))
      const reply = await route.fetch({ maxRedirects: 0 })
      assert.equal(reply.status(), 200)
      claims.push((await reply.json()).media_key)
      requests.push(route.request())
      if (claims.length === 2) gate.resolve()
      await gate.promise
      await route.fulfill({ response: reply })
    })
    await select(page, file)
  }))
  // Both sessions must receive a new reservation before either can upload or commit.
  const timer = setTimeout(gate.resolve, 12_000)
  try {
    await Promise.all(pages.map(submit))
    // Completed files leave the queue immediately. Assert the persistent review or duplicate state.
    await Promise.all(pages.map(page => page.locator('.cms-upload-review, .cms-queue-card[data-upload-state=duplicate]').waitFor()))
  } finally {
    clearTimeout(timer)
    gate.resolve()
  }
  assert.equal(claims.length, 2)
  assert.ok(claims[0])
  assert.equal(claims[0], claims[1])
  const outcomes = await Promise.all(pages.map(async page =>
    await page.locator('.cms-upload-review').isVisible() ? 'saved' : 'duplicate'))
  assert.deepEqual(outcomes.sort(), ['duplicate', 'saved'])
  await checkSaved(pages[0], requests[0], file)

  const next = await login()
  const second = await fixture(next)
  let dropped = 0
  writes.clear()
  await next.route('**/rest/v1/rpc/cms_save_items', async route => {
    assert.ok(local(new URL(route.request().url())))
    const committed = await route.fetch({ maxRedirects: 0 })
    assert.equal(committed.status(), 200)
    dropped++
    await route.abort('connectionclosed')
  })
  await select(next, second)
  const nextClaim = next.waitForRequest(req => new URL(req.url()).pathname.endsWith('/rpc/cms_claim_photo_import'))
  await submit(next)
  await next.locator('.cms-upload-review').waitFor()
  assert.equal(dropped, 1)
  await checkSaved(next, await nextClaim, second)
  console.log('双会话并发导入和提交回执丢失均通过；两张合成草稿各只有一组五份私有派生图。')
} finally {
  await browser.close()
}
