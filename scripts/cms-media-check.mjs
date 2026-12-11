// Run with `node scripts/cms-media-check.mjs`. All generated pixels and tags stay on localhost.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

function pngChunk(tag, data) {
  const body = Buffer.concat([Buffer.from(tag), data]); let crc = -1
  for (const byte of body) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  const chunk = Buffer.alloc(12 + data.length)
  chunk.writeUInt32BE(data.length); body.copy(chunk, 4); chunk.writeUInt32BE((crc ^ -1) >>> 0, chunk.length - 4)
  return chunk
}

function addFixtureExif(raw, type) {
  // Little-endian TIFF with orientation 6, a capture date and a synthetic GPSVersionID.
  const tiff = Buffer.alloc(106); tiff.write('II'); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4)
  function directory(at, entries) {
    tiff.writeUInt16LE(entries.length, at)
    entries.forEach(([tag, format, count, value], i) => {
      const pos = at + 2 + 12 * i
      tiff.writeUInt16LE(tag, pos); tiff.writeUInt16LE(format, pos + 2)
      tiff.writeUInt32LE(count, pos + 4); tiff.writeUInt32LE(value, pos + 8)
    })
  }
  directory(8, [[274, 3, 1, 6], [34665, 4, 1, 50], [34853, 4, 1, 68]])
  directory(50, [[36867, 2, 20, 86]]); directory(68, [[0, 1, 4, 0x00000302]])
  tiff.write('2025:09:13 09:45:00\0', 86)
  if (type === 'jpeg') {
    const app1 = Buffer.concat([Buffer.from([255,225,0,0]), Buffer.from('Exif\0\0'), tiff]); app1.writeUInt16BE(app1.length - 2, 2)
    return Buffer.concat([raw.subarray(0,2), app1, raw.subarray(2)])
  }
  if (type === 'png') return Buffer.concat([raw.subarray(0,33), pngChunk('eXIf', tiff), raw.subarray(33)])
  const vp8x = Buffer.alloc(18); vp8x.write('VP8X'); vp8x.writeUInt32LE(10,4); vp8x[8] = 8
  vp8x.writeUIntLE(119,12,3); vp8x.writeUIntLE(39,15,3)
  const chunk = Buffer.alloc(8); chunk.write('EXIF'); chunk.writeUInt32LE(tiff.length,4)
  const extended = raw.subarray(12,16).toString() === 'VP8X'
  if (extended) raw[20] |= 8
  const image = Buffer.concat(extended ? [raw,chunk,tiff] : [raw.subarray(0,12), vp8x, raw.subarray(12), chunk, tiff]); image.writeUInt32LE(image.length - 8, 4)
  return image
}

const vite = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
let browser
try {
  await vite.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] })
  const page = await browser.newPage()
  await page.route('**/media-test', route => route.fulfill({contentType: 'text/html', body: '<!doctype html><title>照片处理测试</title>'}))
  await page.goto(vite.resolvedUrls.local[0] + 'media-test')
  for (const type of ['jpeg','png','webp']) {
    const url = await page.evaluate(type => {
      const canvas = document.createElement('canvas'); canvas.width = 120; canvas.height = 40
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#d31518'; ctx.fillRect(0,0,60,40)
      ctx.fillStyle = '#188323'; ctx.fillRect(60,0,60,40)
      return canvas.toDataURL('image/' + type)
    },type)
    let input = addFixtureExif(Buffer.from(url.split(',')[1], 'base64'), type)
    if (type === 'png') {
      input = Buffer.concat([input.subarray(0, 33), pngChunk('raNd', Buffer.alloc(180 * 1024)), input.subarray(33)])
    } else if (type === 'webp') {
      const exifOffset = input.lastIndexOf('EXIF')
      const padding = Buffer.alloc(8 + 180 * 1024)
      padding.write('JUNK')
      padding.writeUInt32LE(padding.length - 8, 4)
      input = Buffer.concat([input.subarray(0, exifOffset), padding, input.subarray(exifOffset)])
      input.writeUInt32LE(input.length - 8, 4)
    }
    console.log(`校验 ${type} 派生图`);
    const result = await page.evaluate(async ({bytes, type}) => {
      const { preparePhoto, prepareUploadPreview } = await import('/src/admin/media.ts')
      const file = new File([new Uint8Array(bytes)], 'sample.' + type, {type: 'image/' + type})
      const photo = await preparePhoto(file)
      const preview = await prepareUploadPreview(file, 64)
      const thumb = await createImageBitmap(preview.thumb)
      const previewSize = [preview.date, preview.width, preview.height, thumb.width, thumb.height]
      thumb.close()
      const checks = []
      for (const [name, blob] of Object.entries(photo.blobs)) {
        const data = new Uint8Array(await blob.arrayBuffer()); const view = new DataView(data.buffer)
        const tags = []
        for (let p = 12; p + 8 <= data.length;) {
          tags.push(String.fromCharCode(...data.subarray(p,p+4)))
          const size = view.getUint32(p+4, true); p += 8 + size + size % 2
        }
        const bitmap = await createImageBitmap(blob), canvas = document.createElement('canvas')
        canvas.width = bitmap.width; canvas.height = bitmap.height
        const ctx = canvas.getContext('2d'); ctx.drawImage(bitmap,0,0); bitmap.close()
        const pixel = y => ctx.getImageData(Math.floor(canvas.width/2),Math.floor(canvas.height*y),1,1).data
        const a = pixel(.2), b = pixel(.8)
        checks.push(blob.type === 'image/webp' && !tags.includes('EXIF') && !tags.includes('XMP ') &&
          canvas.width === photo.variantWidths[name] && canvas.height > canvas.width && a[0] > a[1] && b[1] > b[0])
      }
      return [photo.date,photo.width,photo.height,checks,previewSize]
    },{type,bytes:Array.from(input)})
    assert.deepEqual(result, ['2025-09-13',40,120,Array(5).fill(true),['2025-09-13',40,120,21,64]], type)
  }
  const batch = await page.evaluate(async () => {
    const { preparePhoto } = await import('/src/admin/media.ts')
    const hashes = new Set(); let index = 0, variants = 0
    async function worker() {
      while (index < 100) {
        const n = index++, canvas = document.createElement('canvas'); canvas.width = 17; canvas.height = 23
        const ctx = canvas.getContext('2d'); ctx.fillStyle = `rgb(${n},${n+17},${n+57})`; ctx.fillRect(0,0,17,23)
        const blob = await new Promise(resolve => canvas.toBlob(resolve)); const file = new File([blob], `测试-${n}.png`)
        const result = await preparePhoto(file); hashes.add(result.checksum); variants += Object.keys(result.blobs).length
      }
    }
    await Promise.all([worker(),worker(),worker()]); return [hashes.size,variants]
  })
  assert.deepEqual(batch,[100,500]); console.log('真实浏览器通过。100 张合成图生成 500 张派生图，三种输入格式的旋转、拍摄日期及元数据清除均正常。')
} finally { await browser?.close(); await vite.close() }
