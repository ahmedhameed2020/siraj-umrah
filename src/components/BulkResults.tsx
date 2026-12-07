'use client'
import { useMemo, useState } from 'react'
import { parseBulkResults, type BulkApp } from '@/lib/visaBulk'

const REJECT: [string, string][] = [['documents', 'المستندات'], ['data', 'البيانات'], ['eligibility', 'الأهلية'], ['quota', 'اكتمال الحصة'], ['other', 'سبب آخر']]
const NOTE: Record<string, string> = { unmatched: 'لا يطابق أي طلب مقدَّم', unreadable: 'لا رقم تأشيرة ولا كلمة «مرفوض»', duplicate: 'مكرر في القائمة' }

/** Paste the portal's results, see every line as read, and send only the lines that matched. */
export function BulkResults({ apps, back }: { apps: BulkApp[]; back: string }) {
  const [text, setText] = useState('')
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const lines = useMemo(() => parseBulkResults(text, apps), [text, apps])
  const good = lines.filter((l) => l.result === 'issued' || l.result === 'rejected')
  return (
    <form method="post" action="/admin/visa/do" className="bulk-form">
      <input type="hidden" name="op" value="bulk" /><input type="hidden" name="back" value={back} />
      <label className="f">القائمة <small>من البوابة: رقم الطلب ثم رقم التأشيرة، أو كلمة «مرفوض»، سطر لكل معتمر</small>
        <textarea rows={7} dir="ltr" value={text} onChange={(e) => setText(e.target.value)} placeholder={'APP-20481  6011229047\nAPP-20483  مرفوض'} />
      </label>
      {lines.length > 0 && (
        <ul className="bulk-lines" aria-live="polite">
          {lines.map((l) => (
            <li key={l.line} className={l.result}>
              <i aria-hidden="true">{l.result === 'issued' ? '✓' : l.result === 'rejected' ? '!' : '?'}</i>
              <b>{l.name ?? 'غير موجود'}</b>
              <span dir="ltr">{l.ref}</span>
              {l.result === 'issued' && <em>صدرت <span dir="ltr">{l.visaNo}</span><input type="hidden" name="line" value={`${l.appId}|issued|${l.visaNo}`} /></em>}
              {l.result === 'rejected' && (
                <em>مرفوض،
                  <select aria-label={`سبب رفض ${l.name}`} value={reasons[l.appId] ?? 'documents'} onChange={(e) => setReasons({ ...reasons, [l.appId]: e.target.value })}>
                    {REJECT.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <input type="hidden" name="line" value={`${l.appId}|rejected|${reasons[l.appId] ?? 'documents'}`} />
                </em>
              )}
              {NOTE[l.result] && <em>{NOTE[l.result]}</em>}
            </li>
          ))}
        </ul>
      )}
      {lines.length > good.length && <p className="reg-hint">السطر غير المطابق لا يُسجَّل. صحّحه في القائمة ليظهر بعلامة ✓.</p>}
      <button className="btn" type="submit" disabled={!good.length}>{good.length ? `سجّل ${good.length} ${good.length === 1 ? 'رد' : good.length === 2 ? 'ردّين' : 'ردود'}` : 'الصق القائمة أولًا'}</button>
    </form>
  )
}
