'use client'

import { useState } from 'react'
import type { View } from '@/content/guide/engine'
import { useT } from '@/i18n/client'
import { Listen } from './Listen'
import { Icon, Row, Sheet } from './ui'

export interface CardActions { fav: boolean; note: string; simple: boolean; preview: boolean; onFav: () => void; onNote: (v: string) => void; toast: (s: string) => void }

const quoted = (q: View['quotes'][number]) => (q.kind === 'quran' ? `﴿${q.text}﴾` : q.text)
export const wordsOf = (r: View) => [r.title, ...(r.dua ? [r.dua.when] : r.body), r.correct, ...r.quotes.map((q) => `${quoted(q)}\n(${q.ref})`)].filter(Boolean).join('\n')

export function Quotes({ r, dir }: { r: View; dir: 'rtl' | 'ltr' }) {
  return r.quotes.map((q) => (
    <figure key={q.ref + q.kind} className={`ga-quote ${q.kind}`} dir="rtl" lang="ar">
      <blockquote>{quoted(q)}</blockquote>
      <figcaption>{q.ref}</figcaption>
      {q.meaning && <p dir={dir}>{q.meaning}</p>}
    </figure>
  ))
}

/** Copy, share and a private note: one sheet, so the reading itself stays clear of buttons. */
export function ActionSheet({ r, open, onClose, a }: { r: View; open: boolean; onClose: () => void; a: CardActions }) {
  const { t } = useT()
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); a.toast(t('guide.learn.copied')) } catch { a.toast(t('guide.learn.copyFailed')) } onClose() }
  const share = async () => {
    const url = `${location.origin}/guide/learn#c${r.chapter}`
    if (!navigator.share) return copy(`${wordsOf(r)}\n${url}`)
    try { await navigator.share({ title: r.title, text: wordsOf(r), url }) } catch { /* closed by the pilgrim */ }
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title={r.title}>
      <ul className="ga-list">
        <Row icon="copy" title={t('guide.learn.copy')} onClick={() => copy(wordsOf(r))} end={<></>} />
        <Row icon="share" title={t('guide.learn.share')} onClick={share} end={<></>} />
      </ul>
      <label className="ga-note"><b>{t('guide.learn.note')}</b><textarea rows={3} value={a.note} maxLength={500} onChange={(e) => a.onNote(e.target.value)} /><small>{t('guide.learn.noteHint')}</small></label>
    </Sheet>
  )
}

/** A picture and, when it has any, numbered names for the things in it: real text, so it is read aloud and translated. */
function Pic({ p }: { p: NonNullable<View['picture']> }) {
  // eslint-disable-next-line @next/next/no-img-element -- served by our own gated route and kept offline by its address
  const img = <img className="ga-pic" src={p.src} alt={p.alt} width={p.width} height={p.height} loading="lazy" decoding="async" />
  if (!p.labels) return img
  return (
    <figure className="ga-fig">
      <div>{img}{p.labels.map((l, i) => <b key={l.text} aria-hidden="true" style={{ left: `${l.x}%`, top: `${l.y}%` }}>{i + 1}</b>)}</div>
      <figcaption><ol>{p.labels.map((l) => <li key={l.text}>{l.text}</li>)}</ol></figcaption>
    </figure>
  )
}

/** One idea of the guide. In the simplified view only the action and the words remain. */
export function RecordCard({ r, a }: { r: View; a: CardActions }) {
  const { t, dir } = useT()
  const [open, setOpen] = useState(false)
  return (
    <article className={`ga-card ${r.kind}`}>
      {r.picture && !a.simple && <Pic p={r.picture} />}
      <header>
        <div>
          {r.ruling && <p className={`ga-rule ${r.ruling}`} dir={dir}>{t(`guide.learn.ruling.${r.ruling}`)}</p>}
          <h3>{r.title}</h3>
        </div>
        <button type="button" className="ga-ib" aria-pressed={a.fav} aria-label={t(a.fav ? 'guide.learn.saved' : 'guide.learn.save')} onClick={a.onFav}><Icon name="save" fill={a.fav} /></button>
        {!a.simple && <button type="button" className="ga-ib" aria-label={t('guide.app.options')} onClick={() => setOpen(true)}><Icon name="dots" /></button>}
      </header>
      {r.dua && <p className="when">{r.dua.when} {r.dua.repeat && <b>{r.dua.repeat}</b>}</p>}
      {r.body.length > 1 ? <ul className="ga-lines">{r.body.map((b) => <li key={b}>{b}</li>)}</ul> : r.body.map((b) => <p key={b}>{b}</p>)}
      {r.notice && <p className="ga-warn" role="note"><Icon name="note" size={20} /><span><b>{t('guide.learn.notice')}</b> {r.notice}</span></p>}
      {/* Our own precision diagram: SVG text from the repository, never from a user. */}
      {r.drawing && <div className="ga-draw" role="img" aria-label={r.drawing.alt} dangerouslySetInnerHTML={{ __html: r.drawing.svg }} />}
      {r.correct && <p className="ga-right"><Icon name="check" size={22} /><span><b className="sr-only">{t('guide.learn.correct')}</b> {r.correct}</span></p>}
      {(r.men || r.women) && <dl className="ga-who">{r.men && <div><dt>{t('guide.learn.men')}</dt><dd>{r.men}</dd></div>}{r.women && <div><dt>{t('guide.learn.women')}</dt><dd>{r.women}</dd></div>}</dl>}
      <Quotes r={r} dir={dir} />
      {r.audio && <Listen track={r.audio} />}
      {a.note && <p className="ga-mine"><Icon name="note" size={18} /> {a.note}</p>}
      {!a.simple && (r.why || r.difference || r.sources.length > 0) && (
        <details><summary>{t('guide.learn.more')}{a.preview && r.state !== 'approved' && <small>{t(`guide.learn.state.${r.state}`)}</small>}</summary>
          {r.why && <p><b>{t('guide.learn.why')}</b> {r.why}</p>}
          {r.difference && <p><b>{t('guide.learn.difference')}</b> {r.difference}</p>}
          {r.sources.length > 0 && <ul className="ga-src">{r.sources.map((x) => <li key={x.title + (x.at ?? '')}>{x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a> : x.title}{x.at && ` (${x.at})`}</li>)}</ul>}
        </details>
      )}
      <ActionSheet r={r} open={open} onClose={() => setOpen(false)} a={a} />
    </article>
  )
}
