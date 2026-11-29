import Link from 'next/link'

const digits = (phone: string) => phone.replace(/\D/g, '')

export function SiteFooter({ settings }: { settings: Record<string, string> }) {
  const phone = settings.phone ?? ''
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div>
          <div className="h">حملة سراج الحرمين للعمرة</div>
          <div>مرخّصة من وزارة الأوقاف والشؤون الإسلامية · ترخيص رقم {settings.license_no}</div>
          <div>{settings.office_address} · <Link href="/terms">الشروط وسياسة الإلغاء</Link> · <Link href="/pay">طريقة الدفع</Link></div>
        </div>
        <div>
          <div>للحجز والاستفسار</div>
          <a className="phone" href={`tel:+${digits(phone)}`} dir="ltr">{phone}</a>
          <div><a href={`https://wa.me/${digits(phone)}`}>راسلنا على واتساب</a></div>
          {[settings.phone_2, settings.phone_3].filter(Boolean).map((p) => (
            <div key={p}><a href={`tel:+${digits(p)}`} dir="ltr">{p}</a></div>
          ))}
          {settings.email && <div><a href={`mailto:${settings.email}`} dir="ltr">{settings.email}</a></div>}
        </div>
      </div>
    </footer>
  )
}
