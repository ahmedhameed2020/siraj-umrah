import type { PublishedGuide } from '@/content/guide/engine'

/** Fonts the guide's pages use, with their sizes in bytes (a test compares them with the files). */
export const GUIDE_FONTS: [string, number][] = [
  ['/fonts/amiri-arabic-400-normal.woff2', 108560],
  ['/fonts/amiri-arabic-700-normal.woff2', 99968],
  ['/fonts/amiri-quran-arabic-400-normal.woff2', 45680],
  ['/fonts/el-messiri-arabic-500-normal.woff2', 12876],
  ['/fonts/el-messiri-arabic-600-normal.woff2', 12916],
  ['/fonts/el-messiri-arabic-700-normal.woff2', 12212],
  ['/fonts/el-messiri-latin-600-normal.woff2', 14192],
  ['/fonts/el-messiri-latin-700-normal.woff2', 13956],
  ['/fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2', 42848],
  ['/fonts/ibm-plex-sans-arabic-arabic-500-normal.woff2', 45296],
  ['/fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2', 45688],
  ['/fonts/ibm-plex-sans-arabic-latin-400-normal.woff2', 19164],
  ['/fonts/ibm-plex-sans-arabic-latin-500-normal.woff2', 20088],
  ['/fonts/ibm-plex-sans-arabic-latin-600-normal.woff2', 20500],
]
/** Pages plus their scripts and styles, as measured in the browser test; shown to the pilgrim as «about». */
const APP_BYTES = 1_410_000

export interface GuideManifest { version: string; lang: string; pages: string[]; files: string[]; bytes: number; records: number; withdrawn: string[] }

export function guideManifest(g: PublishedGuide, lang: string, fonts: [string, number][]): GuideManifest {
  const pictures = g.records.flatMap((r) => (r.picture ? [r.picture] : []))
  const audio = g.records.flatMap((r) => (r.audio ? [r.audio] : []))
  return {
    version: `${lang}-${g.version}`, lang, records: g.records.length, withdrawn: g.withdrawn,
    // /guide/learn exists only while something in it is published.
    pages: ['/guide', '/guide/umrah', '/guide/duas', ...(g.records.length ? ['/guide/learn'] : [])],
    files: [...fonts.map(([f]) => f), ...pictures.map((p) => p.src), ...audio.map((a) => a.src)], bytes: APP_BYTES + [...pictures, ...audio].reduce((n, p) => n + p.bytes, 0) + fonts.reduce((n, [, b]) => n + b, 0),
  }
}
