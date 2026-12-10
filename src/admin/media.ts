import { client } from './client'
import { privateStorage } from './privateStorage'

const edgeLimits = { display: 2560, medium: 1280, thumb: 384, focus: 256, ambient: 64 } as const
type Variant = keyof typeof edgeLimits
const variants = Object.keys(edgeLimits) as Variant[]
export const photoAccept = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'
export const supportedPhotoName = (name: string) => /\.(jpe?g|png|webp)$/i.test(name)
export const newUploadIdentity = () => ({ id: crypto.randomUUID(), mediaKey: crypto.randomUUID() })
type Identity = ReturnType<typeof newUploadIdentity>
type Progress = (percent: number) => void
export interface UploadSettings { date: string; overrideDate: boolean; activity: string; photographerLabel?: string }
interface ExistingPhoto { id: string; data: Record<string, unknown>; updated_at: string }

function ascii(bytes: Uint8Array, at: number, size: number) {
  return String.fromCharCode(...bytes.subarray(at, at + size))
}

/** Read only the capture date from TIFF directories. Opaque maker notes and GPS are never traversed. */
function tiffDate(bytes: Uint8Array): string | undefined {
  if (ascii(bytes, 0, 6) === 'Exif\0\0') bytes = bytes.subarray(6)
  if (bytes.length < 8) return
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const order = ascii(bytes, 0, 2), little = order === 'II'
  if ((!little && order !== 'MM') || view.getUint16(2, little) !== 42) return
  const scan = (offset: number, exif: boolean): string | undefined => {
    if (offset < 8 || offset + 2 > bytes.length) return
    const n = view.getUint16(offset, little)
    if (offset + 2 + 12 * n > bytes.length) return
    let digitizedDate: string | undefined
    for (let i = 0; i < n; i++) {
      const pos = offset + 2 + i * 12
      const tag = view.getUint16(pos, little), type = view.getUint16(pos + 2, little)
      const count = view.getUint32(pos + 4, little), value = view.getUint32(pos + 8, little)
      if (tag === 0x8769 && !exif && type === 4 && count === 1) {
        const original = scan(value, true)
        if (original) return original
      }
      if ((tag === 0x9003 || tag === 0x9004) && type === 2 && count >= 10 && value + count <= bytes.length) {
        const raw = ascii(bytes, value, 10)
        if (!/^\d{4}:\d{2}:\d{2}$/.test(raw)) continue
        const day = raw.replaceAll(':', '-')
        const parsed = new Date(`${day}T12:00:00Z`)
        if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== day) continue
        if (tag === 0x9003) return day
        digitizedDate = day
      }
    }
    return digitizedDate
  }
  return scan(view.getUint32(4, little), false)
}

/** Normalize EXIF orientation in a local decode copy; browser support differs for rotated WebP. */
function readExif(bytes: Uint8Array) {
  if (ascii(bytes, 0, 6) === 'Exif\0\0') bytes = bytes.subarray(6)
  const date = tiffDate(bytes)
  if (bytes.length < 8) return { date, orientation: 1 }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const little = ascii(bytes, 0, 2) === 'II'
  if ((!little && ascii(bytes, 0, 2) !== 'MM') || view.getUint16(2, little) !== 42) return { date, orientation: 1 }
  const offset = view.getUint32(4, little)
  if (offset < 8 || offset + 2 > bytes.length) return { date, orientation: 1 }
  const n = view.getUint16(offset, little)
  for (let i = 0; i < n; i++) {
    const pos = offset + 2 + 12 * i
    if (pos + 12 > bytes.length) break
    if (view.getUint16(pos, little) !== 274 || view.getUint16(pos + 2, little) !== 3 || view.getUint32(pos + 4, little) !== 1) continue
    const orientation = view.getUint16(pos + 8, little)
    if (orientation >= 2 && orientation <= 8) {
      view.setUint16(pos + 8, 1, little)
      return { date, orientation }
    }
  }
  return { date, orientation: 1 }
}

function crc32(bytes: Uint8Array) {
  let crc = -1
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  return (crc ^ -1) >>> 0
}

