'use client'

import { useMemo, useRef, useState } from 'react'
import { SaveBar } from '@/components/form/FormClient'

/** Sample values for the live preview: what the pilgrim would read. */
const SAMPLE: Record<string, string> = {
  الاسم: 'أحمد', رقم_الحجز: 'SH-1218-014', الرحلة: 'عمرة إجازة نصف العام', تاريخ_السفر: 'الجمعة 18 ديسمبر',
  المبلغ: '2,050', المدفوع: '1,000', المتبقي: '1,050', مكان_التجمع: 'مقر الحملة، أبو هامور', رقم_المكتب: '+974 3010 2828',
  رقم_الحافلة: '2', المقاعد: '14، 15', موعد_التحرك: '9:00 مساءً', المشرف: 'أبو محمد', جوال_المشرف: '+974 5550 0000',
  رابط_التقييم: 'g.page/r/siraj', قناة_واتساب: 'whatsapp.com/channel/siraj',
}

const fill = (body: string) => body.replace(/\{([^{}]+)\}/g, (whole, name: string) => SAMPLE[name] ?? whole)

/**
 * One message: the text, the words that fill themselves (a tap puts one where the cursor is), and the message as
 * the pilgrim will see it in WhatsApp. Posts the same `key` and `body` as before.
 */
export function MessageEditor({ msgKey, name, body: initial, custom, placeholders, max }: {
  msgKey: string; name: string; body: string; custom: boolean; placeholders: readonly string[]; max: number
}) {
  const [body, setBody] = useState(initial)
  const area = useRef<HTMLTextAreaElement>(null)
  // Where the cursor last was in the text; until the text is touched, a word goes at the end.
  const caret = useRef<{ start: number; end: number } | null>(null)
  const remember = () => { const el = area.current; if (el) caret.current = { start: el.selectionStart, end: el.selectionEnd } }
  const unknown = useMemo(() => [...body.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]).filter((w) => !placeholders.includes(w)), [body, placeholders])

  const insert = (word: string) => {
    const el = area.current
    if (!el) return
    const token = `{${word}}`
    const { start, end } = caret.current ?? { start: body.length, end: body.length }
    const next = body.slice(0, start) + token + body.slice(end)
    setBody(next)
    // Let the form see the change, then put the cursor after the word.
    caret.current = { start: start + token.length, end: start + token.length }
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + token.length, start + token.length); el.dispatchEvent(new Event('input', { bubbles: true })) })
  }

  return (
    <form method="post" action="/admin/do/message-save" className="msg-edit" onReset={() => { setBody(initial); caret.current = null }}>
      <input type="hidden" name="key" value={msgKey} />
      <div className="msg-edit-main">
        <div className="msg-edit-head">
          <h2>{name}</h2>
          {custom ? <span className="fx-pill warn">معدّلة</span> : <span className="fx-pill off">النص الأصلي</span>}
        </div>
        <label className="fx-field">
          <span className="fx-label">نص الرسالة</span>
          <textarea ref={area} name="body" value={body} onChange={(e) => { setBody(e.target.value); remember() }} onSelect={remember} onKeyUp={remember} onClick={remember} rows={9} maxLength={max} required dir="rtl" />
          <small className="fx-hint msg-count">{[...body].length} / {max}</small>
        </label>
        {unknown.length > 0 && <p className="fx-err">لا تُعرف هذه الكلمات وستظهر كما هي: {unknown.map((w) => `{${w}}`).join('، ')}</p>}
        <div className="msg-tokens">
          <span className="fx-label">كلمات تتبدّل وحدها <small className="fx-hint">اضغط لإضافتها مكان المؤشر</small></span>
          <div>{placeholders.map((p) => <button key={p} type="button" onClick={() => insert(p)}>{p.replace(/_/g, ' ')}</button>)}</div>
        </div>
        {custom && <button className="fx-btn ghost msg-reset" type="submit" formAction="/admin/do/message-reset" formNoValidate>رجوع للنص الأصلي</button>}
      </div>
      <aside className="msg-preview-pane" aria-label="كما يراها المعتمر">
        <span className="fx-label">كما يراها المعتمر</span>
        <div className="msg-phone">
          <div className="msg-phone-bar"><span className="msg-avatar" aria-hidden="true">س</span><span><b>حملة سراج الحرمين</b><small>متصل الآن</small></span></div>
          <div className="msg-chat"><p className="msg-bubble">{fill(body)}<time>9:41</time></p></div>
        </div>
        <small className="fx-hint">الأسماء والأرقام هنا للتجربة، وتُستبدل ببيانات كل حجز.</small>
      </aside>
      <div className="msg-save"><SaveBar label="حفظ الرسالة" /></div>
    </form>
  )
}
