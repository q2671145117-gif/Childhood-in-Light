// Never consume a project URL or service key from the caller's environment.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

export const root = new URL('../../', import.meta.url)
export const project = 'childhood-eval'
export const endpoint = 'http://127.0.0.1:55321'
export const publicBase = 'http://127.0.0.1:55323/functions/v1/archive'

const config = await readFile('supabase/config.toml', 'utf8')
assert.ok(config.startsWith('project_id = "' + project + '"'), '只能在隔离的演示目录运行')
const env = { ...process.env, DOCKER_HOST: 'unix:///var/run/docker.sock' }
for (const key of ['DOCKER_CONTEXT', 'DOCKER_TLS', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH']) delete env[key]
const run = (bin, args, input) => execFileSync(bin, args, { encoding: 'utf8', input, env }).trim()
const status = JSON.parse(run('supabase', ['status', '-o', 'json']))
assert.equal(status.API_URL, endpoint)
assert.ok(status.ANON_KEY && status.SERVICE_ROLE_KEY)

export const serverKey = status.SERVICE_ROLE_KEY
export const publicEnv = {
  VITE_SUPABASE_URL: endpoint,
  VITE_SUPABASE_PUBLISHABLE_KEY: status.ANON_KEY,
  VITE_PUBLIC_ARCHIVE_URL: publicBase,
}
export const sql = input => run('docker', [
  'exec', '-i', 'supabase_db_' + project,
  'psql', '-U', 'postgres', '-d', 'postgres', '-AqtX', '-v', 'ON_ERROR_STOP=1',
], input)
