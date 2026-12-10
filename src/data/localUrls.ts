// Local Supabase has its own port. Never accept a loopback HTTP image from a hosted Pages document.
export function localDevelopmentUrl(url: URL) {
  const local = (host: string) => ['localhost', '127.0.0.1', '[::1]'].includes(host)
  return typeof location !== 'undefined' && local(location.hostname) && local(url.hostname) && url.protocol === 'http:'
}