function readHeader(bytes: Uint8Array): { date?: string; orientation: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const jpeg = bytes[0] === 255 && bytes[1] === 216
  const png = bytes[0] === 137 && ascii(bytes, 1, 7) === 'PNG\r\n\x1a\n'
  const webp = ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP'
  if (!jpeg && !png && !webp) throw Error('仅支持 JPG、PNG 和 WebP 图片，请检查文件格式。')
  let at = jpeg ? 2 : png ? 8 : 12
  while (jpeg ? at + 4 <= bytes.length : at + 8 <= bytes.length) {
    if (jpeg) {
      if (bytes[at] !== 255) break
      while (at + 1 < bytes.length && bytes[at + 1] === 255) at++
      if (at + 4 > bytes.length || bytes[at + 1] === 0xda || bytes[at + 1] === 0xd9) break
      const size = view.getUint16(at + 2)
      if (size < 2 || at + 2 + size > bytes.length) break
      if (bytes[at + 1] === 0xe1 && ascii(bytes, at + 4, 6) === 'Exif\0\0') {
        return readExif(bytes.subarray(at + 4, at + 2 + size))
      }
      at += size + 2
    } else {
      const tag = ascii(bytes, at + (png ? 4 : 0), 4)
      const size = view.getUint32(at + (png ? 0 : 4), webp)
      if (size > bytes.length - at - 8) break
      if (tag === (png ? 'eXIf' : 'EXIF')) {
        const chunkEnd = at + 8 + size
        const info = readExif(bytes.subarray(at + 8, chunkEnd))
        if (png && info.orientation !== 1 && chunkEnd + 4 <= bytes.length) {
          view.setUint32(chunkEnd, crc32(bytes.subarray(at + 4, chunkEnd)))
        }
        return info
      }
      at += 8 + size + (png ? 4 : size % 2)
    }
  }
  return { orientation: 1 }
}

async function inspectFile(file: File) {
  if (file.size > 64 * 1024 * 1024) throw Error('单张图片超过 64 MB，请先缩小副本再导入。')
  const raw = await file.arrayBuffer()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', raw))
  const { date, orientation } = readHeader(new Uint8Array(raw))
  const source = orientation === 1 ? file : new Blob([raw], { type: file.type })
  return { date, orientation, source, checksum: Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') }
}

function sampleColor(ctx: CanvasRenderingContext2D) {
  const { data } = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
  const bins = new Map<number, [number, number, number, number]>()
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)
    const group = bins.get(key) ?? [0, 0, 0, 0]
    group[0]++; group[1] += r; group[2] += g; group[3] += b
    bins.set(key, group)
  }
  const winner = Array.from(bins.values()).sort((a, b) => b[0] - a[0])[0]
  return winner ? `#${winner.slice(1).map(sum => Math.round(sum / winner[0]).toString(16).padStart(2, '0')).join('')}` : '#fcfcfa'
}

const orientationMatrices: Record<number, (w: number, h: number) => [number, number, number, number, number, number]> = {
  2: w => [-1, 0, 0, 1, w, 0],
  3: (w, h) => [-1, 0, 0, -1, w, h],
  4: (_, h) => [1, 0, 0, -1, 0, h],
  5: () => [0, 1, 1, 0, 0, 0],
  6: (_, h) => [0, 1, -1, 0, h, 0],
  7: (w, h) => [0, -1, -1, 0, h, w],
  8: w => [0, -1, 1, 0, 0, w],
}

async function renderPhoto(file: Blob, orientation: number, onProgress: Progress) {
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }) }
  catch { throw Error('无法解码此图片，请检查文件是否完整。') }
  const width = orientation >= 5 ? bitmap.height : bitmap.width
  const height = orientation >= 5 ? bitmap.width : bitmap.height
  const transform = orientationMatrices[orientation]?.(bitmap.width, bitmap.height)
  function paint(context: CanvasRenderingContext2D, inset = 0) {
    const { canvas } = context
    context.save()
    context.translate(-inset, -inset)
    context.scale((canvas.width + 2 * inset) / width, (canvas.height + 2 * inset) / height)
    if (transform) context.transform(...transform)
    context.drawImage(bitmap, 0, 0)
    context.restore()
  }
  const blobs = {} as Record<Variant, Blob>, variantWidths = {} as Record<Variant, number>
  let ambientColor = '#fcfcfa'
  try {
    for (const [index, name] of variants.entries()) {
      const ratio = Math.min(1, edgeLimits[name] / Math.max(width, height))
      const canvas = document.createElement('canvas')
      canvas.width = variantWidths[name] = Math.max(1, Math.round(width * ratio))
      canvas.height = Math.max(1, Math.round(height * ratio))
      try {
        const context = canvas.getContext('2d', { colorSpace: 'srgb', willReadFrequently: name === 'ambient' })
        if (!context) throw Error('浏览器无法生成展示图片，请更新浏览器后重试。')
        context.imageSmoothingQuality = 'high'
        if (name === 'ambient' || name === 'focus') {
          // Bake depth of field once at upload. Expand the edges before filtering to avoid a translucent halo.
          const blur = Math.min(name === 'ambient' ? 5 : 8, Math.min(canvas.width, canvas.height) / 12)
          const inset = Math.ceil(blur * 2)
          paint(context)
          context.filter = `blur(${blur}px)`
          paint(context, inset)
          if (name === 'ambient') ambientColor = sampleColor(context)
        } else paint(context)
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', name === 'display' ? .9 : .82))
        if (!blob || blob.type !== 'image/webp') throw Error('浏览器无法生成 WebP，请更新浏览器后重试。')
        blobs[name] = blob
        onProgress(12 + (index + 1) * 8)
      } finally { canvas.width = canvas.height = 0 }
    }
    return { width, height, variantWidths, ambientColor, blobs }
  } finally { bitmap.close() }
}

