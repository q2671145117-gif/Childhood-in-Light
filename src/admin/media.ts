import { chineseError, client, type CmsItem } from './client'
import { privateStorage } from './privateStorage'
import { blankUpload, metadataForPhoto, type UploadSettings } from './uploadMetadata'

const edgeLimits = { display: 2560, medium: 1280, thumb: 384, focus: 256, ambient: 64 } as const
type Variant = keyof typeof edgeLimits
const variants = Object.keys(edgeLimits) as Variant[]
export const photoAccept = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'
export const supportedPhotoName = (name: string) => /\.(jpe?g|png|webp)$/i.test(name)
export const newUploadIdentity = () => ({ id: crypto.randomUUID() })
type Identity = { id: string; sequence?: number }
export type UploadPhase = 'processing' | 'uploading' | 'saving'
type Progress = (percent: number, phase?: UploadPhase) => void
export type PhotoMatch = {
  item: CmsItem
  placement?: Partial<Record<'title' | 'takenAt' | 'photographerType' | 'teacherGroup' | 'category' | 'activity', string>>
    & { homeOnly?: boolean }
  state: 'draft' | 'published' | 'unpublished' | 'trash'
  has_publication_history: boolean
  media_ready: boolean
  live_media_matches: boolean
  matched_live: boolean
}
type ImportResult =
  | { status: 'saved'; id: string; takenAt: string; detectedDate?: string }
  | { status: 'duplicate'; match: PhotoMatch; detectedDate?: string }

const noDate = '缺少拍摄日期。请设置批量拍摄日期，再重试。'
const maxFileBytes = 64 * 1024 * 1024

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
        if (png && chunkEnd + 4 > bytes.length) break
        const info = readExif(bytes.subarray(at + 8, chunkEnd))
        if (png && info.orientation !== 1) {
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
  if (file.size > maxFileBytes) throw Error('单张图片超过 64 MB，请先缩小副本再导入。')
  const raw = await file.arrayBuffer().catch(() => {
    throw Error('无法读取原文件，请确认它仍在设备上或重新选择文件。')
  })
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', raw))
  const { date, orientation } = readHeader(new Uint8Array(raw))
  const source = orientation === 1 ? file : new Blob([raw], { type: file.type })
  return { date, orientation, source, checksum: Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') }
}

/** Do not retain full-size bytes or reserve a storage path until the user actually imports. */
export async function checkImport(file: File, known: ReadonlySet<string>, hasReplacements: boolean) {
  const { date, checksum } = await inspectFile(file)
  // An undated file can still match a replaced live version whose checksum is not in cms_items.
  const match = known.has(checksum) || (hasReplacements && !date) ? await lookupPhotoMatch(checksum) : null
  return { date, checksum, duplicate: match ?? undefined }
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

async function decodePhoto(file: Blob, orientation: number) {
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
  return { width, height, paint, close: () => bitmap.close() }
}

async function renderPhoto(file: Blob, orientation: number, onProgress: Progress) {
  const { width, height, paint, close } = await decodePhoto(file, orientation)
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
        onProgress(12 + (index + 1) * 8, 'processing')
      } finally { canvas.width = canvas.height = 0 }
    }
    return { width, height, variantWidths, ambientColor, blobs }
  } finally { close() }
}

/** Browser-only preprocessing also used by real image regression tests. Original bytes never enter the adapter. */
export async function preparePhoto(file: File) {
  const { date, checksum, source, orientation } = await inspectFile(file)
  return { date, checksum, ...await renderPhoto(source, orientation, () => {}) }
}

