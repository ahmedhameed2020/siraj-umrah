import Link from 'next/link'
import { AdmIcon, type IconName } from '@/components/AdmIcon'
import { Notice, PageHead, Section } from '@/components/form/Form'
import { SaveBar } from '@/components/form/FormClient'
import { LogoCard, SealCards } from '@/components/settings/IdentityCards'
import { SettingField, fieldError } from '@/components/settings/SettingsFields'
import { ago } from '@/components/settings/words'
import { getDb } from '@/lib/env'
import { features } from '@/lib/features'
import { busSoonText, countdownText, recentAutoSends, type ReminderKind } from '@/lib/reminders'
import { qatarStamp } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { SECTIONS, lastChange, logoUrl, type SettingsSection } from '@/lib/settingsAdmin'
import { MIN_PASSWORD_LENGTH, ROLE_NAMES } from '@/lib/staff'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الإعدادات' }

type Id = SettingsSection | 'identity' | 'features' | 'account'
const META: { id: Id; icon: IconName; title: string; desc: string; admin: boolean }[] = [
  { id: 'campaign', icon: 'card', title: SECTIONS.campaign.title, desc: 'الاسم والترخيص ورابط التحقق', admin: true },
  { id: 'contact', icon: 'phone', title: SECTIONS.contact.title, desc: 'الأرقام والعنوان ونقطة التجمع', admin: true },
  { id: 'identity', icon: 'edit', title: 'الهوية: الشعار والختم', desc: 'الشعار والتوقيع والختم', admin: true },
  { id: 'payment', icon: 'pay', title: SECTIONS.payment.title, desc: 'البنك والآيبان وفورًا', admin: true },
  { id: 'features', icon: 'auto', title: 'المزايا والخدمات', desc: 'مركز التأشيرات وروابط الإدارة', admin: true },
  { id: 'account', icon: 'key', title: 'حسابي', desc: 'كلمة المرور والإشعارات', admin: false },
]
const isFormSection = (id: Id): id is SettingsSection => Object.hasOwn(SECTIONS, id)
const FORM_PART: Record<SettingsSection, { title: string; hint: string }> = {
  campaign: { title: 'بيانات الحملة', hint: 'تُطبع على الإيصالات والأوراق، وتظهر في صفحة التحقق وتذييل الموقع.' },
  contact: { title: 'أرقام وعنوان', hint: 'تظهر للمعتمرين في الموقع وفي رسائل واتساب وعلى البطاقات.' },
  payment: { title: 'بيانات التحويل', hint: 'تظهر للمعتمر في تعليمات الدفع. يُسجَّل من غيّرها ومتى، دون حفظ الرقم في السجل.' },
}
const DONE: Record<string, string> = {
  saved: 'حُفظت التغييرات.',
  logo: 'رُفع الشعار. يظهر في التطبيق بعد تحديث الصفحة.',
  'logo-removed': 'عاد الشعار الافتراضي.',
  removed: 'تم الحذف.',
  feature: 'حُفظ الإعداد.',
  password: 'تم تغيير كلمة المرور.',
}
const PW_ERRORS: Record<string, string> = {
  mismatch: 'كلمتا المرور الجديدتان غير متطابقتين.',
  wrong: 'كلمة المرور الحالية غير صحيحة.',
  locked: 'محاولات خاطئة كثيرة. انتظر ربع ساعة ثم حاول مرة أخرى.',
  invalid: `كلمة المرور الجديدة ${MIN_PASSWORD_LENGTH} أحرف على الأقل، ومختلفة عن الحالية.`,
}

