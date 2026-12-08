'use client'

import Link from 'next/link'

/** A page failed while loading. The visitor can try again; nothing they entered is lost by retrying. */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="home acc">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>حملة سراج الحرمين</span></Link>
      </header>
      <div className="acc-head">
        <h1>تعذّر فتح الصفحة</h1>
        <p>حدث خطأ أثناء تحميلها. أعد المحاولة بعد لحظة، وإن تكرر فتواصل مع مكتب الحملة.</p>
      </div>
      <main className="acc-body">
        <div className="acc-card acc-links">
          <button type="button" className="acc-go" onClick={() => reset()}>أعد المحاولة</button>
          <Link href="/">الصفحة الرئيسية</Link>
        </div>
      </main>
    </div>
  )
}
