import Link from 'next/link'
import { HeroVideo, JourneyProgress, StickyBook, WhatsApp } from '@/components/HomeClient'
import { LangChip } from '@/components/LangSwitcher'
import { SiteFooter } from '@/components/SiteFooter'
import type { Db } from '@/lib/db'
import { getDb } from '@/lib/env'
import { getTr, type Tr } from '@/i18n/server'
import { daysWord, tripDays } from '@/lib/format'
import { capacity } from '@/lib/rules'
import { publicQuotes } from '@/lib/quotes'
import { getPriceTable, getSettings, listOpenTrips, qatarDate, seatsTaken, type TripRow } from '@/lib/trips'

export const dynamic = 'force-dynamic'

const real = (v?: string) => !!v && !v.includes('[')

/** What a trip card needs: its lowest prices and the seats still free. Everything comes from the database. */
async function tripInfo(db: Db, trip: TripRow) {
  const [prices, taken] = await Promise.all([getPriceTable(db, trip.id), seatsTaken(db, trip.id)])
  const base = prices.rooms[0] ?? trip
  return { trip, noVisa: base.price_no_visa, withVisa: base.price_with_visa, left: capacity(trip) - taken }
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

/** «ثلاثة أيام» in Arabic as before; other languages count with their own plural. */
const daysLabel = ({ locale, t }: Tr, n: number) => (locale === 'ar' ? daysWord(n) : t('common.count.days', { count: n }))

function TripCard({ info, wa, tel, tr }: { info: Info; wa: string; tel: string; tr: Tr }) {
  const { trip, noVisa, withVisa, left } = info
  const { t, fmt } = tr
  const full = left <= 0
  return (
    <div className="h-card" id="book">
      <div className="h-card-top">
        <h2>{trip.name}</h2>
        {!full && left <= 15 && <span className="h-left">{t('site.home.seatsLeft', { count: left })}</span>}
        {full && <span className="h-left">{t('site.home.full')}</span>}
      </div>
      <p className="h-date">{fmt.range(trip.depart_date, trip.return_date)}</p>
      <p className="h-sub">{daysLabel(tr, tripDays(trip.depart_date, trip.return_date) + 1)} · {trip.visits_madinah ? t('site.home.makkahMadinah') : t('site.home.makkah')}</p>
      <p className="h-from"><small>{t('site.home.from')}</small><b>{fmt.number(Math.min(noVisa, withVisa))}</b><span>{t('site.home.perPerson')}</span></p>
      <div className="h-actions">
        {full ? <a className="h-btn" href={tel}>{t('site.contact.callUs')}</a> : <Link className="h-btn" href={`/register?trip=${trip.id}`}>{t('site.home.bookSeat')}</Link>}
        <WhatsApp href={wa} label={t('site.contact.whatsapp')} />
      </div>
    </div>
  )
}

export default async function HomePage() {
  const tr = await getTr()
  const { t, fmt } = tr
  const db = await getDb()
  const [trips, settings, quotes] = await Promise.all([listOpenTrips(db, qatarDate(new Date())), getSettings(db), publicQuotes(db, 3)])
  const infos = await Promise.all(trips.map((t) => tripInfo(db, t)))
  // The trip shown first is the earliest one that still has seats; the others follow in date order.
  const next = infos.find((i) => i.left > 0) ?? infos[0]
  const more = infos.filter((i) => i !== next)
  const phone = settings.phone ?? ''
  const digits = phone.replace(/\D/g, '')
  const tel = `tel:+${digits}`
  const wa = `https://wa.me/${digits}?text=${encodeURIComponent(t('site.home.waText'))}`
  const nextFull = !!next && next.left <= 0
  const book = next && !nextFull ? `/register?trip=${next.trip.id}` : next ? tel : '/register'

  return (
    <div className="home">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>{t('common.brand.name')}</span></Link>
        <span id="h-clock" className="h-clock" aria-hidden="true" />
        <LangChip back="/" className="h-lang" />
        <Link className="h-pill" href="/login">{t('shell.titles.portal')}</Link>
      </header>

      <section className="h-hero" aria-label={t('common.brand.full')}>
        <picture>
          <source media="(min-width: 900px)" srcSet="/media/home/hero-wide.webp" type="image/webp" />
          <source srcSet="/media/home/hero-portrait.webp" type="image/webp" />
          <img className="h-photo" src="/media/home/hero-portrait.jpg"  alt={t('site.home.heroAlt')} fetchPriority="high" />
        </picture>
        <HeroVideo />
        <div className="h-hero-text">
          <h1>{t('site.home.heroTitle')}</h1>
          <p>{t('site.home.heroText')}</p>
          <p className="h-tags"><span>{t('site.home.tags.company')}</span><span>{t('site.home.tags.care')}</span><span>{t('site.home.tags.peace')}</span></p>
        </div>
      </section>

      <main className="h-main">
        <div className="h-lead">
          {next ? <TripCard info={next} wa={wa} tel={tel} tr={tr} /> : (
            <div className="h-card" id="book">
              <h2>{t('site.home.soonTitle')}</h2>
              <p className="h-sub">{t('site.home.soonText')}</p>
              <div className="h-actions"><a className="h-btn" href={wa}>{t('site.contact.whatsapp')}</a><a className="h-ghost" href={tel} dir="ltr">{phone}</a></div>
            </div>
          )}

          <ul className="h-feat">
            <li><Icon d={ICON.bus} />{t('site.home.features.bus')}</li>
            <li><Icon d={ICON.people} />{t('site.home.features.supervisor')}</li>
            <li><Icon d={ICON.hotel} />{t('site.home.features.hotel')}</li>
            <li><Icon d={ICON.visa} />{t('site.home.features.visa')}</li>
          </ul>

          <div className="h-trust">
            <span className="h-trust-icon"><Icon d={ICON.shield} size={26} /></span>
            <div><b>{t('site.home.licensed')}</b>{real(settings.license_no) && <small>{t('site.home.licenseNo', { no: settings.license_no })}</small>}</div>
            {real(settings.verify_url) && <a href={settings.verify_url} target="_blank" rel="noopener noreferrer">{t('site.home.verify')}</a>}
          </div>

          {more.length > 0 && (
            <section className="h-sec" aria-labelledby="more-h">
              <h2 id="more-h">{t('site.home.moreTitle')}</h2>
              <ul className="h-more">
                {more.map(({ trip, noVisa, withVisa, left }) => (
                  <li key={trip.id}>
                    <Link href={left > 0 ? `/register?trip=${trip.id}` : tel}>
                      <span><b>{trip.name}</b><small>{fmt.range(trip.depart_date, trip.return_date)}</small></span>
                      <em>{left > 0 ? t('site.home.moreFrom', { amount: fmt.money(Math.min(noVisa, withVisa)) }) : t('site.home.moreFull')}</em>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="h-rest">
          <section className="h-sec h-journey-sec" aria-labelledby="journey-h">
            <h2 id="journey-h">{t('site.home.journey.title')}</h2>
            <p className="h-scrollhint" aria-hidden="true">{t('site.home.journey.scrollHint')}</p>
            <ol className="h-journey">
              <li data-stop={t('site.home.journey.gather.stop')}>
                <small className="h-when">{t('site.home.journey.gather.stop')}</small>
                <h3>{t('site.home.journey.gather.q')}</h3>
                <p>{t('site.home.journey.gather.text')}</p>
                <p className="h-mind"><b>{t('site.home.journey.mind')}</b> {t('site.home.journey.gather.mind')}</p>
              </li>
              <li data-stop={t('site.home.journey.road.stop')}>
                <small className="h-when">{t('site.home.journey.road.stop')}</small>
                <h3>{t('site.home.journey.road.q')}</h3>
                <div className="h-sup">
                  <img src="/media/home/supervisor.webp" alt={t('site.home.journey.road.photoAlt')} loading="lazy" width={800} height={1000} />
                  <div><b>{t('site.home.journey.road.supTitle')}</b><p>{t('site.home.journey.road.supText')}</p></div>
                </div>
                <p className="h-mind"><b>{t('site.home.journey.mind')}</b> {t('site.home.journey.road.mind')}</p>
              </li>
              <li data-stop={t('site.home.journey.border.stop')}>
                <small className="h-when">{t('site.home.journey.border.stop')}</small>
                <h3>{t('site.home.journey.border.q')}</h3>
                <p>{t('site.home.journey.border.text')}</p>
                <p className="h-mind"><b>{t('site.home.journey.mind')}</b> {t('site.home.journey.border.mind')}</p>
              </li>
              <li data-stop={t('site.home.journey.makkah.stop')}>
                <small className="h-when">{t('site.home.journey.makkah.when')}</small>
                <h3>{t('site.home.journey.makkah.q')}</h3>
                <div className="h-strip" tabIndex={0} aria-label={t('site.home.journey.makkah.photos')}>
                  <img src="/media/home/hotel_room1.webp" alt={t('site.home.journey.makkah.room1')} loading="lazy" width={640} height={360} />
                  <img src="/media/home/hotel_lobby.webp" alt={t('site.home.journey.makkah.lobby')} loading="lazy" width={640} height={360} />
                  <img src="/media/home/hotel_room2.webp" alt={t('site.home.journey.makkah.room2')} loading="lazy" width={640} height={360} />
                  <img className="tall" src="/media/home/hotel_ext.webp" alt={t('site.home.journey.makkah.front')} loading="lazy" width={360} height={640} />
                </div>
                <p>{t('site.home.journey.makkah.text')}</p>
              </li>
              {(!next || next.trip.visits_madinah) ? (
                <li data-stop={t('site.home.journey.madinah.stop')}>
                  <small className="h-when">{t('site.home.journey.madinah.stop')}</small>
                  <h3>{t('site.home.journey.madinah.q')}</h3>
                  <p>{t('site.home.journey.madinah.text')}</p>
                </li>
              ) : null}
              <li data-stop={t('site.home.journey.home.stop')}>
                <small className="h-when">{t('site.home.journey.home.when')}</small>
                <h3>{t('site.home.journey.home.q')}</h3>
                <p>{t('site.home.journey.home.text')}</p>
              </li>
            </ol>
            <JourneyProgress />
          </section>

          <section className="h-guide" aria-labelledby="guide-h">
            <ol className="h-guide-thread" aria-hidden="true"><li /><li /><li /><li /></ol>
            <h2 id="guide-h">{t('site.home.guide.title')}</h2>
            <p>{t('site.home.guide.text')}</p>
            <div className="h-guide-go">
              <Link className="h-guide-main" href="/guide/umrah">{t('site.home.guide.try')}</Link>
              <Link className="h-guide-more" href="/guide">{t('site.home.guide.read')}</Link>
            </div>
          </section>

          {quotes.length > 0 && (
            <section className="h-sec" aria-labelledby="said-h">
              <h2 id="said-h">{t('site.home.quotes.title')}</h2>
              <ul className="h-quotes">
                {quotes.map((q) => (
                  <li key={q.id}>
                    <span className="h-quote-stars" aria-label={t('site.home.quotes.stars', { rating: q.rating })}>{'★'.repeat(q.rating)}</span>
                    <blockquote>{q.text}</blockquote>
                    <small>{t('site.home.quotes.by', { name: q.first_name, month: fmt.date(q.depart_date, { month: 'long' }) })}</small>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="h-sec" aria-labelledby="svc-h">
            <h2 id="svc-h">{t('site.home.services.title')}</h2>
            <div className="h-svc">
              <Link href={next ? `/register?trip=${next.trip.id}&service=trip` : '/register?service=trip'}>
                <span><b>{t('site.home.services.trip')}</b><small>{t('site.home.services.tripNote')}</small></span>{next && <em>{fmt.money(next.noVisa)}</em>}
              </Link>
              <Link className="main" href={next ? `/register?trip=${next.trip.id}&service=trip_visa` : '/register?service=trip_visa'}>
                <span><b>{t('site.home.services.tripVisa')}</b><small>{t('site.home.services.tripVisaNote')}</small></span>{next && <em>{fmt.money(next.withVisa)}</em>}
              </Link>
              <Link href="/register?service=visa_only">
                <span><b>{t('site.home.services.visaOnly')}</b><small>{t('site.home.services.visaOnlyNote')}</small></span><em>{t('site.home.services.ask')}</em>
              </Link>
            </div>
            <p className="h-note">{t('site.home.services.note')} <Link className="tap-link" href="/pay">{t('site.home.services.payLink')} <span className="ui-mirror" aria-hidden="true">←</span></Link></p>
          </section>
        </div>
      </main>

      <StickyBook href={book} whatsapp={wa} waLabel={t('site.contact.whatsapp')} label={!next ? t('site.home.interest') : nextFull ? t('site.contact.callUs') : t('site.home.bookSeat')} />
      <SiteFooter settings={settings} />
    </div>
  )
}
