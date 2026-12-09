import { AdmIcon } from '@/components/AdmIcon'
import { Notice, PageHead } from '@/components/form/Form'
import { ago, arCount, waPhone } from '@/components/inbox/words'
import { getDb } from '@/lib/env'
import { openAlerts, recentResolved, type LostAlert } from '@/lib/lost'
import { requireStaff } from '@/lib/session'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'بلاغات التائهين' }

const DONE: Record<string, string> = { resolved: 'الحمد لله، أُغلق البلاغ.' }
const ERRORS: Record<string, string> = { not_found: 'هذا البلاغ أُغلق من قبل، ربما أغلقه المعتمر أو أحد الزملاء.' }

const telOf = (n?: string | null) => (n ? n.replace(/[^\d+]/g, '') : '')
const mapOf = (a: LostAlert) => (a.lat != null && a.lng != null ? `https://maps.google.com/?q=${a.lat},${a.lng}` : null)

function Open({ a, now }: { a: LostAlert; now: number }) {
  const tel = telOf(a.phone)
  const wa = a.phone ? waPhone(a.phone) : null
  const map = mapOf(a)
  const supTel = telOf(a.supervisor_phone)
  return (
    <li className="lost-alert">
      <div className="lost-alert-top">
        <span className="ibx-ico t-red" aria-hidden="true"><AdmIcon name="pin" size={20} /></span>
        <div>
          <b>{a.name}</b>
          <small>{[a.number && `حجز ${a.number}`, a.bus_no ? `حافلة ${a.bus_no}` : 'لم تُحدَّد الحافلة', ago(a.updated_at ?? a.created_at, now)].filter(Boolean).join(' · ')}</small>
        </div>
      </div>
      <dl className="lost-facts">
        <div><dt>المكان</dt><dd>{a.gate ?? 'لم يختر بابًا بعد'}</dd></div>
        <div><dt>الموقع</dt><dd>{map ? (a.accuracy != null ? <span className="lost-acc">الدقة ±{Math.round(a.accuracy)} م</span> : 'أُرسل موقعه') : 'لم يُرسَل موقع'}</dd></div>
        <div><dt>المشرف</dt><dd>{a.supervisor_name ?? '—'}{supTel && <> · <a href={`tel:${supTel}`} dir="ltr">{a.supervisor_phone}</a></>}</dd></div>
        <div><dt>بدأ البلاغ</dt><dd>{ago(a.created_at, now)}</dd></div>
      </dl>
      <div className="ibx-actions">
        {map && <a className="ibx-btn primary" href={map} target="_blank" rel="noopener noreferrer"><AdmIcon name="pin" size={16} />افتح الخريطة</a>}
        {tel && <a className="ibx-btn" href={`tel:${tel}`}><AdmIcon name="phone" size={16} />اتصل</a>}
        {wa && <a className="ibx-btn" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer"><AdmIcon name="chat" size={16} />واتساب</a>}
        {!tel && <span className="ibx-muted">لا جوال مسجَّل</span>}
      </div>
      <form method="post" action="/admin/do/lost-resolve" className="lost-resolve">
        <input type="hidden" name="id" value={a.id} />
        <label><span>ملاحظة <small>(اختيارية)</small></span>
          <input type="text" name="note" maxLength={200} placeholder="مثلًا: وجدناه عند باب الفتح" />
        </label>
        <button type="submit" className="fx-btn"><AdmIcon name="check" size={16} />وُجد ✓</button>
      </form>
    </li>
  )
}

/** Every open «تُهت؟» report, newest first, then the last ones closed. Open to every staff role. */
export default async function LostAlertsPage({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  const db = await getDb()
  await requireStaff(db)
  const q = await searchParams
  const now = Date.now()
  const [open, resolved] = await Promise.all([openAlerts(db), recentResolved(db, 20)])

  return (
    <main className="adm-main lost-admin">
      <PageHead title="بلاغات التائهين"
        sub={open.length ? `${arCount(open.length, { one: 'بلاغ مفتوح', two: 'بلاغان مفتوحان', few: 'بلاغات مفتوحة', many: 'بلاغًا مفتوحًا' })} · تواصل مع المعتمر ثم اضغط «وُجد» حين يصل` : 'لا بلاغات مفتوحة الآن.'} />

      {q.done && DONE[q.done] && <Notice tone="ok">{DONE[q.done]}</Notice>}
      {q.error && <Notice tone="bad">{ERRORS[q.error] ?? 'تعذّر تنفيذ الطلب. حاول مرة أخرى.'}</Notice>}

      {open.length === 0 ? (
        <div className="ibx-empty">
          <span aria-hidden="true"><AdmIcon name="check" size={26} /></span>
          <b>الجميع بخير، والحمد لله</b>
          <p>حين يضغط معتمر «تُهت؟» من صفحة حجزه يظهر بلاغه هنا فورًا، ويصل تنبيه إلى جوالات الفريق كلها.</p>
        </div>
      ) : (
        <ul className="lost-alerts">{open.map((a) => <Open key={a.id} a={a} now={now} />)}</ul>
      )}

      {resolved.length > 0 && (
        <section className="lost-done" aria-labelledby="lost-done-h">
          <h2 id="lost-done-h">أُغلقت مؤخرًا</h2>
          <ul>
            {resolved.map((a) => (
              <li key={a.id}>
                <b>{a.name}</b>
                <small>{[a.bus_no ? `حافلة ${a.bus_no}` : null, a.gate,
                  a.resolved_at && `أُغلق ${ago(a.resolved_at, now)}`, a.resolved_by_name ? `بواسطة ${a.resolved_by_name}` : 'أغلقه المعتمر'].filter(Boolean).join(' · ')}</small>
                {a.note && <q>{a.note}</q>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}
