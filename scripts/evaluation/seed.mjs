// Run ONLY from a new, disposable copy of the local Supabase project (see README).
import assert from 'node:assert/strict'
import { root, endpoint, serverKey, sql, publicEnv } from './local.mjs'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { createClient } from '@supabase/supabase-js'
import { mockArchive } from '../../src/data/mock.ts'

assert.equal(sql(`select (select count(*) from auth.users) +
 (select count(*) from public.cms_items) + (select count(*) from storage.objects);`),
  '0', '库非空，已终止。请使用全新的隔离库。')

for (const file of (await readdir(new URL('supabase/tests/', root))).sort()) {
  if (!file.endsWith('.sql')) continue
  // Only cms_security creates its own temporary administrator.
  const source = await readFile(new URL('supabase/tests/' + file, root), 'utf8')
  sql(file === 'cms_security.sql' ? source : source.replace(/^begin;$/m, `begin;
    with fixture as (insert into auth.users(id) values (gen_random_uuid()) returning id)
    insert into public.cms_admins(user_id) select id from fixture;`))
  console.log('SQL OK', file)
}

const options = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: (url, options) => {
    assert.equal(new URL(url).origin, endpoint)
    return fetch(url, { ...options, redirect: 'error' })
  } },
}
async function check(result) {
  const { error, data } = await result
  if (error) throw new Error(error.message)
  return data
}
const server = createClient(endpoint, serverKey, options)
const editor = createClient(endpoint, publicEnv.VITE_SUPABASE_PUBLISHABLE_KEY, options)
const email = 'curator-' + randomBytes(5).toString('hex') + '@example.test'
const password = randomBytes(24).toString('hex')
const { user } = await check(server.auth.admin.createUser({ email, password, email_confirm: true }))
assert.match(user.id, /^[0-9a-f-]{36}$/)
sql("insert into public.cms_admins(user_id) values ('" + user.id + "');")
await check(editor.auth.signInWithPassword({ email, password }))
assert.equal(await check(editor.rpc('cms_is_admin')), true)
await writeFile('test.env', [
  'export BASE_URL=http://127.0.0.1:5179/',
  ...Object.entries(publicEnv).map(([name, value]) => 'export ' + name + '=' + value),
  'export ADMIN_TEST_EMAIL=' + email,
  'export ADMIN_TEST_PASSWORD=' + password,
  '',
].join('\n'), { flag: 'wx', mode: 0o600 })

const items = [
  ...mockArchive.albums.map(({ id, ...data }) => ({ kind: 'album', id, data })),
  ...mockArchive.children.map(({ id, entries, ...data }) => ({
    kind: 'child', id, data: { ...data, entries: entries.map(note => ({ ...note, visibility: 'public' })) },
  })),
]
const media = editor.storage.from('cms-media')
const asset = file => readFile(new URL('public/' + file + '.webp', root))
for (const { id, ...data } of mockArchive.photos) {
  assert.match(id, /^[a-z0-9-]+$/)
  const display = await asset('photos/' + id)
  const variants = {
    display, medium: display,
    thumb: await asset('exhibit/thumbs/' + id),
    ambient: await asset('exhibit/atmosphere/' + id + '-ambient'),
    focus: await asset('exhibit/atmosphere/' + id + '-focus'),
  }
  const media_key = randomUUID()
  await Promise.all(Object.entries(variants).map(([name, bytes]) =>
    check(media.upload(media_key + '/' + name + '.webp', bytes, { contentType: 'image/webp', upsert: false }))))
  items.push({ kind: 'photo', id, data, media_key, checksum: createHash('sha256').update(display).digest('hex') })
}
assert.equal(await check(editor.rpc('cms_save_items', { p_items: items })), items.length)
const receipt = await check(editor.rpc('cms_change', {
  p_action: 'publish', p_consent: true, p_targets: items.map(({ kind, id }) => ({ kind, id })),
}))
assert.equal(receipt.ok, true, receipt.error)
const live = await check(server.rpc('cms_live_catalog'))
assert.equal(live.length, items.length)
console.log('本地演示档案已就绪，共 ' + items.length + ' 项。测试账号及 Vite 配置已保存至工作目录 test.env。')
