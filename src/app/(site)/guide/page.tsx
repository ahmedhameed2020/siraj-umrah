import type { Metadata } from 'next'
import Link from 'next/link'
import { GuideChecklist } from '@/components/GuideChecklist'
import { GuideHub } from '@/components/GuideHub'
import { DuaArabic, DuaGloss, QuranAyah, rich } from '@/components/GuideText'
import { GuideTrip } from '@/components/GuideTrip'
import { PrayerTimes } from '@/components/PrayerTimes'
import { SiteFooter } from '@/components/SiteFooter'
import type { Locale } from '@/i18n/config'
import { getGuide } from '@/content/guide'
import { getTr } from '@/i18n/server'
import { getDb } from '@/lib/env'
import { guideFor, quranExcerpt } from '@/lib/guide'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTr()
  return { title: t('guide.meta.title'), description: t('guide.meta.description') }
}

const SECTIONS = ['steps', 'duas', 'ready', 'ihram', 'madinah', 'apps', 'numbers'] as const

/** Quran stays in Arabic (Tanzil Uthmani) in every language; only the reference follows the page's language. */
function Ayah({ k, locale }: { k: string; locale: Locale }) {
  return <QuranAyah q={quranExcerpt(k, locale)} className="g-ayah" />
}

export default async function GuidePage() {
  const { locale, t } = await getTr()
  const s = await getSettings(await getDb())
  const digits = (s.phone ?? '').replace(/\D/g, '')
  const g = guideFor(locale)
  const byKey = Object.fromEntries(g.duas.map((d) => [d.key, d]))
  const gloss = { translit: t('guide.duas.translit'), meaning: t('guide.duas.meaning') }

  return (
    <div className="home guide">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>{t('common.brand.name')}</span></Link>
        <Link className="h-pill" href="/login">{t('shell.header.booking')}</Link>
      </header>

      <div className="g-head">
        <h1>{t('guide.head.title')}</h1>
        <p>{t('guide.head.lead')}</p>
        {locale !== 'ar' && <p className="g-review">{t('guide.review')}</p>}
      </div>

      <GuideHub checklistTotal={g.checklist.reduce((n, c) => n + c.items.length, 0)} />
      {/* Only once something in it is published (ADR-014). */}
      {getGuide('ar').records.length > 0 && <Link href="/guide/learn" className="gl-enter"><b>{t('guide.learn.enter')}</b><small>{t('guide.learn.enterHint')}</small></Link>}
      <GuideTrip officePhone={s.phone ?? ''} />
      <PrayerTimes />

      <nav className="g-nav" aria-label={t('guide.nav.label')}>
        {SECTIONS.map((id) => <a key={id} href={`#${id}`}>{t(`guide.nav.${id}`)}</a>)}
      </nav>

      <main className="g-body">
        <section id="steps" className="h-sec">
          <h2>{t('guide.steps.title')}</h2>
          <ol className="g-steps">
            {g.steps.map((st) => (
              <li key={st.id}>
                <h3>{st.title}</h3>
                {st.body.map((p) => <p key={p}>{p}</p>)}
                {st.quran && <Ayah k={st.quran} locale={locale} />}
                {st.say && byKey[st.say] && (
                  <div className="g-say">
                    <DuaArabic as="b" text={byKey[st.say].text} />
                    <DuaGloss dua={byKey[st.say]} labels={gloss} />
                    <small>{byKey[st.say].source}</small>
                  </div>
                )}
              </li>
            ))}
          </ol>
          <p className="h-note">{t('guide.steps.note')}</p>
        </section>

        <section id="duas" className="h-sec">
          <h2>{t('guide.duas.title')}</h2>
          <p className="h-note">{t('guide.duas.note')} <Link href="/guide/duas">{t('guide.duas.open')}</Link></p>
          <div className="g-duas">
            {g.duas.map((d) => (
              <article key={d.key} className="g-dua">
                <span>{d.when}</span>
                <DuaArabic text={d.text} />
                <DuaGloss dua={d} labels={gloss} />
                <small>{d.source}</small>
              </article>
            ))}
          </div>
        </section>

        <section id="ready" className="h-sec">
          <h2>{t('guide.ready.title')}</h2>
          <p className="h-note">{t('guide.ready.note')}</p>
          <GuideChecklist groups={g.checklist} />
        </section>

        <section id="ihram" className="h-sec">
          <h2>{t('guide.ihram.title')}</h2>
          <p className="h-note">{t('guide.ihram.note')}</p>
          <ul className="g-list">{g.forbidden.map((f) => <li key={f}>{f}</li>)}</ul>
          <h3 className="g-sub">{t('guide.ihram.mistakes')}</h3>
          <ul className="g-list warn">{g.mistakes.map((m) => <li key={m}>{m}</li>)}</ul>
        </section>

        <section id="madinah" className="h-sec">
          <h2>{t('guide.madinah.title')}</h2>
          <div className="g-card">
            <p>{t('guide.madinah.visit')}</p>
            <p>{rich(t('guide.madinah.rawdah'), { permit: <b>{t('guide.madinah.permit')}</b> })}</p>
          </div>
        </section>

        <section id="apps" className="h-sec">
          <h2>{t('guide.apps.title')}</h2>
          <div className="g-apps">
            {g.apps.map((a) => (
              <article key={a.id} className="g-app">
                <h3>{a.name}{a.official && <em>{t('guide.apps.official')}</em>}</h3>
                <p>{a.what}</p>
                <div>{a.links.map((l) => <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer">{t(`guide.apps.${l.store}`)}</a>)}</div>
              </article>
            ))}
          </div>
          <p className="h-note">{t('guide.apps.note')}</p>
        </section>

        <section id="numbers" className="h-sec">
          <h2>{t('guide.numbers.title')}</h2>
          <ul className="g-nums">
            {digits && <li className="ours"><span>{t('guide.numbers.office')}</span><a href={`tel:+${digits}`} dir="ltr">+{digits}</a></li>}
            {g.numbers.map((n) => <li key={n.id}><span>{n.label}</span><a href={`tel:${n.number}`} dir="ltr">{n.number}</a></li>)}
          </ul>
          {digits && <a className="h-btn g-wa" href={`https://wa.me/${digits}?text=${encodeURIComponent(t('guide.numbers.askText'))}`}>{t('guide.numbers.ask')}</a>}
        </section>

        <p className="g-src">{rich(t('guide.sources'), { link: <a href="https://haj.gov.sa" target="_blank" rel="noopener noreferrer">{t('guide.sourcesLink')}</a> })}</p>
      </main>

      <SiteFooter settings={s} />
    </div>
  )
}
