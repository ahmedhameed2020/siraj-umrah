/** Shared by the reviewer's report and the booklets: fonts embedded as data, and the diagrams' print colours. */
import { readFileSync } from 'node:fs'
const ARABIC = 'U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200F,U+2000-206F,U+25CC'
const face = (family: string, weight: number, file: string, range?: string) =>
  `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(`public/fonts/${file}`).toString('base64')}) format('woff2')${range ? `;unicode-range:${range}` : ''}}`
const LATIN = 'U+0000-00FF,U+2013-2014,U+2018-201D,U+2022,U+2026'
export const FONT_CSS = [
  ...[400, 500, 600].flatMap((w) => [face('IBM Plex Sans Arabic', w, `ibm-plex-sans-arabic-arabic-${w}-normal.woff2`, ARABIC), face('IBM Plex Sans Arabic', w, `ibm-plex-sans-arabic-latin-${w}-normal.woff2`, LATIN)]),
  ...[600, 700].flatMap((w) => [face('El Messiri', w, `el-messiri-arabic-${w}-normal.woff2`, ARABIC), face('El Messiri', w, `el-messiri-latin-${w}-normal.woff2`, LATIN)]),
  ...[400, 700].map((w) => face('Amiri', w, `amiri-arabic-${w}-normal.woff2`)), face('Amiri Quran', 400, 'amiri-quran-arabic-400-normal.woff2'),
].join('')
export const DRAWING_VARS = ':root{--il-ink:#123D35;--il-dark:#1b1b1b;--il-gold:#B89B5E;--il-paper:#FAF7EF;--il-soft:#DCE8DF;--il-mark:#A33A2C;--il-ok:#1B7A4E}'
