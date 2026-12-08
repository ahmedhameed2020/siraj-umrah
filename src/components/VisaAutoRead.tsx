'use client'
/**
 * «اقرأ التأشيرة»: reads the uploaded visa on this device (the PDF's text, or OCR of a photo), fills the
 * visa number and dates, and ticks each point that agrees with the pilgrim. Nothing is saved until the
 * staff member presses «حفظ المطابقة». The file never leaves the browser for reading.
 */
import { useRef, useState } from 'react'
import { nationalityOf } from '@/lib/mrz'
import { linesFromItems, matchVisa, parseVisaText, type VisaPoints, type VisaRead } from '@/lib/visaRead'

type Pilgrim = { name_en: string; passport_no: string; nationality: string; birth_date: string }

async function pdfText(data: ArrayBuffer): Promise<{ text: string; pages: HTMLCanvasElement[] }> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs'
  const task = pdfjs.getDocument({ data: new Uint8Array(data) })
  const pdf = await task.promise
  try {
    let text = ''
    const pages: HTMLCanvasElement[] = []
    for (let n = 1; n <= Math.min(pdf.numPages, 3); n++) {
      const page = await pdf.getPage(n)
      text += linesFromItems((await page.getTextContent()).items as { str: string; transform: number[] }[]) + '\n'
      if (!/Visa\s*No/i.test(text)) {
        // A scanned PDF has no text layer: draw the page so it can be read like a photo.
        const viewport = page.getViewport({ scale: Math.min(3, 2000 / page.getViewport({ scale: 1 }).width) })
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height)
        await page.render({ canvas, viewport }).promise
        pages.push(canvas)
      }
    }
    return { text, pages }
  } finally {
    await task.destroy()
  }
}

async function ocr(images: HTMLCanvasElement[], onProgress: (pct: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('eng', 1, { logger: (m) => { if (m.status === 'recognizing text') onProgress(Math.round(m.progress * 100)) } })
  try {
    let text = ''
    for (const img of images) text += (await worker.recognize(img)).data.text + '\n'
    return text
  } finally {
    await worker.terminate()
  }
}

/** A photo drawn to a canvas, enlarged when small so the printed labels are big enough to read. */
function toCanvas(img: ImageBitmap): HTMLCanvasElement {
  const scale = Math.min(3, Math.max(1, 2000 / img.width))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  img.close()
  return c
}

const POINTS: [keyof VisaPoints, string, (r: VisaRead) => string | undefined][] = [
  ['name_ok', 'الاسم', (r) => r.name_en],
  ['passport_ok', 'رقم الجواز', (r) => r.passport_no],
  ['nationality_ok', 'الجنسية', (r) => (r.iso3 ? nationalityOf(r.iso3) ?? r.iso3 : undefined)],
  ['birth_ok', 'تاريخ الميلاد', (r) => r.birth_date],
  ['umrah_ok', 'نوع التأشيرة', (r) => r.type_text],
]

export default function VisaAutoRead({ docId, pilgrim }: { docId: string; pilgrim: Pilgrim }) {
  const box = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState<{ read: VisaRead; points: VisaPoints } | null>(null)

  async function run() {
    setState('busy'); setProgress('جارٍ فتح التأشيرة…')
    try {
      const res = await fetch(`/admin/documents/${docId}`, { credentials: 'same-origin' })
      if (!res.ok) throw new Error(String(res.status))
      const type = res.headers.get('content-type') ?? ''
      const data = await res.arrayBuffer()
      let text = ''
      if (type.includes('pdf')) {
        const got = await pdfText(data)
        text = got.text
        if (got.pages.length) { setProgress('الملف صورة ممسوحة، جارٍ قراءته…'); text += await ocr(got.pages, (p) => setProgress(`جارٍ القراءة ${p}%`)) }
      } else {
        setProgress('جارٍ قراءة الصورة…')
        text = await ocr([toCanvas(await createImageBitmap(new Blob([data], { type })))], (p) => setProgress(`جارٍ القراءة ${p}%`))
      }
      const read = parseVisaText(text)
      if (!read.visa_no && !read.passport_no) { setState('failed'); return }
      const points = matchVisa(read, pilgrim)
      fill(read, points)
      setResult({ read, points }); setState('done')
    } catch {
      setState('failed')
    }
  }

  /** Puts what was read into the form around this box; a point that differs is unticked, one not read is left alone. */
  function fill(read: VisaRead, points: VisaPoints) {
    const form = box.current?.closest('form')
    if (!form) return
    const set = (name: string, value?: string) => {
      const el = form.elements.namedItem(name) as HTMLInputElement | null
      if (el && value) el.value = value
    }
    set('visa_no', read.visa_no); set('valid_from', read.valid_from); set('valid_until', read.valid_until)
    for (const [name] of POINTS) {
      const el = form.elements.namedItem(name) as HTMLInputElement | null
      if (el && points[name] !== null) el.checked = points[name]!
    }
  }

  const mismatches = result ? POINTS.filter(([k]) => result.points[k] === false).length : 0
  return (
    <div className="vm-read" ref={box}>
      <button type="button" className="back" onClick={run} disabled={state === 'busy'}>
        {state === 'busy' ? progress : state === 'done' ? 'اقرأ التأشيرة مرة أخرى' : 'اقرأ التأشيرة تلقائيًا'}
      </button>
      {state === 'failed' && <p className="vm-read-note bad" role="status">تعذّرت قراءة التأشيرة من الملف. طابقها بالنظر وعلِّم البنود بنفسك.</p>}
      {state === 'done' && result && (
        <div role="status">
          <p className={`vm-read-note ${mismatches ? 'bad' : 'ok'}`}>
            {mismatches ? mismatches === 1 ? 'قُرئت التأشيرة: بند واحد لا يطابق. راجعه قبل الحفظ.' : mismatches === 2 ? 'قُرئت التأشيرة: بندان لا يطابقان. راجعهما قبل الحفظ.' : `قُرئت التأشيرة: ${mismatches} بنود لا تطابق. راجعها قبل الحفظ.` : 'قُرئت التأشيرة وعُلِّمت البنود المطابقة. راجعها ثم احفظ.'}
          </p>
          <ul className="vm-read-list">
            {POINTS.map(([k, label, value]) => {
              const ok = result.points[k]
              return (
                <li key={k} className={ok === true ? 'ok' : ok === false ? 'bad' : 'none'}>
                  <span aria-hidden="true">{ok === true ? '✓' : ok === false ? '✗' : '—'}</span> {label}: {value(result.read) ? <bdi>{value(result.read)}</bdi> : 'لم يُقرأ'}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
