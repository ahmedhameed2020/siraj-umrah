'use client'

import { useState } from 'react'

interface Saved { rating: number; text: string; consent: boolean; status: 'new' | 'published' | 'hidden' }

/** After the trip: a rating and a few lines in the pilgrim's own words, with consent asked separately. */
export function QuoteCard({ saved, notice }: { saved: Saved | null; notice?: string }) {
  const [editing, setEditing] = useState(!saved)
  const [rating, setRating] = useState(saved?.rating ?? 0)
  const [text, setText] = useState(saved?.text ?? '')
  const left = 280 - [...text].length

  if (saved && !editing) {
    return (
      <section className="p-quote" id="quote">
        <small>رأيك في الرحلة</small>
        <h2>جزاك الله خيرًا، وصلنا رأيك</h2>
        {/* A plain <p> cannot carry a label: the stars are an image of the rating, read as «4 من 5». */}
        <p className="p-quote-stars"><span role="img" aria-label={`${saved.rating} من 5`}>{'★'.repeat(saved.rating)}{'☆'.repeat(5 - saved.rating)}</span></p>
        <blockquote>{saved.text}</blockquote>
        <p className="p-quote-state">
          {!saved.consent ? 'يصل إلى المكتب فقط، ولا يُنشر.'
            : saved.status === 'published' ? 'منشور باسمك الأول على موقعنا وفي إعلاناتنا.'
            : 'وافقت على نشره باسمك الأول، وسيُنشر بعد مراجعة المكتب.'}
        </p>
        {notice && <p className="reg-hint" role="status">{notice}</p>}
        <div className="p-quote-row">
          <button type="button" className="back" onClick={() => setEditing(true)}>عدّل رأيك</button>
          {saved.consent && (
            <form method="post" action="/portal/do/quote-withdraw"><button type="submit" className="back">اسحب موافقتي على النشر</button></form>
          )}
        </div>
      </section>
    )
  }

  return (
    <section className="p-quote" id="quote">
      <small>حمدًا لله على السلامة</small>
      <h2>كيف كانت رحلتك؟</h2>
      {notice && <p className="reg-warn" role="alert">{notice}</p>}
      <form method="post" action="/portal/do/quote" onSubmit={(e) => { if (!rating || !text.trim()) e.preventDefault() }}>
        <fieldset className="p-quote-rate">
          <legend>تقييمك</legend>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className={n <= rating ? 'on' : undefined}>
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} required />
              <span aria-hidden="true">★</span><span className="sr-only">{n} من 5</span>
            </label>
          ))}
        </fieldset>
        <label className="p-quote-text">
          <span>اكتب رأيك بكلماتك</span>
          <textarea name="text" rows={4} maxLength={280} required value={text} onChange={(e) => setText(e.target.value)} placeholder="ما الذي أعجبك؟ وما الذي نحسّنه؟" />
          <small className={left < 20 ? 'low' : undefined}>{left} حرفًا باقية</small>
        </label>
        <label className="p-quote-consent">
          <input type="checkbox" name="consent" value="1" defaultChecked={saved?.consent ?? false} />
          <span>أسمح بنشر كلامي باسمي الأول فقط على موقع الحملة وفي إعلاناتها. أستطيع سحب الموافقة متى شئت.</span>
        </label>
        <button type="submit" className="btn wide" disabled={!rating || !text.trim()}>أرسل رأيك</button>
        {saved && <button type="button" className="back wide" onClick={() => setEditing(false)}>إلغاء</button>}
      </form>
    </section>
  )
}
