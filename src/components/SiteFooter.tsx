import Link from 'next/link'

const digits = (phone: string) => phone.replace(/\D/g, '')
const until = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('ar-QA-u-nu-latn', { month: 'long', year: 'numeric', timeZone: 'Asia/Qatar' })
/** A placeholder left from setup is never shown to visitors. */
const real = (value?: string) => (value && !value.includes('[') ? value : '')

function Icon({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
}
const ICONS = {
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z',
  chat: 'M4 5.5h16v11H10l-4.5 3.5v-3.5H4zM8 9.5h8M8 12.5h5',
  mail: 'M3.5 6h17v12h-17zM4 6.5l8 6.5 8-6.5',
  pin: 'M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  shield: 'M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6zM8.8 12l2.3 2.3 4.2-4.6',
  out: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0',
}

export function SiteFooter({ settings }: { settings: Record<string, string> }) {
  const phone = settings.phone ?? ''
  const license = real(settings.license_no)
  const others = [
    { label: 'هاتف المكتب', value: settings.phone_3 },
    { label: 'جوال', value: settings.phone_2 },
  ].filter((p) => p.value)
  const year = new Date().getFullYear()
  return (
    <footer className="site-footer">
      <div className="wrap foot-grid">
        <section className="foot-brand">
          <Link href="/" className="foot-logo">
            <img src="/media/emblem.jpg" alt="" width={48} height={50} />
            <span>حملة سراج الحرمين للعمرة</span>
          </Link>
          <p>رحلات عمرة بالحافلة من الدوحة إلى مكة المكرمة والمدينة المنورة، بإشراف الحملة من الانطلاق إلى العودة.</p>
          {license && (
            <div className="foot-license">
              <Icon d={ICONS.shield} />
              <div>
                <b>مرخّصة من وزارة الأوقاف والشؤون الإسلامية</b>
                <span>رقم القيد {license}{real(settings.license_until) ? ` · سارية حتى ${until(settings.license_until)}` : ''}</span>
                {real(settings.verify_url) && <a href={settings.verify_url} target="_blank" rel="noopener noreferrer">تحقّق في قائمة الوزارة <Icon d={ICONS.out} /></a>}
              </div>
            </div>
          )}
        </section>

        <section>
          <h2>للحجز والاستفسار</h2>
          <a className="foot-phone" href={`tel:+${digits(phone)}`} dir="ltr">{phone}</a>
          <div className="foot-actions">
            <a className="foot-btn wa" href={`https://wa.me/${digits(phone)}`} target="_blank" rel="noopener noreferrer"><Icon d={ICONS.chat} />واتساب</a>
            <a className="foot-btn" href={`tel:+${digits(phone)}`}><Icon d={ICONS.phone} />اتصال</a>
          </div>
          {real(settings.whatsapp_channel) && (
            <a className="foot-btn channel" href={settings.whatsapp_channel} target="_blank" rel="noopener noreferrer"><Icon d={ICONS.bell} />تابع قناتنا على واتساب<small>مواعيد الرحلات الجديدة أولًا بأول</small></a>
          )}
          <ul className="foot-list">
            {others.map((p) => <li key={p.value}><span>{p.label}</span><a href={`tel:+${digits(p.value)}`} dir="ltr">{p.value}</a></li>)}
            {real(settings.email) && <li><span>البريد</span><a href={`mailto:${settings.email}`} dir="ltr">{settings.email}</a></li>}
          </ul>
        </section>

        <section>
          <h2>مكتب الحملة</h2>
          <p className="foot-addr"><Icon d={ICONS.pin} /><span>{real(settings.office_address)}{real(settings.address_national) && <small>العنوان الوطني: {settings.address_national}</small>}</span></p>
          {real(settings.map_url) && <a className="foot-btn" href={settings.map_url} target="_blank" rel="noopener noreferrer"><Icon d={ICONS.pin} />افتح الموقع في الخرائط</a>}
        </section>

        <nav aria-label="روابط">
          <h2>روابط</h2>
          <ul className="foot-links">
            <li><Link href="/#trips">الرحلات القادمة</Link></li>
            <li><Link href="/register">سجّل الآن</Link></li>
            <li><Link href="/login">متابعة حجزي</Link></li>
            <li><Link href="/pay">طريقة الدفع</Link></li>
            <li><Link href="/terms">الشروط وسياسة الإلغاء</Link></li>
          </ul>
        </nav>
      </div>
      <div className="foot-bar">
        <div className="wrap">
          <span>© {year} حملة سراج الحرمين للعمرة. جميع الحقوق محفوظة.</span>
          {license && <span>رقم القيد لدى وزارة الأوقاف: {license}</span>}
        </div>
      </div>
    </footer>
  )
}
