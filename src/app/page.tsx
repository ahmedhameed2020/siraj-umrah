import Link from 'next/link'
import { Motion } from '@/components/Motion'
import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import { getDb } from '@/lib/env'
import { dateRange, dayLabel, dayMonth, daysWord, money, roomsLabel, tripDays } from '@/lib/format'
import { capacity } from '@/lib/rules'
import { getOpenTrip, getPriceTable, getSettings, seatsTaken } from '@/lib/trips'

export const dynamic = 'force-dynamic'

function Clip({ name, label }: { name: string; label?: string }) {
  return (
    <video
      data-clip src={`/media/${name}.mp4`} poster={`/media/${name}.jpg`} preload="none" muted loop playsInline
      aria-label={label} aria-hidden={label ? undefined : true}
    />
  )
}

export default async function HomePage() {
  const db = await getDb()
  const [trip, settings] = await Promise.all([getOpenTrip(db), getSettings(db)])
  const phone = settings.phone ?? ''
  const tel = `tel:+${phone.replace(/\D/g, '')}`

  if (!trip) {
    return (
      <>
        <SiteHeader />
        <main className="notice wrap">
          <h1 className="h" style={{ fontSize: 34 }}>لا توجد رحلة مفتوحة للحجز الآن</h1>
          <p className="soft">نعلن عن الرحلة القادمة قريبًا. للاستفسار اتصل بنا.</p>
          <div className="cta-row"><a className="btn" href={tel} dir="ltr">{phone}</a></div>
        </main>
        <SiteFooter settings={settings} />
      </>
    )
  }

  const [prices, taken] = await Promise.all([getPriceTable(db, trip.id), seatsTaken(db, trip.id)])
  const cheapest = prices.rooms[0] ?? trip
  const roomsDiffer = new Set(prices.rooms.map((r) => `${r.price_no_visa}/${r.price_with_visa}`)).size > 1
  const from = roomsDiffer ? 'يبدأ من ' : ''
  const varies = roomsDiffer || prices.childBands.length > 0
  const full = taken >= capacity(trip)
  const days = tripDays(trip.depart_date, trip.return_date)
  const Register = ({ className, children, service }: { className: string; children: string; service?: string }) =>
    full
      ? <a className={className} href={tel}>اكتملت المقاعد · اتصل بنا</a>
      : <Link className={className} href={service ? `/register?service=${service}` : '/register'}>{children}</Link>

  return (
    <>
      <SiteHeader nav />

      <div className="hero" id="top">
        <video className="hero-bg" data-clip src="/media/tawaf.mp4" poster="/media/tawaf.jpg" preload="none" muted loop playsInline aria-hidden />
        <section className="wrap hero-in">
          <div className="hero-text rise">
            <p className="kicker">{trip.name} · {dateRange(trip.depart_date, trip.return_date)}</p>
            <h1 className="h">{daysWord(days)} عمرة،<br />بالحافلة من الدوحة</h1>
            <p className="lede">
              {trip.visits_madinah
                ? 'ثمانية أيام في مكة المكرمة، ثم زيارة مسجد قباء والمسجد النبوي الشريف في طريق العودة.'
                : 'أداء العمرة والصلاة في المسجد الحرام، مع مشرف من الحملة طوال الرحلة.'}
            </p>
            <div className="hero-prices">
              <div><small>{from}بدون تأشيرة</small><b>{money(cheapest.price_no_visa)} <span>ريال</span></b></div>
              <div><small>{from}شامل التأشيرة</small><b>{money(cheapest.price_with_visa)} <span>ريال</span></b></div>
            </div>
            <div className="cta-row">
              <Register className="btn">سجّل في الرحلة</Register>
              <a className="ghost" href={tel} dir="ltr">{phone}</a>
            </div>
            <p className="note">المقاعد محدودة، وللمجموعات خصم خاص.</p>
          </div>
          <div className="arches">
            <div className="arch side rise" style={{ animationDelay: '.3s' }}><Clip name="highway" label="الحافلة على الطريق" /></div>
            <div className="arch mid rise" style={{ animationDelay: '.15s' }}><Clip name="tawaf" label="الطواف حول الكعبة" /></div>
            <div className="arch side rise" style={{ animationDelay: '.45s' }}><Clip name="nabawi" label="المسجد النبوي" /></div>
          </div>
        </section>
      </div>

      <section className="facts">
        <div className="wrap">
          <div><small>الذهاب من الدوحة</small><b>{dayLabel(trip.depart_date)}</b></div>
          <div><small>العودة إلى الدوحة</small><b>{dayLabel(trip.return_date)}</b></div>
          <div><small>السفر</small><b>برًّا بحافلة مكيّفة</b></div>
          <div><small>التسكين</small><b>{roomsLabel(prices.rooms.map((r) => r.room_type))}</b></div>
        </div>
      </section>

      <section id="program" className="wrap sec rv program">
        <img src="/media/boarding.jpg" alt="معتمرون يصعدون إلى الحافلة" loading="lazy" />
        <div>
          <h2 className="h">برنامج الرحلة</h2>
          <ol className="steps">
            <li><span className="num">١</span><div><strong>الانطلاق من الدوحة</strong><br /><span className="soft">نتحرك بالحافلة يوم {dayMonth(trip.depart_date)} عبر منفذ أبو سمرة، مع مشرف من الحملة طوال الطريق.</span></div></li>
            <li><span className="num">٢</span><div><strong>مكة المكرمة</strong><br /><span className="soft">أداء العمرة، والصلاة في المسجد الحرام، والسكن في فندق قريب.</span></div></li>
            {trip.visits_madinah ? (
              <li><span className="num">٣</span><div><strong>المدينة المنورة</strong><br /><span className="soft">في طريق العودة نزور مسجد قباء ونصلّي في المسجد النبوي الشريف.</span></div></li>
            ) : null}
            <li><span className="num">{trip.visits_madinah ? '٤' : '٣'}</span><div><strong>العودة إلى الدوحة</strong><br /><span className="soft">نصل بإذن الله يوم {dayMonth(trip.return_date)}.</span></div></li>
          </ol>
        </div>
      </section>

      <section id="hotel" className="band">
        <div className="wrap sec rv">
          <h2 className="h">السكن في هذه الرحلة</h2>
          <p className="soft" style={{ margin: '8px 0 12px', maxWidth: '38em' }}>فندق الأرض المتميزة أو فندق الرابح في مكة المكرمة، ويُحدَّد الفندق قبل السفر. الصور التالية حقيقية من فندق الأرض المتميزة.</p>
          <p className="soft" style={{ margin: '0 0 28px', maxWidth: '38em' }}><strong>فندق الرابح:</strong> ثلاث نجوم، على بعد نحو خمس دقائق بالسيارة من المسجد الحرام، ويوفّر حافلة تنقلك إلى الحرم.</p>
          <div className="photos">
            <img src="/media/hotel_room1.jpg" alt="غرفة في الفندق" loading="lazy" />
            <img src="/media/hotel_room2.jpg" alt="غرفة في الفندق" loading="lazy" />
            <img src="/media/hotel_lobby.jpg" alt="بهو الفندق" loading="lazy" />
            <img src="/media/hotel_ext.jpg" alt="واجهة الفندق" loading="lazy" />
          </div>
        </div>
      </section>

      <section id="prices" className="wrap sec rv">
        <h2 className="h">الباقات والخدمات</h2>
        <p className="soft" style={{ margin: '8px 0 28px' }}>
          السعر للفرد. باقتا الرحلة تشملان النقل بالحافلة والسكن.{varies ? ' ويختلف السعر حسب نوع الغرفة وسن الطفل، ويظهر لك الإجمالي أثناء التسجيل.' : ''}
        </p>
        <div className="plans">
          <div className="plan">
            <strong>بدون تأشيرة</strong>
            <small>للمواطنين ومن لديه تأشيرة سارية</small>
            <div className="price">{money(cheapest.price_no_visa)} <span>ريال قطري</span></div>
            <Register className="ghost" service="trip">اختر هذه الباقة</Register>
          </div>
          <div className="plan main">
            <strong>شامل التأشيرة</strong>
            <small>للمقيمين، والحملة تتولى استخراج التأشيرة</small>
            <div className="price">{money(cheapest.price_with_visa)} <span>ريال قطري</span></div>
            <Register className="btn" service="trip_visa">اختر هذه الباقة</Register>
          </div>
          <div className="plan quiet">
            <strong>تأشيرة فقط</strong>
            <small>لمن يسافر بسيارته أو بترتيبه الخاص</small>
            <div className="price words">أرخص وأسرع</div>
            <small>السعر نؤكده لك عند التواصل</small>
            <Link className="ghost" href="/register?service=visa_only" style={{ background: '#fff' }}>اطلب التأشيرة</Link>
          </div>
        </div>
      </section>

      <section className="how">
        <div className="wrap sec rv" style={{ paddingTop: 72, paddingBottom: 72 }}>
          <h2 className="h">الحجز في ثلاث خطوات</h2>
          <div className="how-grid">
            <div><b>سجّل بياناتك</b><p>املأ الاستمارة وارفع صورة الجواز من جوالك، في خمس دقائق.</p></div>
            <div><b>ادفع بالطريقة التي تناسبك</b><p>تحويل «فورًا» من تطبيق بنكك، أو نقدًا في مكتب الحملة. <Link href="/pay">تفاصيل التحويل</Link></p></div>
            <div><b>تابع حجزك</b><p>ادخل برقم بطاقتك أو جوازك لترى حالة التأشيرة ورقم الحافلة والغرفة.</p></div>
          </div>
          <div style={{ marginTop: 34 }}><Register className="btn">ابدأ التسجيل</Register></div>
        </div>
      </section>

      <section className="band">
        <div className="wrap rv closing">
          <div className="arch"><Clip name="dua" label="معتمر يرفع يديه بالدعاء" /></div>
          <div>
            <h2 className="h">مكانك في الحافلة ينتظرك</h2>
            <p className="soft" style={{ margin: '10px 0 24px', fontSize: 19 }}>التسجيل يأخذ خمس دقائق من جوالك، ونحن نتولى الباقي.</p>
            <Register className="btn">{`سجّل في رحلة ${dayMonth(trip.depart_date)}`}</Register>
          </div>
        </div>
      </section>

      <SiteFooter settings={settings} />
      <Motion />
    </>
  )
}
