'use client'

import { useState } from 'react'
import { useT } from '@/i18n/client'

interface Saved { rating: number; text: string; consent: boolean; status: 'new' | 'published' | 'hidden' }

/** After the trip: a rating and a few lines in the pilgrim's own words, with consent asked separately. */
export function QuoteCard({ saved, notice }: { saved: Saved | null; notice?: string }) {
  const { t } = useT()
  const [editing, setEditing] = useState(!saved)
  const [rating, setRating] = useState(saved?.rating ?? 0)
  const [text, setText] = useState(saved?.text ?? '')
  const left = 280 - [...text].length

  if (saved && !editing) {
    return (
      <section className="p-quote" id="quote">
        <small>{t('portal.quote.savedEyebrow')}</small>
        <h2>{t('portal.quote.savedTitle')}</h2>
        {/* A plain <p> cannot carry a label: the stars are an image of the rating, read as «4 من 5». */}
        <p className="p-quote-stars"><span role="img" aria-label={t('portal.quote.stars', { n: saved.rating })}>{'★'.repeat(saved.rating)}{'☆'.repeat(5 - saved.rating)}</span></p>
        <blockquote>{saved.text}</blockquote>
        <p className="p-quote-state">
          {t(!saved.consent ? 'portal.quote.private' : saved.status === 'published' ? 'portal.quote.published' : 'portal.quote.pending')}
        </p>
        {notice && <p className="reg-hint" role="status">{notice}</p>}
        <div className="p-quote-row">
          <button type="button" className="back" onClick={() => setEditing(true)}>{t('portal.quote.edit')}</button>
          {saved.consent && (
            <form method="post" action="/portal/do/quote-withdraw"><button type="submit" className="back">{t('portal.quote.withdraw')}</button></form>
          )}
        </div>
      </section>
    )
  }

  return (
    <section className="p-quote" id="quote">
      <small>{t('portal.quote.eyebrow')}</small>
      <h2>{t('portal.quote.title')}</h2>
      {notice && <p className="reg-warn" role="alert">{notice}</p>}
      <form method="post" action="/portal/do/quote" onSubmit={(e) => { if (!rating || !text.trim()) e.preventDefault() }}>
        <fieldset className="p-quote-rate">
          <legend>{t('portal.quote.rating')}</legend>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className={n <= rating ? 'on' : undefined}>
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} required />
              <span aria-hidden="true">★</span><span className="sr-only">{t('portal.quote.stars', { n })}</span>
            </label>
          ))}
        </fieldset>
        <label className="p-quote-text">
          <span>{t('portal.quote.text')}</span>
          <textarea name="text" rows={4} maxLength={280} required value={text} onChange={(e) => setText(e.target.value)} placeholder={t('portal.quote.placeholder')} />
          <small className={left < 20 ? 'low' : undefined}>{t('portal.quote.left', { count: left })}</small>
        </label>
        <label className="p-quote-consent">
          <input type="checkbox" name="consent" value="1" defaultChecked={saved?.consent ?? false} />
          <span>{t('portal.quote.consent')}</span>
        </label>
        <button type="submit" className="btn wide" disabled={!rating || !text.trim()}>{t('portal.quote.send')}</button>
        {saved && <button type="button" className="back wide" onClick={() => setEditing(false)}>{t('portal.quote.cancel')}</button>}
      </form>
    </section>
  )
}
