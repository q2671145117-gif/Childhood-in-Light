import { privateStorage } from '../privateStorage'

/** Signed URLs never enter the preview DOM or persistent cache. Object URLs live with the mounted panel. */
export async function loadImages(paths: string[], signal: AbortSignal, created: string[]) {
  const urls = new Map<string, string>()
  if (!paths.length) return urls
  const response = await privateStorage.createSignedUrls(paths, 180)
  if (response.error || !response.data) throw new Error('无法读取私密预览图，请检查登录和素材。')
  if (response.data.length !== paths.length) throw new Error('部分素材缺少预览文件。')
  let index = 0
  const rows = response.data
  async function load() {
    while (index < rows.length && !signal.aborted) {
      const row = rows[index++]
      if (!row.path || !row.signedUrl || row.error) throw new Error('素材已变更，请刷新照片库。')
      const asset = await fetch(row.signedUrl, {
        signal,
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      if (!asset.ok) throw new Error('私密预览图暂时无法打开。')
      const blob = await asset.blob()
      if (signal.aborted) return
      const url = URL.createObjectURL(blob)
      created.push(url)
      urls.set(row.path, url)
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, paths.length) }, load))
  return urls
}
