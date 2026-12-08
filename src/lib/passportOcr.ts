/**
 * Reading passports on the staff member's or pilgrim's own device: Tesseract finds the two lines of the
 * machine-readable strip and parseMrz keeps only what its check digits confirm. Images never leave the
 * device here. One reader is reused across a whole batch, since starting Tesseract is the slow part.
 * Browser-only.
 */
import { parseMrz, type MrzRead } from './mrz'

/** Draws part of the photo in grey, upscaled with contrast stretched: what the OCR reads best. */
export function prepare(img: ImageBitmap | HTMLCanvasElement, fromY: number): HTMLCanvasElement {
  const sy = Math.round(img.height * fromY)
  const sh = img.height - sy
  const scale = Math.min(3, Math.max(1, 1800 / img.width))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * scale); c.height = Math.round(sh * scale)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, sy, img.width, sh, 0, 0, c.width, c.height)
  const data = ctx.getImageData(0, 0, c.width, c.height)
  const px = data.data
  let lo = 255, hi = 0
  for (let i = 0; i < px.length; i += 4) {
    const g = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000
    px[i] = g; if (g < lo) lo = g; if (g > hi) hi = g
  }
  const span = Math.max(1, hi - lo)
  for (let i = 0; i < px.length; i += 4) { const v = ((px[i] - lo) / span) * 255; px[i] = px[i + 1] = px[i + 2] = v }
  ctx.putImageData(data, 0, 0)
  return c
}

/** The image turned by a few degrees on a white page, so a skewed strip lies level for the OCR. */
function rotate(img: ImageBitmap | HTMLCanvasElement, deg: number): HTMLCanvasElement {
  const rad = (deg * Math.PI) / 180
  const w = img.width, h = img.height
  const c = document.createElement('canvas')
  c.width = Math.ceil(Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)))
  c.height = Math.ceil(Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad)))
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate(rad); ctx.drawImage(img, -w / 2, -h / 2)
  return c
}

export interface PassportReader {
  read(img: ImageBitmap | HTMLCanvasElement, today: string): Promise<MrzRead | null>
  close(): Promise<void>
}

export async function createReader(onProgress?: (pct: number) => void): Promise<PassportReader> {
  const { createWorker, PSM } = await import('tesseract.js')
  const worker = await createWorker('eng', 1, {
    logger: (m) => { if (onProgress && m.status === 'recognizing text') onProgress(Math.round(m.progress * 100)) },
  })
  await worker.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<', tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
  return {
    async read(img, today) {
      let found: MrzRead | null = null
      const good = (r: MrzRead | null) => !!r && !!(r.passport_no || r.birth)
      // The strip sits at the bottom of the photo page; fall back to the whole photo if it was framed loosely.
      for (const fromY of [0.6, 0.4, 0]) {
        const { data } = await worker.recognize(prepare(img, fromY))
        found = parseMrz(data.text, today)
        if (good(found)) return found
      }
      // A photo taken at an angle: straighten it a few ways and try again. Only when the plain read failed.
      for (const deg of [-4, 4, -8, 8, -12, 12]) {
        const turned = rotate(img, deg)
        for (const fromY of [0.5, 0]) {
          const { data } = await worker.recognize(prepare(turned, fromY))
          const r = parseMrz(data.text, today)
          if (good(r)) { turned.width = 0; return r }
          if (r && !found) found = r
        }
        turned.width = 0
      }
      return found
    },
    close: async () => { await worker.terminate() },
  }
}

/** Each page of a PDF drawn to a canvas, one passport per page. The worker script is served from this site. */
export async function* pdfPages(file: File): AsyncGenerator<{ page: number; canvas: HTMLCanvasElement }> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs'
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  const pdf = await task.promise
  try {
    for (let n = 1; n <= Math.min(pdf.numPages, 200); n++) {
      const page = await pdf.getPage(n)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.min(3, 2000 / base.width) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height)
      await page.render({ canvas, viewport }).promise
      yield { page: n, canvas }
      page.cleanup()
    }
  } finally {
    await task.destroy()
  }
}
