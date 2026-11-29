import Link from 'next/link'

export function SiteHeader({ nav = false, mini = false, phone }: { nav?: boolean; mini?: boolean; phone?: string }) {
  return (
    <header className="site-header">
      <div className="wrap">
        <Link href="/" className="brand">
          <img src="/media/emblem.jpg" alt="" width={54} height={56} />
          <span>حملة سراج الحرمين للعمرة</span>
        </Link>
        {nav && (
          <nav className="nav">
            <a href="#trips">الرحلات</a>
            <a href="#program">برنامج الرحلة</a>
            <a href="#hotel">السكن</a>
            <a href="#prices">الخدمات</a>
          </nav>
        )}
        {mini ? (
          phone ? <a className="header-call" href={`tel:+${phone.replace(/\D/g, '')}`}>اتصل بنا</a> : null
        ) : (
          <div className="header-actions">
            <Link className="ghost" href="/login">متابعة حجزي</Link>
            <Link className="btn" href="/register">سجّل الآن</Link>
          </div>
        )}
      </div>
    </header>
  )
}
