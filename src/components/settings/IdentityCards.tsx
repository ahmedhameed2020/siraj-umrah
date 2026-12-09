import { SealUpload } from '@/components/SealUpload'
import { SEAL_NAMES, type SealKind } from '@/lib/seal'

const SEAL_HINT: Record<SealKind, string> = {
  signature: 'وقّع بقلم أزرق أو أسود على ورقة بيضاء، وصوّرها من قريب في إضاءة جيدة.',
  stamp: 'اختم على ورقة بيضاء، وصوّر الختم من فوق مباشرة بلا ظل.',
}
const LOGO_ERRORS: Record<string, string> = {
  bad_file: 'الملف ليس صورة PNG صالحة.',
  too_large: 'الملف أكبر من 2 ميغابايت.',
  not_square: 'الشعار يجب أن يكون مربعًا (العرض = الارتفاع).',
  too_small: 'الشعار أصغر من 512×512 بكسل.',
}

/** The campaign logo: what is in use now, a plain upload form (works without script), and a way back to the default. */
export function LogoCard({ url, error }: { url: string | null; error?: string }) {
  const message = error ? LOGO_ERRORS[error] ?? 'تعذّر رفع الشعار، حاول مرة أخرى.' : undefined
  return (
    <section className="seal-card fx-card set-logo" aria-labelledby="set-logo-h">
      <header className="seal-card-head"><h2 id="set-logo-h">شعار الحملة</h2>{url ? <span className="fx-pill">مرفوع</span> : <span className="fx-pill off">الشعار الافتراضي</span>}</header>
      <div className="set-logo-row">
        <div className="seal-current set-logo-current"><img src={url ?? '/icons/icon-512.png'} alt="الشعار الحالي" width={112} height={112} /></div>
        <p className="fx-hint">يظهر في القائمة الجانبية وعلى بطاقات المعتمرين، ويصبح أيقونة التطبيق على الجوال بعد إعادة تثبيته.</p>
      </div>
      <form method="post" action="/admin/do/logo-upload" encType="multipart/form-data" className={`set-upload fx-field${message ? ' bad' : ''}`}>
        <span className="fx-label">رفع شعار جديد</span>
        <input type="file" name="file" accept="image/png" required aria-invalid={message ? true : undefined} />
        {message ? <small className="fx-err" role="alert">{message}</small> : <small className="fx-hint">PNG مربع لا يقل عن 512×512 · حتى 2 ميغابايت</small>}
        <button type="submit" className="fx-btn primary">رفع الشعار</button>
      </form>
      {url && (
        <form method="post" action="/admin/do/logo-remove" className="seal-remove">
          <button type="submit" className="fx-btn danger">العودة إلى الشعار الافتراضي</button>
        </form>
      )}
    </section>
  )
}

/** The office signature and stamp printed on receipts and papers (moved here from the old office page). */
export function SealCards({ settings }: { settings: Record<string, string> }) {
  return (
    <>
      {(Object.keys(SEAL_NAMES) as SealKind[]).map((kind) => {
        const key = settings[`seal_${kind}`]
        return (
          <section key={kind} className="seal-card fx-card">
            <header className="seal-card-head"><h2>{SEAL_NAMES[kind]}</h2>{key ? <span className="fx-pill">مرفوع</span> : <span className="fx-pill off">لم يُرفع</span>}</header>
            <div className={`seal-current${key ? '' : ' empty'}`}>
              {key ? <img src={`/seal/${kind}?v=${encodeURIComponent(key.slice(-12))}`} alt={SEAL_NAMES[kind]} /> : <span>لم يُرفع بعد</span>}
            </div>
            <p className="fx-hint">{SEAL_HINT[kind]}</p>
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
    </>
  )
}