async function previewSource(file: File) {
  // Most camera metadata fits in this prefix. For large PNG/WebP chunks, seek to the next header.
  const prefix = new Uint8Array(await file.slice(0, 128 * 1024).arrayBuffer())
  const info = readHeader(prefix)
  if (info.orientation !== 1) return {
    ...info, source: new Blob([prefix, file.slice(prefix.length)], { type: file.type }),
  }
  if (info.date || prefix.length === file.size) return { ...info, source: file }
  const png = ascii(prefix, 1, 7) === 'PNG\r\n\x1a\n'
  const webp = ascii(prefix, 0, 4) === 'RIFF' && ascii(prefix, 8, 4) === 'WEBP'
  if (!png && !webp) return { ...info, source: file }
  let offset = png ? 8 : 12
  for (let index = 0; index < 1024 && offset + 8 <= file.size; index++) {
    const header = offset + 8 <= prefix.length
      ? prefix.subarray(offset, offset + 8)
      : new Uint8Array(await file.slice(offset, offset + 8).arrayBuffer())
    const size = new DataView(header.buffer, header.byteOffset, 8).getUint32(png ? 0 : 4, webp)
    const end = offset + 8 + size
    if (end > file.size) break
    if (ascii(header, png ? 4 : 0, 4) === (png ? 'eXIf' : 'EXIF') && size <= 1024 * 1024) {
      const part = new Uint8Array(await file.slice(offset + 8, end).arrayBuffer())
      const tail = readExif(part)
      if (tail.orientation === 1) return { ...tail, source: file }
      if (png && end + 4 <= file.size) {
        const joined = new Uint8Array(4 + part.length)
        joined.set(header.subarray(4))
        joined.set(part, 4)
        const crc = new DataView(new ArrayBuffer(4))
        crc.setUint32(0, crc32(joined))
        return { ...tail, source: new Blob([file.slice(0, offset + 8), part, crc, file.slice(end + 4)], { type: file.type }) }
      }
      return { ...tail, source: new Blob([file.slice(0, offset + 8), part, file.slice(end)], { type: file.type }) }
    }
    offset = end + (png ? 4 : size % 2)
  }
  return { ...info, source: file }
}

/** Queue previews stay local and retain only a downsampled blob after the original is decoded. */
export async function prepareUploadPreview(file: File, edge = 288) {
  if (file.size > maxFileBytes) throw Error('单张图片超过 64 MB，请先缩小副本再导入。')
  const { source, orientation, date } = await previewSource(file)
  const { width, height, paint, close } = await decodePhoto(source, orientation)
  const canvas = document.createElement('canvas')
  try {
    const ratio = Math.min(1, edge / Math.max(width, height))
    canvas.width = Math.max(1, Math.round(width * ratio))
    canvas.height = Math.max(1, Math.round(height * ratio))
    const context = canvas.getContext('2d', { colorSpace: 'srgb' })
    if (!context) throw Error('无法生成本地预览。')
    context.imageSmoothingQuality = 'high'
    paint(context)
    const thumb = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', .78))
    if (!thumb) throw Error('无法生成本地预览。')
    return { thumb, date, width, height }
  } finally {
    close()
    canvas.width = canvas.height = 0
  }
}

async function existingDerivatives(key: string) {
  const existing = await privateStorage.list(key).catch(error => ({ error, data: null }))
  if (existing.error || !existing.data) throw Error('检查私有影像文件失败。' + chineseError(existing.error, '请重新连接后重试。'))
  return new Set(existing.data.map(item => item.name))
}

async function putDerivatives(key: string, blobs: Record<Variant, Blob>, onProgress: Progress, present?: Set<string>) {
  let uploaded = present ?? await existingDerivatives(key)
  const labels = { display: '高清展示图', medium: '中等尺寸图', thumb: '缩略图', focus: '景深图', ambient: '环境图' }
  const size = variants.reduce((total, name) => total + blobs[name].size, 0)
  let confirmed = 0
  onProgress(54, 'uploading')
  for (const name of variants) {
    const filename = name + '.webp'
    if (!uploaded.has(filename)) {
      const result = await privateStorage.upload(key + '/' + filename, blobs[name]).catch(error => ({ error }))
      if (result.error) {
        // The same digest can be finishing from another browser or an upload acknowledgment can be lost.
        try {
          uploaded = await existingDerivatives(key)
        } catch {
          throw Error(labels[name] + '上传结果待核对。' + chineseError(result.error, '请连接影像库后重试。'))
        }
        if (!uploaded.has(filename)) throw Error(labels[name] + '上传失败。' + chineseError(result.error, '请重试此项。'))
      }
    }
    confirmed += blobs[name].size
    onProgress(54 + Math.round(40 * confirmed / size), 'uploading')
  }
}

export async function lookupPhotoMatch(checksum: string): Promise<PhotoMatch | null> {
  const { data, error } = await client.rpc('cms_photo_match', { p_checksum: checksum })
  if (error) throw Error('重复记录查询失败。' + chineseError(error, '请重新连接后重试。'))
  return (data as PhotoMatch | null) ?? null
}

async function importFile(file: File, identity: Identity, settings: UploadSettings, onProgress: Progress, row?: ExistingPhoto) {
  const { checksum, date, source, orientation } = await inspectFile(file)
  onProgress(5, 'processing')
  const save = () => storeInspected(source, orientation, identity, settings, onProgress, checksum, date, row)
  // Serialize matching files across same-origin tabs without blocking different photographs.
  return navigator.locks ? navigator.locks.request(`cms-import-${checksum}`, save) : save()
}

