import Link from 'next/link'
import { Motion } from '@/components/Motion'
import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import type { Db } from '@/lib/db'
import { getDb } from '@/lib/env'
import { dateRange, dayLabel, daysWord, money, roomsLabel, tripDays } from '@/lib/format'
import { capacity } from '@/lib/rules'
import { getPriceTable, getSettings, listOpenTrips, qatarDate, seatsTaken, type TripRow } from '@/lib/trips'

export const dynamic = 'force-dynamic'

function Clip({ name, label }: { name: string; label?: string }) {
  return (
    <video
      data-clip src={`/media/${name}.mp4`} poster={`/media/${name}.jpg`} preload="none" muted loop playsInline
      aria-label={label} aria-hidden={label ? undefined : true}
    />
  )
}

/** One upcoming trip: everything here comes from the database, so a new trip appears by itself. */
async function TripCard({ db, trip, tel, featured }: { db: Db; trip: TripRow; tel: string; featured: boolean }) {
  const [prices, taken] = await Promise.all([getPriceTable(db, trip.id), seatsTaken(db, trip.id)])
  const base = prices.rooms[0] ?? trip
  const left = capacity(trip) - taken
  const full = left <= 0
  return (
    <article className={`trip${featured ? ' featured' : ''}`}>
      <div className="trip-head">
        {featured && <span className="trip-badge">الرحلة القادمة</span>}
        <h3 className="h">{trip.name}</h3>
        <p>{dateRange(trip.depart_date, trip.return_date)} · {daysWord(tripDays(trip.depart_date, trip.return_date))}</p>
      </div>
      <dl className="trip-facts">
        <div><dt>الذهاب من الدوحة</dt><dd>{dayLabel(trip.depart_date)}</dd></div>
        <div><dt>العودة إلى الدوحة</dt><dd>{dayLabel(trip.return_date)}</dd></div>
        <div><dt>السكن</dt><dd>{prices.rooms.length ? roomsLabel(prices.rooms.map((r) => r.room_type)) : 'يُعلن قريبًا'}</dd></div>
        <div><dt>البرنامج</dt><dd>{trip.visits_madinah ? 'مكة المكرمة والمدينة المنورة' : 'مكة المكرمة'}</dd></div>
      </dl>
      <div className="trip-prices">
        <div><small>بدون تأشيرة</small><b>{money(base.price_no_visa)} <span>ريال</span></b></div>
        <div><small>شامل التأشيرة</small><b>{money(base.price_with_visa)} <span>ريال</span></b></div>
      </div>
      <p className="trip-note">السعر للفرد، وشامل النقل بالحافلة والسكن.</p>
      <div className="cta-row">
        {full
          ? <a className="btn" href={tel}>اكتملت المقاعد · اتصل بنا</a>
          : <Link className="btn" href={`/register?trip=${trip.id}`}>سجّل في هذه الرحلة</Link>}
        {!full && left <= 15 && <span className="trip-left">بقي {left} مقعدًا</span>}
      </div>
      <p className="trip-note">آخر موعد للتسجيل: {dayLabel(trip.register_until)}.</p>
    </article>
  )
}

