import { client } from './client'

type StorageResult<T> = { data: T; error: null } | { data: null; error: Error }
interface PrivateMediaStorage {
  list(key: string): Promise<StorageResult<{ name: string }[]>>
  upload(path: string, blob: Blob): Promise<{ error: Error | null }>
  download(path: string): Promise<StorageResult<Blob>>
  createSignedUrl(path: string, seconds: number): Promise<StorageResult<{ signedUrl: string }>>
  createSignedUrls(paths: string[], seconds: number): Promise<StorageResult<{ error: string | null; path: string | null; signedUrl: string | null }[]>>
}

const storage = () => client.storage.from('cms-media')

/** Uploads are immutable. Callers receive private objects or time-limited preview links. */
export const privateStorage: PrivateMediaStorage = {
  list: key => storage().list(key, { limit: 10 }),
  upload: (path, blob) => storage().upload(path, blob, { upsert: false, contentType: 'image/webp', cacheControl: '0' }),
  download: path => storage().download(path),
  createSignedUrl: (path, seconds) => storage().createSignedUrl(path, seconds),
  createSignedUrls: (paths, seconds) => storage().createSignedUrls(paths, seconds),
}