/** The settings centre: one list of sections, one open section, each saved on its own. */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ s?: string; done?: string; error?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const admin = staff.role === 'admin'
  const q = await searchParams
  const shown = META.filter((m) => admin || !m.admin)
  const current = shown.find((m) => m.id === q.s) ?? shown[0]
  const settings = await getSettings(db)
  // «field:code», split at the last colon so keys stay whole.
  const cut = (q.error ?? '').lastIndexOf(':')
  const err = cut > 0 ? { field: q.error!.slice(0, cut), code: q.error!.slice(cut + 1) } : null
  const last = isFormSection(current.id) || current.id === 'identity' ? await lastChange(db, current.id) : null
  const done = q.done ? DONE[q.done] : undefined

  return (
    <main className="adm-main set-page" data-title="الإعدادات">
      <PageHead title="الإعدادات" sub={admin ? 'بيانات الحملة وهويتها، وحسابك.' : `${staff.name} · ${ROLE_NAMES[staff.role]}`} />
      <div className={`set-layout${shown.length > 1 ? '' : ' single'}`}>
        {shown.length > 1 && (
          <nav className="set-nav" aria-label="أقسام الإعدادات">
            {shown.map((m) => (
              <Link key={m.id} href={`/admin/settings?s=${m.id}`} aria-current={m.id === current.id ? 'page' : undefined}>
                <span className="set-nav-ico"><AdmIcon name={m.icon} size={20} /></span>
                <span className="set-nav-text"><b>{m.title}</b><small>{m.desc}</small></span>
              </Link>
            ))}
          </nav>
        )}
        <div className="set-panel">
          <header className="set-panel-head">
            <h2>{current.title}</h2>
            {last && <p className="set-last">آخر تعديل: {last.name} · {ago(last.at, Date.now())}</p>}
          </header>
          {done && <Notice tone="ok">{done}</Notice>}
          {err && isFormSection(current.id) && err.field !== 'logo' && <Notice tone="bad">لم يُحفظ شيء. صحّح الخانة المعلَّمة بالأحمر ثم احفظ.</Notice>}

          {isFormSection(current.id) && (() => {
            const section = SECTIONS[current.id]
            return (
              <form method="post" action="/admin/do/settings-save" className="fx-form">
                <input type="hidden" name="section" value={current.id} />
                <Section title={FORM_PART[current.id].title} hint={FORM_PART[current.id].hint}>
                  {section.fields.map((f) => (
                    <SettingField key={f.key} def={f} value={settings[f.key] ?? ''} error={err?.field === f.key ? fieldError(f, err.code) : undefined} />
                  ))}
                </Section>
                <SaveBar />
              </form>
            )
          })()}

          {current.id === 'identity' && (
            <>
              <div className="seal-grid">
                <LogoCard url={logoUrl(settings)} error={err?.field === 'logo' ? err.code : undefined} />
              </div>
              <h3 className="set-sub">التوقيع والختم</h3>
              <p className="fx-hint set-sub-hint">يُطبعان على سند القبض وإيصالات الاسترداد والمستندات وتأكيد الحجز.</p>
              <div className="seal-grid"><SealCards settings={settings} /></div>
              <p className="fx-note set-note">لا يظهر التوقيع ولا الختم في صفحة التحقق العامة، بل على الأوراق فقط لمن يفتحها من حسابه.</p>
            </>
          )}

          {current.id === 'features' && <FeaturesSection settings={settings} sends={await recentAutoSends(db)} />}

          {current.id === 'account' && (
            <>
              <Section title="بياناتي" hint="يعدّلها المدير من صفحة الموظفين.">
                <dl className="set-me">
                  <div><dt>الاسم</dt><dd>{staff.name}</dd></div>
                  <div><dt>الدور</dt><dd>{ROLE_NAMES[staff.role]}</dd></div>
                </dl>
              </Section>
              <form method="post" action="/admin/do/password" className="fx-form">
                <input type="hidden" name="from" value="settings" />
                <Section title="تغيير كلمة المرور" hint="كلمة المرور الجديدة تُخرج حسابك من الأجهزة الأخرى.">
                  {err?.field === 'password' && <Notice tone="bad">{PW_ERRORS[err.code] ?? PW_ERRORS.invalid}</Notice>}
                  <label className="fx-field m"><span className="fx-label">كلمة المرور الحالية</span><input name="current" type="password" dir="ltr" autoComplete="current-password" required /></label>
                  <label className="fx-field m"><span className="fx-label">الجديدة</span><input name="next" type="password" dir="ltr" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required /><small className="fx-hint">{MIN_PASSWORD_LENGTH} أحرف على الأقل</small></label>
                  <label className="fx-field m"><span className="fx-label">أعد كتابة الجديدة</span><input name="next2" type="password" dir="ltr" autoComplete="new-password" required /></label>
                  <div><button type="submit" className="fx-btn primary">تغيير كلمة المرور</button></div>
                </Section>
              </form>
              <div className="set-links">
                <Link href="/admin/notifications/settings" className="set-link"><AdmIcon name="bell" size={20} /><span><b>ما يصلني</b><small>أي الإشعارات تصلك، وعلى أي جهاز</small></span><i aria-hidden="true">‹</i></Link>
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  )
}

const REMINDERS: { key: 'remind_7d' | 'remind_3d' | 'remind_bus'; kind: ReminderKind; title: string; when: string }[] = [
  { key: 'remind_7d', kind: 'auto_7d', title: 'قبل السفر بأسبوع', when: 'بين 12 الظهر و9 مساءً، قبل موعد السفر بسبعة أيام' },
  { key: 'remind_3d', kind: 'auto_3d', title: 'قبل السفر بثلاثة أيام', when: 'بين 12 الظهر و9 مساءً، قبل موعد السفر بثلاثة أيام' },
  { key: 'remind_bus', kind: 'auto_bus', title: 'قبل تحرك الحافلة بساعتين', when: 'يوم السفر، لركاب كل حافلة لها موعد تحرك' },
]
const KIND_TITLE: Record<ReminderKind, string> = { auto_7d: 'قبل أسبوع', auto_3d: 'قبل 3 أيام', auto_bus: 'قبل الحافلة' }

/** ADR-013: switch each automatic reminder, see what it says, and what went out lately. */
function RemindersSection({ settings, sends }: { settings: Record<string, string>; sends: Awaited<ReturnType<typeof recentAutoSends>> }) {
  const sample = (kind: ReminderKind) => kind === 'auto_bus' ? busSoonText('ar', 1, '06:00') : countdownText('ar', kind === 'auto_7d' ? 7 : 3, { docs: true, pay: false })
  return (
    <Section title="التذكيرات التلقائية" hint="تصل المعتمرين الذين فعّلوا التذكيرات، كلٌّ بلغته وبما ينقص حجزه، مرة واحدة لكل حجز. لا يُكتب المبلغ في التذكير.">
      {REMINDERS.map((r) => {
        const isOn = settings[r.key] !== '0'
        const s = sample(r.kind)
        return (
          <div className="fx-list-item rem-item" key={r.key}>
            <span>
              <b>{r.title} · {isOn ? 'يعمل' : 'متوقف'}</b>
              <small>{r.when}</small>
              <small className="rem-sample">مثال: «{s.title}» {s.body}</small>
            </span>
            <form method="post" action="/admin/do/feature-remind">
              <input type="hidden" name="key" value={r.key} />
              <input type="hidden" name="on" value={isOn ? '0' : '1'} />
              <button type="submit" className={`fx-btn ${isOn ? '' : 'primary'}`}>{isOn ? 'إيقاف' : 'تشغيل'}</button>
            </form>
          </div>
        )
      })}
      <h3 className="rem-h">آخر ما أُرسل</h3>
      {sends.length === 0
        ? <p className="fx-note">لم يُرسل شيء بعد. أول تذكير يخرج قبل أقرب رحلة بأسبوع.</p>
        : <ul className="rem-log">{sends.map((x, i) => (
            <li key={i}><b>{KIND_TITLE[x.kind]}</b> · {x.trip_name} · وصل {x.sent}{x.failed ? `، تعذّر ${x.failed}` : ''} · <small>{qatarStamp(x.created_at)}</small></li>
          ))}</ul>}
      <p className="fx-note">تذكير ليلة السفر (8 مساءً) وطلب التقييم بعد الرجوع يعملان كما هما.</p>
    </Section>
  )
}

function FeaturesSection({ settings, sends }: { settings: Record<string, string>; sends: Awaited<ReturnType<typeof recentAutoSends>> }) {
  const f = features(settings)
  const back = '/admin/settings?s=features&done=feature'
  return (
    <>
      <RemindersSection settings={settings} sends={sends} />
      <Section title="مركز التأشيرات" hint="الجاهزون للتقديم، الطابور، المقدَّم والصادر. يمكن إيقافه مؤقتًا دون أن يُحذف شيء.">
        <div className="fx-list-item">
          <span><b>{f.visaCentre ? 'المركز مفعّل' : 'المركز متوقف'}</b><small>{f.visaCentre ? 'يظهر في القائمة للموظفين المخوَّلين.' : 'لا يظهر للموظفين حتى تفعّله.'}</small></span>
          <form method="post" action="/admin/do/feature-visa">
            <input type="hidden" name="on" value={f.visaCentre ? '0' : '1'} />
            <input type="hidden" name="back" value={back} />
            <button type="submit" className={`fx-btn ${f.visaCentre ? 'danger' : 'primary'}`}>{f.visaCentre ? 'إيقاف مؤقتًا' : 'تفعيل المركز'}</button>
          </form>
        </div>
        <p className="fx-note">الموصل (تعبئة بوابة التأشيرات من المتصفح): {f.connector ? 'مفعّل.' : 'متوقف، ويُفعَّل حين تُعرف البوابة الرسمية.'}</p>
      </Section>
      <div className="set-links">
        <Link href="/admin/referrals" className="set-link"><AdmIcon name="heart" size={20} /><span><b>ادعُ أهلك</b><small>خصم القريب ورصيد صاحب الدعوة</small></span><i aria-hidden="true">‹</i></Link>
        <Link href="/admin/messages" className="set-link"><AdmIcon name="chat" size={20} /><span><b>رسائل واتساب الجاهزة</b><small>صياغة الرسائل التي يرسلها الموظفون</small></span><i aria-hidden="true">‹</i></Link>
        <Link href="/admin/staff" className="set-link"><AdmIcon name="team" size={20} /><span><b>الموظفون</b><small>الحسابات والصلاحيات</small></span><i aria-hidden="true">‹</i></Link>
      </div>
    </>
  )
}
