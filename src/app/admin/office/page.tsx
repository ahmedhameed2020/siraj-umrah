import { Notice, PageHead } from '@/components/form/Form'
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
      <PageHead title="التوقيع والختم" sub="يُطبعان على سند القبض وإيصالات الاسترداد والمستندات وتأكيد الحجز." />
      {done === 'removed' && <Notice tone="ok">تم الحذف.</Notice>}
      <div className="seal-grid">
        {(Object.keys(SEAL_NAMES) as SealKind[]).map((kind) => {
          const key = settings[`seal_${kind}`]
          return (
            <section key={kind} className="seal-card fx-card">
              <header className="seal-card-head"><h2>{SEAL_NAMES[kind]}</h2>{key ? <span className="fx-pill">مرفوع</span> : <span className="fx-pill off">لم يُرفع</span>}</header>
              <div className={`seal-current${key ? '' : ' empty'}`}>
                {key ? <img src={`/seal/${kind}?v=${encodeURIComponent(key.slice(-12))}`} alt={SEAL_NAMES[kind]} /> : <span>لم يُرفع بعد</span>}
              </div>
              <p className="fx-hint">{HINT[kind]}</p>
              <SealUpload kind={kind} label={SEAL_NAMES[kind]} />
              {key && (
                <form method="post" action="/admin/seal" className="seal-remove">
                  <input type="hidden" name="kind" value={kind} /><input type="hidden" name="remove" value="1" />
                  <button type="submit" className="fx-btn danger">حذف {SEAL_NAMES[kind]}</button>
                </form>
              )}
            </section>
          )
        })}
      </div>
      <p className="fx-note" style={{ maxWidth: 980, marginTop: 14 }}>لا يظهر التوقيع ولا الختم في صفحة التحقق العامة، بل على الأوراق فقط لمن يفتحها من حسابه.</p>
    </main>
  )
}
