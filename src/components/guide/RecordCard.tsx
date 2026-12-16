'use client'

import { useState } from 'react'
import type { View } from '@/content/guide/engine'
import { useT } from '@/i18n/client'

/** One idea of the guide. In the simplified view only the action and the words remain. */
export function RecordCard({ r, preview, simple, fav, read, note, onFav, onRead, onNote }: {
  r: View; preview: boolean; simple: boolean; fav: boolean; read: boolean; note: string; onFav: () => void; onRead: () => void; onNote: (v: string) => void
}) {
  const { t, dir } = useT()
  const [writing, setWriting] = useState(false)
  const [done, setDone] = useState('')
  const words = [r.title, ...(r.dua ? [r.dua.when] : r.body), r.correct, ...r.quotes.map((q) => `${q.kind === 'quran' ? `﴿${q.text}﴾` : q.text}\n(${q.ref})`)].filter(Boolean).join('\n')

  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setDone(t('guide.learn.copied')) } catch { setDone(t('guide.learn.copyFailed')) } }
  const share = async () => {
    const url = `${location.origin}/guide/learn#c${r.chapter}`
    if (!navigator.share) return copy(`${words}\n${url}`)
    try { await navigator.share({ title: r.title, text: words, url }) } catch { /* closed by the pilgrim */ }
  }

  return (
    <article className={`gl-card ${r.kind}`} id={r.id}>
      <header>
        <h3>{r.title}</h3>
        {(r.ruling || r.dua || (preview && r.state !== 'approved')) && (
          <p className="gl-tags" dir={dir}>
            {r.ruling && <span className={`rule ${r.ruling}`}>{t(`guide.learn.ruling.${r.ruling}`)}</span>}
            {r.dua && <span>{t(`guide.learn.duaType.${r.dua.type}`)}</span>}
            {preview && r.state !== 'approved' && <span className="state">{t(`guide.learn.state.${r.state}`)}</span>}
          </p>
        )}
      </header>
      {r.dua && <p className="when">{r.dua.when}{r.dua.repeat && <b> · {r.dua.repeat}</b>}</p>}
      {r.body.length > 1 ? <ul className="gl-lines">{r.body.map((b) => <li key={b}>{b}</li>)}</ul> : r.body.map((b) => <p key={b}>{b}</p>)}
      {r.correct && <p className="gl-right"><b>{t('guide.learn.correct')}</b> {r.correct}</p>}
      {(r.men || r.women) && <dl className="gl-who">{r.men && <div><dt>{t('guide.learn.men')}</dt><dd>{r.men}</dd></div>}{r.women && <div><dt>{t('guide.learn.women')}</dt><dd>{r.women}</dd></div>}</dl>}
      {r.quotes.map((q) => (
        <figure key={q.ref + q.kind} className={`gl-quote ${q.kind}`} dir="rtl" lang="ar">
          <blockquote>{q.kind === 'quran' ? `﴿${q.text}﴾` : q.text}</blockquote>
          <figcaption>{q.ref}</figcaption>
          {q.meaning && <p dir={dir}>{q.meaning}</p>}
        </figure>
      ))}
      {/* Our own precision diagram: SVG text from the repository, never from a user. */}
      {r.drawing && <div className="gl-draw" role="img" aria-label={r.drawing.alt} dangerouslySetInnerHTML={{ __html: r.drawing.svg }} />}
      {r.audio && <audio controls preload="none" src={r.audio.src} aria-label={r.audio.title} />}
      {!simple && (r.why || r.difference || r.sources.length > 0) && (
        <details><summary>{t('guide.learn.more')}</summary>
          {r.why && <p><b>{t('guide.learn.why')}</b> {r.why}</p>}
          {r.difference && <p><b>{t('guide.learn.difference')}</b> {r.difference}</p>}
          {r.sources.length > 0 && <ul className="gl-src">{r.sources.map((x) => <li key={x.title + (x.at ?? '')}>{x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a> : x.title}{x.at && ` (${x.at})`}</li>)}</ul>}
        </details>
      )}
      <div className="gl-acts" dir={dir}>
        <button type="button" aria-pressed={read} onClick={onRead}>{t(read ? 'guide.learn.readDone' : 'guide.learn.markRead')}</button>
        <button type="button" aria-pressed={fav} onClick={onFav}>{t(fav ? 'guide.learn.saved' : 'guide.learn.save')}</button>
        {!simple && <>
          {r.quotes.length > 0 && <button type="button" onClick={() => copy(words)}>{t('guide.learn.copy')}</button>}
          <button type="button" onClick={share}>{t('guide.learn.share')}</button>
          <button type="button" aria-expanded={writing || !!note} onClick={() => setWriting((w) => !w)}>{t('guide.learn.note')}</button>
        </>}
        <span role="status">{done}</span>
      </div>
      {!simple && (writing || note) && <label className="gl-note"><span>{t('guide.learn.noteHint')}</span><textarea rows={2} value={note} maxLength={500} onChange={(e) => onNote(e.target.value)} /></label>}
    </article>
  )
}