/** Browser-only preprocessing also used by real image regression tests. Original bytes never enter the adapter. */
export async function preparePhoto(file: File) {
  const { date, checksum, source, orientation } = await inspectFile(file)
  return { date, checksum, ...await renderPhoto(source, orientation, () => {}) }
}

async function putDerivatives(key: string, blobs: Record<Variant, Blob>, onProgress: Progress) {
  const existing = await privateStorage.list(key)
  if (existing.error) throw Error('无法读取私有影像库，请检查登录状态和网络。')
  const uploaded = new Set(existing.data.map(item => item.name))
  for (const [index, name] of variants.entries()) {
    if (!uploaded.has(`${name}.webp`)) {
      const result = await privateStorage.upload(`${key}/${name}.webp`, blobs[name])
      if (result.error) throw Error('派生图上传未完成，请检查网络后重试。')
    }
    onProgress(54 + (index + 1) * 8)
  }
}

async function importFile(file: File, identity: {id: string; mediaKey: string}, settings: UploadSettings, onProgress: Progress, row?: ExistingPhoto) {
  const { checksum, date, source, orientation } = await inspectFile(file)
  onProgress(5)
  const save = () => storeInspected(source, orientation, identity, settings, onProgress, checksum, date, row)
  // Serialize matching files across same-origin tabs without blocking different photographs.
  return navigator.locks ? navigator.locks.request(`cms-import-${checksum}`, save) : save()
}

async function storeInspected(file: Blob, orientation: number, identity: {id: string; mediaKey: string}, settings: UploadSettings,
  onProgress: Progress, checksum: string, date?: string, row?: ExistingPhoto) {
  const { data: existing, error } = await client.from('cms_items').select('id,media_key').eq('kind', 'photo').eq('checksum', checksum).maybeSingle()
  if (error) throw Error('无法核对重复文件，请检查登录状态和网络。')
  if (existing) {
    if (row) throw Error('这张照片已在影像库中，请选择其他文件。')
    return existing.id === identity.id ? 'saved' : 'duplicate'
  }
  const takenAt = row?.data.takenAt || (settings.overrideDate ? settings.date : date || settings.date)
  if (!takenAt) throw Error('缺少拍摄日期。请设置批量拍摄日期，再重试。')
  const { blobs, ...dimensions } = await renderPhoto(file, orientation, onProgress)
  await putDerivatives(identity.mediaKey, blobs, onProgress)
  const data = { photographerType: 'teacher', photographerId: 'zhou', teacherGroup: 'daily', subjectIds: [],
    title: '', story: '', alt: '', theme: '', featured: false, downloadAllowed: false, activity: settings.activity.trim(),
    photographerLabel: settings.photographerLabel?.trim() || '',
    ...row?.data, takenAt, ...dimensions }
  const result = await client.rpc('cms_save_items', { p_items: [{ kind: 'photo', id: identity.id, data,
    media_key: identity.mediaKey, checksum, consented: false, ...(row && { expected_updated_at: row.updated_at }) }] })
  if (result.error) {
    // A saved row may outlive a lost response; another tab may also win the unique checksum race.
    const check = await client.from('cms_items').select('id,media_key').eq('kind', 'photo').eq('checksum', checksum).maybeSingle()
    if (check.data?.id === identity.id && check.data.media_key === identity.mediaKey) return 'saved'
    if (check.data && !row) return 'duplicate'
    throw Error(row ? '替换未保存，请刷新记录确认是否已被修改。' : '草稿未保存，请检查网络与权限后重试。')
  }
  onProgress(100)
  return 'saved'
}

export async function uploadPhoto(file: File, identity: Identity, settings: UploadSettings, progress: Progress) {
  try { return await importFile(file, identity, settings, progress) }
  catch (error) { throw localizedError(error) }
}

export async function replacePhoto(file: File, row: ExistingPhoto, progress: Progress = () => {}) {
  try { await importFile(file, { id: row.id, mediaKey: crypto.randomUUID() }, { date: '', overrideDate: false, activity: '' }, progress, row) }
  catch (error) { throw localizedError(error) }
}

function localizedError(error: unknown) {
  return error instanceof Error && /^[\u3400-\u9fff]/.test(error.message) ? error : Error('处理失败，请确认浏览器支持安全连接、文件可读取，随后重试。')
}