async function storeInspected(file: Blob, orientation: number, identity: Identity, settings: UploadSettings,
  onProgress: Progress, checksum: string, date?: string, row?: ExistingPhoto): Promise<ImportResult> {
  const { data, error } = await client.rpc('cms_claim_photo_import', { p_checksum: checksum })
  const claim = data as { match?: PhotoMatch | null; media_key?: string } | null
  if (error || !claim) throw Error('无法核对重复文件。' + chineseError(error, '请重新连接后重试。'))
  if (claim.match) {
    if (row) throw Error('这张照片已在影像库中，请选择其他文件。')
    const existing = claim.match.item
    if (existing.id === identity.id && !existing.deleted_at && claim.match.media_ready) {
      onProgress(100, 'saving')
      return { status: 'saved', id: existing.id, takenAt: existing.data.takenAt, detectedDate: date }
    }
    return { status: 'duplicate', match: claim.match, detectedDate: date }
  }
  if (!claim.media_key) throw Error('无法为照片分配存储位置，请检查网络后重试。')
  const mediaKey = claim.media_key
  const takenAt = (typeof row?.data.takenAt === 'string' ? row.data.takenAt : undefined) || (settings.overrideDate ? settings.date : date || settings.date)
  if (!takenAt) throw Error(noDate)
  const { blobs, ...dimensions } = await renderPhoto(file, orientation, onProgress)
  await putDerivatives(mediaKey, blobs, onProgress)
  const metadata = {
    story: '', alt: '', featured: false, downloadAllowed: false,
    ...metadataForPhoto(settings, takenAt, identity.sequence),
    // Leave authored captions untouched. New imports derive a label from live metadata on read.
    ...(row ? row.data : { title: '', captionIndex: identity.sequence }), takenAt, ...dimensions,
  }
  onProgress(97, 'saving')
  const result = await Promise.resolve(client.rpc('cms_save_items', { p_items: [{ kind: 'photo', id: identity.id, data: metadata,
    media_key: mediaKey, checksum, expected_updated_at: row?.updated_at ?? null }] })).catch(error => ({ error, data: null }))
  if (result.error || result.data !== 1) {
    // A saved row may outlive a lost response; another tab may also win the unique checksum race.
    const check = await lookupPhotoMatch(checksum).catch(() => null)
    if (check?.item.id === identity.id && check.item.media_key === mediaKey && !check.item.deleted_at && check.media_ready) {
      onProgress(100, 'saving')
      return { status: 'saved', id: identity.id, takenAt: check.item.data.takenAt, detectedDate: date }
    }
    if (check && !row) return { status: 'duplicate', match: check, detectedDate: date }
    const fallback = row ? '请刷新记录后重试。' : '请检查连接后重试此项。'
    throw Error((row ? '照片替换未确认。' : '草稿保存未确认。') + chineseError(result.error, fallback))
  }
  onProgress(100, 'saving')
  return { status: 'saved', id: identity.id, takenAt, detectedDate: date }
}

export async function uploadPhoto(file: File, identity: Identity, settings: UploadSettings, progress: Progress) {
  try { return await importFile(file, identity, settings, progress) }
  catch (error) { throw localizedError(error) }
}

export async function replacePhoto(file: File, row: ExistingPhoto, progress: Progress = () => {}) {
  try { await importFile(file, { id: row.id }, { ...blankUpload, date: '', overrideDate: false }, progress, row) }
  catch (error) { throw localizedError(error) }
}

/** A restore writes only absent derivatives of the same original, leaving the immutable key unchanged. */
export async function prepareRestoredPhoto(file: File, row: CmsItem, progress: Progress = () => {}) {
  try {
    if (!row.deleted_at || !row.media_key) throw Error('这张照片已不在回收站，请刷新后再操作。')
    const { checksum, source, orientation } = await inspectFile(file)
    if (checksum !== row.checksum) throw Error('所选文件与原照片不一致，无法恢复。')
    const existing = await existingDerivatives(row.media_key)
    if (variants.some(name => !existing.has(name + '.webp'))) {
      const { blobs } = await renderPhoto(source, orientation, progress)
      await putDerivatives(row.media_key, blobs, progress, existing)
    }
    progress(97, 'saving')
    return { id: row.id, expected_updated_at: row.updated_at }
  } catch (error) { throw localizedError(error) }
}

function localizedError(error: unknown) {
  return Error(chineseError(error, '处理失败，请确认浏览器使用安全连接，重新选择可读取的图片后重试。'))
}
