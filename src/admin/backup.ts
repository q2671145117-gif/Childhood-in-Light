import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'
import { client, type CmsItem } from './client'
import { privateStorage } from './privateStorage'

const variants = ['display', 'medium', 'thumb', 'focus', 'ambient']
const manifest = 'archive.json'
const zipLimit = 160 * 1024 * 1024
type Backup = { version: 1; created_at: string; items: CmsItem[]; mediaHashes?: Record<string, string> }
type Progress = (message: string) => void
type Directory = FileSystemDirectoryHandle
export const directoryPicker = (
  window as Window & {
    showDirectoryPicker?: (options: { mode: 'read' | 'readwrite' }) => Promise<Directory>
  }
).showDirectoryPicker?.bind(window)
function checkManifest(value: unknown): Backup {
  const backup = value as Backup
  if (
    backup?.version !== 1 ||
    !Array.isArray(backup.items) ||
    backup.items.some(
      (row) =>
        !row ||
        !row.data ||
        typeof row.id !== 'string' ||
        !['photo', 'album', 'child', 'chapter', 'settings'].includes(row.kind),
    )
  )
    throw new Error('备份清单格式无效。')
  return backup
}
function mediaPaths(backup: Backup) {
  const keys = new Set(backup.items.flatMap((row) => (row.media_key ? [row.media_key] : [])))
  if ([...keys].some((key) => !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)))
    throw new Error('备份中有无效的素材标识。')
  return [...keys].flatMap((key) => variants.map((name) => key + '/' + name + '.webp'))
}
async function localFile(root: Directory, path: string, create: boolean) {
  const [first, second] = path.split('/')
  const dir = second ? await root.getDirectoryHandle(first, { create }) : root
  return dir.getFileHandle(second || first, { create })
}
async function writeFile(dir: Directory, path: string, blob: Blob) {
  const handle = await localFile(dir, path, true)
  const writer = await handle.createWritable()
  try {
    await writer.write(blob)
    await writer.close()
  } catch (e) {
    await writer.abort().catch(() => {})
    throw e
  }
}
function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export async function exportBackup(progress: Progress, useDirectory: boolean) {
  const parent = useDirectory && directoryPicker ? await directoryPicker({ mode: 'readwrite' }) : null
  const name = 'childhood-archive-' + new Date().toISOString().replace(/[:.]/g, '-')
  const dir = parent ? await parent.getDirectoryHandle(name, { create: true }) : null
  const response = await client.rpc('cms_backup')
  if (response.error) throw response.error
  const backup = checkManifest(response.data)
  const paths = mediaPaths(backup)
  const files: Zippable = {}
  backup.mediaHashes = {}
  let bytes = 0
  for (const [i, path] of paths.entries()) {
    progress('正在保存素材 ' + (i + 1) + ' / ' + paths.length)
    const { data, error } = await privateStorage.download(path)
    if (error || !data) throw new Error('素材读取失败，备份未完成。请检查连接和存储。')
    backup.mediaHashes[path] = await digest(data)
    if (dir) await writeFile(dir, path, data)
    else {
      bytes += data.size
      if (bytes > zipLimit)
        throw new Error('此档案超过压缩包内存上限，请在桌面 Chromium 中选择“备份到文件夹”。')
      files[path] = new Uint8Array(await data.arrayBuffer())
    }
  }
  const json = JSON.stringify(backup)
  if (!dir && bytes + strToU8(json).byteLength > zipLimit)
    throw new Error('档案过大，请使用文件夹备份。')
  if (dir) await writeFile(dir, manifest, new Blob([json], { type: 'application/json' }))
  else {
    files[manifest] = strToU8(json)
    const result = zipSync(files, { level: 0 })
    downloadBlob(new Blob([new Uint8Array(result).buffer], { type: 'application/zip' }), name + '.zip')
  }
  return '备份完成，共 ' + backup.items.length + ' 条档案、' + paths.length + ' 个素材文件。'
}
async function digest(file: Blob) {
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
async function readWebp(blob: Blob) {
  const head = await blob.slice(0, 12).text()
  if (head.slice(0, 4) !== 'RIFF' || head.slice(8) !== 'WEBP')
    throw new Error('素材校验失败，备份可能已损坏。')
  return blob
}
export async function restoreBackup(progress: Progress, source: File | Directory) {
  let read: (path: string) => Promise<Blob>
  if (source instanceof File) {
    if (source.size > zipLimit + 12 * 1024 * 1024) throw new Error('压缩包过大，请解压后从文件夹恢复。')
    let total = 0
    const entries = unzipSync(new Uint8Array(await source.arrayBuffer()), {
      filter: (file) => {
        if (
          file.name !== manifest &&
          !/^[\da-f-]{36}\/(?:display|medium|thumb|focus|ambient)\.webp$/i.test(file.name)
        )
          return false
        total += file.originalSize
        if (total > zipLimit + 12 * 1024 * 1024) throw new Error('解压后的档案过大，请从文件夹恢复。')
        return true
      },
    })
    read = async (path) => {
      if (!entries[path]) throw new Error('备份缺少文件，档案未恢复。')
      return new Blob([new Uint8Array(entries[path]).buffer], {
        type: path === manifest ? 'application/json' : 'image/webp',
      })
    }
  } else read = async (path) => (await localFile(source, path, false)).getFile()
  const backup = checkManifest(
    JSON.parse(strFromU8(new Uint8Array(await (await read(manifest)).arrayBuffer()))),
  )
  const paths = mediaPaths(backup)
  for (const [i, path] of paths.entries()) {
    progress('正在核对素材 ' + (i + 1) + ' / ' + paths.length)
    const blob = await readWebp(await read(path))
    if (!backup.mediaHashes || (await digest(blob)) !== backup.mediaHashes[path])
      throw new Error('素材校验值不符，请使用完整备份。')
    const put = await privateStorage.upload(path, blob)
    if (put.error) {
      const existing = await privateStorage.download(path)
      if (existing.error || !existing.data || (await digest(existing.data)) !== (await digest(blob)))
        throw new Error('素材写入失败或与已有版本冲突，档案未恢复。')
    }
  }
  const { data, error } = await client.rpc('cms_restore_backup', { p_backup: backup })
  if (error) throw error
  if (data?.ok === false) throw new Error(data.error || '恢复失败。')
  return '恢复完成。已还原 ' + backup.items.length + ' 条档案，请在草稿箱复核并重新发布。'
}
