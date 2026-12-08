import Link from 'next/link'

export const metadata = { title: 'الصفحة غير موجودة', robots: { index: false, follow: false } }

/** Any address the site does not know: say so plainly and offer the places people usually look for. */
export default function NotFound() {
  return (
    <div className="home acc">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>حملة سراج الحرمين</span></Link>
      </header>
      <div className="acc-head">
        <h1>الصفحة غير موجودة</h1>
        <p>ربما تغيّر الرابط أو كُتب خطأً. اختر وجهتك من هنا.</p>
      </div>
      <main className="acc-body">
        <nav className="acc-card acc-links" aria-label="روابط مفيدة">
          <Link className="acc-go" href="/">الصفحة الرئيسية</Link>
          <Link href="/login">متابعة حجزي</Link>
          <Link href="/guide">دليل المعتمر</Link>
        </nav>
      </main>
    </div>
  )
}
