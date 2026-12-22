/**
 * A server address as typed, as a full one: without its trailing slashes, and with a scheme where
 * it has none ("tv.example.com/jellyfin"). A name on the open internet is https; one at home (an IP
 * address, a single word, localhost, .local, .lan, .home) is the plain http those servers speak.
 */
export function normalizeServerUrl(url: string): string {
  const bare = url.trim().replace(/\/+$/, '')
  if (!bare || SCHEME.test(bare)) return bare
  return `${onlyAtHome(bare) ? 'http' : 'https'}://${bare}`
}

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i
const AT_HOME = /^(\d{1,3}\.){3}\d{1,3}$|^localhost$|^[^.]+$|\.local$|\.lan$|\.home$/i

/** Whether an address, with its scheme or without, is one at home, where plain http is what servers speak. */
export function onlyAtHome(url: string): boolean {
  return AT_HOME.test(url.trim().replace(SCHEME, '').split(/[/:]/)[0] ?? '')
}
