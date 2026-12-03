import Link from 'next/link'
import { SealUpload } from '@/components/SealUpload'
import { getDb } from '@/lib/env'
import { SEAL_NAMES, type SealKind } from '@/lib/seal'
import { requireStaff } from '@/lib/session'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'التوقيع والختم' }

const HINT: Record<SealKind, string> = {
  signature: 'وقّع بقلم أزرق أو أسود على ورقة بيضاء، وصوّرها من قريب في إضاءة جيدة.',
  stamp: 'اختم على ورقة بيضاء، وصوّر الختم من فوق مباشرة بلا ظل.',
}

/** The owner's page for the signature and stamp printed on receipts and papers. */
export default async function OfficePage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const settings = await getSettings(db)
  const done = (await searchParams).done
  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href="/admin/more">→ المزيد</Link>
      <header className="adm-top"><div><h1 className="h">التوقيع والختم</h1><p>يُطبعان على سند القبض وإيصالات الاسترداد والمستندات وتأكيد الحجز.</p></div></header>
      {done === 'removed' && <p className="adm-ok" role="status">تم الحذف.</p>}
      <div className="seal-grid">
        {(Object.keys(SEAL_NAMES) as SealKind[]).map((kind) => {
          const key = settings[`seal_${kind}`]
          return (
            <section key={kind} className="adm-form seal-card">
              <h2>{SEAL_NAMES[kind]}</h2>
              <div className={`seal-current${key ? '' : ' empty'}`}>
                {key ? <img src={`/seal/${kind}?v=${encodeURIComponent(key.slice(-12))}`} alt={SEAL_NAMES[kind]} /> : <span>لم يُرفع بعد</span>}
              </div>
              <p className="reg-hint">{HINT[kind]}</p>
              <SealUpload kind={kind} label={SEAL_NAMES[kind]} />
              {key && (
                <form method="post" action="/admin/seal" className="seal-remove">
                  <input type="hidden" name="kind" value={kind} /><input type="hidden" name="remove" value="1" />
                  <button type="submit" className="back danger sm">حذف {SEAL_NAMES[kind]}</button>
                </form>
              )}
            </section>
          )
        })}
      </div>
      <p className="reg-hint">لا يظهر التوقيع ولا الختم في صفحة التحقق العامة، بل على الأوراق فقط لمن يفتحها من حسابه.</p>
    </main>
  )
}