export default async function HomePage() {
  const db = await getDb()
  const [trips, settings] = await Promise.all([listOpenTrips(db, qatarDate(new Date())), getSettings(db)])
  const phone = settings.phone ?? ''
  const digits = phone.replace(/\D/g, '')
  const tel = `tel:+${digits}`

  return (
    <>
      <SiteHeader nav />

      <div className="hero" id="top">
        <video className="hero-bg" data-clip src="/media/tawaf.mp4" poster="/media/tawaf.jpg" preload="none" muted loop playsInline aria-hidden />
        <section className="wrap hero-in">
          <div className="hero-text rise">
            <p className="kicker">حملة مرخّصة من وزارة الأوقاف والشؤون الإسلامية{settings.license_no && !settings.license_no.includes('[') ? ` · رقم القيد ${settings.license_no}` : ''}</p>
            <h1 className="h">من الدوحة<br />إلى الحرمين</h1>
            <p className="lede">عمرة بالحافلة مع حملة سراج الحرمين: نقل مريح، سكن في مكة المكرمة، ومشرف يرافقك من أول الطريق إلى العودة.</p>
            <div className="cta-row">
              <a className="btn" href="#trips">{trips.length ? 'الرحلات القادمة' : 'تعرّف على رحلاتنا'}</a>
              <a className="ghost" href={tel} dir="ltr">{phone}</a>
            </div>
            <p className="note">سجّل من جوالك في خمس دقائق، وللمجموعات خصم خاص.</p>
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
          <div><small>السفر</small><b>برًّا بحافلة مكيّفة</b></div>
          <div><small>السكن</small><b>فندق في مكة المكرمة</b></div>
          <div><small>معك دائمًا</small><b>مشرف من الحملة</b></div>
          <div><small>التأشيرة</small><b>نستخرجها لك</b></div>
        </div>
      </section>

      <section id="trips" className="wrap sec rv">
        <h2 className="h">الرحلات القادمة</h2>
        {trips.length === 0 ? (
          <div className="trip empty">
            <p>نعلن عن الرحلة القادمة قريبًا. راسلنا لنبلّغك أول ما يُفتح التسجيل.</p>
            <div className="cta-row"><a className="btn" href={`https://wa.me/${digits}`}>راسلنا على واتساب</a><a className="ghost" href={tel} dir="ltr">{phone}</a></div>
          </div>
        ) : (
          <div className="trips">
            {trips.map((trip, i) => <TripCard key={trip.id} db={db} trip={trip} tel={tel} featured={i === 0} />)}
          </div>
        )}
      </section>

      <section id="program" className="band">
        <div className="wrap sec rv program">
          <img src="/media/boarding.jpg" alt="معتمرون يصعدون إلى الحافلة" loading="lazy" />
          <div>
            <h2 className="h">كيف تسير الرحلة</h2>
            <ol className="steps">
              <li><span className="num">١</span><div><strong>الانطلاق من الدوحة</strong><br /><span className="soft">نتجمع في مقر الحملة بأبو هامور، ونتحرك بالحافلة عبر منفذ أبو سمرة، ومعكم مشرف من الحملة طوال الطريق.</span></div></li>
              <li><span className="num">٢</span><div><strong>مكة المكرمة</strong><br /><span className="soft">أداء العمرة، والصلاة في المسجد الحرام، والسكن في فندق قريب.</span></div></li>
              <li><span className="num">٣</span><div><strong>المدينة المنورة</strong><br /><span className="soft">في الرحلات التي تشمل المدينة نزور مسجد قباء ونصلّي في المسجد النبوي الشريف.</span></div></li>
              <li><span className="num">٤</span><div><strong>العودة إلى الدوحة</strong><br /><span className="soft">نعود معًا بالحافلة نفسها إلى مقر الحملة في الدوحة.</span></div></li>
            </ol>
          </div>
        </div>
      </section>

      <section id="hotel" className="wrap sec rv">
        <h2 className="h">السكن في مكة المكرمة</h2>
        <p className="soft" style={{ margin: '8px 0 12px', maxWidth: '38em' }}>نسكن في فنادق مثل الأرض المتميزة والرابح، في غرف رباعية أو خماسية مشتركة. الفندق يُحدَّد لكل رحلة ونبلّغك به قبل السفر، ومكتب الحملة يوزّع الغرف ويُسكّن العائلة الواحدة معًا قدر الإمكان.</p>
        <p className="soft" style={{ margin: '0 0 28px', maxWidth: '38em' }}><strong>فندق الرابح:</strong> ثلاث نجوم، على بعد نحو خمس دقائق بالسيارة من المسجد الحرام، ويوفّر حافلة تنقلك إلى الحرم. الصور التالية حقيقية من فندق الأرض المتميزة.</p>
        <div className="photos">
          <img src="/media/hotel_room1.jpg" alt="غرفة في الفندق" loading="lazy" />
          <img src="/media/hotel_room2.jpg" alt="غرفة في الفندق" loading="lazy" />
          <img src="/media/hotel_lobby.jpg" alt="بهو الفندق" loading="lazy" />
          <img src="/media/hotel_ext.jpg" alt="واجهة الفندق" loading="lazy" />
        </div>
      </section>

      <section id="prices" className="band">
        <div className="wrap sec rv">
          <h2 className="h">خدماتنا</h2>
          <p className="soft" style={{ margin: '8px 0 28px' }}>السعر يُعلن مع كل رحلة، وهو للفرد وشامل النقل والسكن.</p>
          <div className="plans">
            <div className="plan">
              <strong>رحلة بدون تأشيرة</strong>
              <small>للمواطنين ومن لديه تأشيرة سارية</small>
              <p className="soft">الحافلة والسكن والإشراف، وأنت تأتي بتأشيرتك.</p>
              <Link className="ghost" href="/register?service=trip">سجّل</Link>
            </div>
            <div className="plan main">
              <strong>رحلة شاملة التأشيرة</strong>
              <small>للمقيمين والزائرين</small>
              <p className="soft">نستخرج تأشيرة العمرة ونرتّب الحافلة والسكن والإشراف.</p>
              <Link className="btn" href="/register?service=trip_visa">سجّل</Link>
            </div>
            <div className="plan">
              <strong>تأشيرة فقط</strong>
              <small>لمن يسافر بسيارته أو بترتيبه الخاص</small>
              <div className="price words">أرخص وأسرع</div>
              <small>السعر نؤكده لك عند التواصل</small>
              <Link className="ghost" href="/register?service=visa_only">اطلب التأشيرة</Link>
            </div>
          </div>
        </div>
      </section>

      <section className="how">
        <div className="wrap sec rv" style={{ paddingTop: 72, paddingBottom: 72 }}>
          <h2 className="h">الحجز في ثلاث خطوات</h2>
          <div className="how-grid">
            <div><b>سجّل بياناتك</b><p>املأ الاستمارة من جوالك في خمس دقائق، لك ولمن يسافر معك.</p></div>
            <div><b>ادفع بالطريقة التي تناسبك</b><p>تحويل «فورًا» من تطبيق بنكك، أو نقدًا في مكتب الحملة. <Link href="/pay">تفاصيل التحويل</Link></p></div>
            <div><b>تابع حجزك</b><p>ادخل برقم بطاقتك أو جوازك لترى حالة التأشيرة ورقم الحافلة والغرفة.</p></div>
          </div>
          <div style={{ marginTop: 34 }}><Link className="btn" href="/register">ابدأ التسجيل</Link></div>
        </div>
      </section>

      <section className="band">
        <div className="wrap rv closing">
          <div className="arch"><Clip name="dua" label="معتمر يرفع يديه بالدعاء" /></div>
          <div>
            <h2 className="h">مكانك في الحافلة ينتظرك</h2>
            <p className="soft" style={{ margin: '10px 0 24px', fontSize: 19 }}>التسجيل يأخذ خمس دقائق من جوالك، ونحن نتولى الباقي.</p>
            <a className="btn" href="#trips">اختر رحلتك</a>
          </div>
        </div>
      </section>

      <SiteFooter settings={settings} />
      <Motion />
    </>
  )
}
