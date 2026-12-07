import Link from 'next/link'
import { HeroVideo, StickyBook, WhatsApp } from '@/components/HomeClient'
import { SiteFooter } from '@/components/SiteFooter'
import type { Db } from '@/lib/db'
import { getDb } from '@/lib/env'
import { dateRange, daysWord, money, tripDays } from '@/lib/format'
import { capacity } from '@/lib/rules'
import { getPriceTable, getSettings, listOpenTrips, qatarDate, seatsTaken, type TripRow } from '@/lib/trips'

export const dynamic = 'force-dynamic'

const real = (v?: string) => !!v && !v.includes('[')

/** What a trip card needs: its lowest prices and the seats still free. Everything comes from the database. */
async function tripInfo(db: Db, trip: TripRow) {
  const [prices, taken] = await Promise.all([getPriceTable(db, trip.id), seatsTaken(db, trip.id)])
  const base = prices.rooms[0] ?? trip
  return { trip, noVisa: base.price_no_visa, withVisa: base.price_with_visa, left: capacity(trip) - taken, seats: capacity(trip) }
}
type Info = Awaited<ReturnType<typeof tripInfo>>

const ICON = {
  bus: 'M6 3h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM4 11h16M8 18v2M16 18v2',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19c.6-3 2.8-5 5.5-5s4.9 2 5.5 5M17 11.3a2.3 2.3 0 1 0 0-4.6M15.5 14.3c2.6-.3 4.5 1.5 5 4.7',
  hotel: 'M3 20V7l9-4 9 4v13M9 20v-5h6v5M8 10h1M15 10h1',
  visa: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM9 17h6',
  shield: 'M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6zM9 12l2 2 4-4',
}
const Icon = ({ d, size = 22 }: { d: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)

function TripCard({ info, wa, tel }: { info: Info; wa: string; tel: string }) {
  const { trip, noVisa, withVisa, left, seats } = info
  const full = left <= 0
  const taken = seats > 0 ? Math.min(100, Math.round(((seats - Math.max(left, 0)) / seats) * 100)) : 0
  return (
    <div className="h-card" id="book">
      <div className="h-card-top">
        <h2>{trip.name}</h2>
        {!full && left <= 15 && <span className="h-left">بقي {left} {left > 10 ? 'مقعدًا' : 'مقاعد'}</span>}
        {full && <span className="h-left">اكتملت المقاعد</span>}
      </div>
      <p className="h-date">{dateRange(trip.depart_date, trip.return_date)}</p>
      <p className="h-sub">{daysWord(tripDays(trip.depart_date, trip.return_date) + 1)} · {trip.visits_madinah ? 'مكة المكرمة والمدينة المنورة' : 'مكة المكرمة'}</p>
      <p className="h-from"><small>يبدأ من</small><b>{money(Math.min(noVisa, withVisa))}</b><span>ريال للفرد</span></p>
      {!full && seats > 0 && taken >= 10 && (
        <div className="h-meter" role="img" aria-label={`حُجز ${taken}٪ من المقاعد`}><i style={{ width: `${taken}%` }} /><small>حُجز {taken}٪ من المقاعد</small></div>
      )}
      <div className="h-actions">
        {full ? <a className="h-btn" href={tel}>اتصل بنا</a> : <Link className="h-btn" href={`/register?trip=${trip.id}`}>احجز مقعدك</Link>}
        <WhatsApp href={wa} />
      </div>
    </div>
  )
}

export default async function HomePage() {
  const db = await getDb()
  const [trips, settings] = await Promise.all([listOpenTrips(db, qatarDate(new Date())), getSettings(db)])
  const infos = await Promise.all(trips.map((t) => tripInfo(db, t)))
  // The trip shown first is the earliest one that still has seats; the others follow in date order.
  const next = infos.find((i) => i.left > 0) ?? infos[0]
  const more = infos.filter((i) => i !== next)
  const phone = settings.phone ?? ''
  const digits = phone.replace(/\D/g, '')
  const tel = `tel:+${digits}`
  const wa = `https://wa.me/${digits}?text=${encodeURIComponent('السلام عليكم، أستفسر عن رحلة العمرة')}`
  const nextFull = !!next && next.left <= 0
  const book = next && !nextFull ? `/register?trip=${next.trip.id}` : next ? tel : '/register'

  return (
    <div className="home">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>حملة سراج الحرمين</span></Link>
        <Link className="h-pill" href="/login">حجزي</Link>
      </header>

      <section className="h-hero" aria-label="حملة سراج الحرمين للعمرة">
        <picture>
          <source media="(min-width: 900px)" srcSet="/media/home/hero-wide.webp" type="image/webp" />
          <source srcSet="/media/home/hero-portrait.webp" type="image/webp" />
          <img className="h-photo" src="/media/home/hero-portrait.jpg" alt="الكعبة المشرفة والمعتمرون يطوفون عند الفجر" fetchPriority="high" />
        </picture>
        <HeroVideo />
        <div className="h-hero-text">
          <h1>إلى بيت الله… نمضي معًا</h1>
          <p>من الدوحة إلى رحاب الحرمين، نرافقك في رحلة اشتاق إليها قلبك، ونعتني بتفاصيلها لتتفرّغ لعبادتك.</p>
          <p className="h-tags"><span>رفقة طيبة</span><span>رعاية واهتمام</span><span>راحة وطمأنينة</span></p>
        </div>
      </section>

      <main className="h-main">
        <div className="h-lead">
          {next ? <TripCard info={next} wa={wa} tel={tel} /> : (
            <div className="h-card" id="book">
              <h2>الرحلة القادمة تُعلن قريبًا</h2>
              <p className="h-sub">راسلنا لنبلّغك أول ما يُفتح التسجيل.</p>
              <div className="h-actions"><a className="h-btn" href={wa}>راسلنا على واتساب</a><a className="h-ghost" href={tel} dir="ltr">{phone}</a></div>
            </div>
          )}

          <ul className="h-feat">
            <li><Icon d={ICON.bus} />حافلة مكيّفة</li>
            <li><Icon d={ICON.people} />مشرف معك</li>
            <li><Icon d={ICON.hotel} />فندق قريب من الحرم</li>
            <li><Icon d={ICON.visa} />نستخرج لك التأشيرة</li>
          </ul>

          <div className="h-trust">
            <span className="h-trust-icon"><Icon d={ICON.shield} size={26} /></span>
            <div><b>حملة مرخّصة من وزارة الأوقاف</b>{real(settings.license_no) && <small>رقم القيد {settings.license_no}</small>}</div>
            {real(settings.verify_url) && <a href={settings.verify_url} target="_blank" rel="noopener noreferrer">تحقّق</a>}
          </div>

          {more.length > 0 && (
            <section className="h-sec" aria-labelledby="more-h">
              <h2 id="more-h">رحلات أخرى</h2>
              <ul className="h-more">
                {more.map(({ trip, noVisa, withVisa, left }) => (
                  <li key={trip.id}>
                    <Link href={left > 0 ? `/register?trip=${trip.id}` : tel}>
                      <span><b>{trip.name}</b><small>{dateRange(trip.depart_date, trip.return_date)}</small></span>
                      <em>{left > 0 ? `من ${money(Math.min(noVisa, withVisa))} ريال` : 'اكتملت'}</em>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="h-rest">
          <section className="h-sec" aria-labelledby="hotel-h">
            <h2 id="hotel-h">الفندق</h2>
            <div className="h-strip" tabIndex={0} aria-label="صور الفندق، اسحب لترى المزيد">
              <img src="/media/home/hotel_room1.webp" alt="غرفة في الفندق" loading="lazy" width={640} height={360} />
              <img src="/media/home/hotel_lobby.webp" alt="بهو الفندق" loading="lazy" width={640} height={360} />
              <img src="/media/home/hotel_room2.webp" alt="غرفة أخرى في الفندق" loading="lazy" width={640} height={360} />
              <img className="tall" src="/media/home/hotel_ext.webp" alt="واجهة الفندق" loading="lazy" width={360} height={640} />
            </div>
            <p className="h-note">نسكن في فنادق مثل الأرض المتميزة والرابح، في غرف رباعية أو خماسية. نبلّغك بالفندق قبل السفر، ونسكّن العائلة معًا قدر الإمكان.</p>
          </section>

          <section className="h-sec" aria-labelledby="sup-h">
            <h2 id="sup-h">معك من الدوحة حتى العودة</h2>
            <div className="h-sup">
              <img src="/media/home/supervisor.webp" alt="مشرف الحملة يرشد المعتمرين إلى الفندق في مكة" loading="lazy" width={800} height={1000} />
              <div><b>مشرف من الحملة في كل حافلة</b><p>يرتّب السكن والتنقل في مكة والمدينة، ويتابع معك تفاصيل الرحلة من الدوحة حتى العودة.</p></div>
            </div>
          </section>

          <section className="h-sec" aria-labelledby="steps-h">
            <h2 id="steps-h">رحلتك خطوة بخطوة</h2>
            <ol className="h-steps">
              <li><i>١</i><b>الدوحة</b><small>التجمع في مقر الحملة</small></li>
              <li><i>٢</i><b>مكة</b><small>العمرة والسكن قرب الحرم</small></li>
              {(!next || next.trip.visits_madinah) ? <li><i>٣</i><b>المدينة</b><small>المسجد النبوي وقباء</small></li> : null}
              <li><i>{(!next || next.trip.visits_madinah) ? '٤' : '٣'}</i><b>العودة</b><small>بالحافلة نفسها إلى الدوحة</small></li>
            </ol>
          </section>

          <section className="h-sec" aria-labelledby="svc-h">
            <h2 id="svc-h">اختر ما يناسبك</h2>
            <div className="h-svc">
              <Link href={next ? `/register?trip=${next.trip.id}&service=trip` : '/register?service=trip'}>
                <span><b>رحلة بدون تأشيرة</b><small>لمن لديه تأشيرة سارية</small></span>{next && <em>{money(next.noVisa)} ريال</em>}
              </Link>
              <Link className="main" href={next ? `/register?trip=${next.trip.id}&service=trip_visa` : '/register?service=trip_visa'}>
                <span><b>رحلة شاملة التأشيرة</b><small>نستخرج لك تأشيرة العمرة</small></span>{next && <em>{money(next.withVisa)} ريال</em>}
              </Link>
              <Link href="/register?service=visa_only">
                <span><b>تأشيرة فقط</b><small>عمرة أو سياحة أو زيارة للسعودية</small></span><em>اسألنا</em>
              </Link>
            </div>
            <p className="h-note">السعر للفرد، وشامل الحافلة والسكن والإشراف. ادفع بتحويل «فورًا» أو نقدًا في المكتب. <Link className="tap-link" href="/pay">طرق الدفع ←</Link></p>
          </section>
        </div>
      </main>

      <StickyBook href={book} whatsapp={wa} label={!next ? 'سجّل اهتمامك' : nextFull ? 'اتصل بنا' : 'احجز مقعدك'} />
      <SiteFooter settings={settings} />
    </div>
  )
}
