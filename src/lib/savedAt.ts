/**
 * When the service worker (public/sw.js) last saved a page or JSON for offline use — for the «آخر تحديث: …» stamp.
 * Browser only: every saved response carries an `X-Saved-At` ISO time. Returns null on the server, without the
 * Cache API, or for a path never saved. A fetch of /api/my-trip answered offline carries the same header itself.
 */
export const SAVED_AT_HEADER = 'x-saved-at'

export async function savedAt(path?: string): Promise<Date | null> {
  if (typeof window === 'undefined' || typeof caches === 'undefined') return null
  try {
    const hit = await caches.match(path ?? window.location.pathname)
    const at = hit?.headers.get(SAVED_AT_HEADER)
    return at ? new Date(at) : null
  } catch { return null }
}
