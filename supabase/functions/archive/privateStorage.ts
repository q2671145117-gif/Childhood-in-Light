/** Replace this reader when moving the secured derivatives to a different object store. */
export function createMediaReader(origin: string, credentials: Headers) {
  return (key: string, variant: string, request: Request) => fetch(
    origin + '/storage/v1/object/cms-media/' + key + '/' + variant + '.webp',
    { method: request.method, headers: credentials, cache: 'no-store', redirect: 'error', signal: request.signal },
  )
}
