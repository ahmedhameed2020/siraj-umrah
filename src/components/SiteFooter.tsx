import Link from 'next/link'
import { getTr } from '@/i18n/server'

const digits = (phone: string) => phone.replace(/\D/g, '')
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

/** The public site's footer, in the request's language. Staff-typed values (address, numbers) show as written. */
export async function SiteFooter({ settings }: { settings: Record<string, string> }) {
  const { t, fmt } = await getTr()
  const until = (iso: string) => fmt.date(iso, { month: 'long', year: 'numeric' })
  const phone = settings.phone ?? ''
  const license = real(settings.license_no)
  const others = [
    { label: t('shell.footer.officePhone'), value: settings.phone_3 },
    { label: t('shell.footer.mobile'), value: settings.phone_2 },
    { label: t('shell.footer.mobile'), value: settings.phone_4 },
  ].filter((p) => p.value)
  const year = new Date().getFullYear()
  return (
    <footer className="site-footer">
      <div className="wrap foot-grid">
        <section className="foot-brand">
          <Link href="/" className="foot-logo">
            <img src="/media/emblem.jpg" alt="" width={48} height={50} />
            <span>{t('common.brand.full')}</span>
          </Link>
          <p>{t('shell.footer.tagline')}</p>
          {license && (
            <div className="foot-license">
              <Icon d={ICONS.shield} />
              <div>
                <b>{t('shell.footer.licensed')}</b>
                <span>{t('shell.footer.licenseNo', { no: license })}{real(settings.license_until) ? ` · ${t('shell.footer.validUntil', { date: until(settings.license_until) })}` : ''}</span>
                {real(settings.verify_url) && <a href={settings.verify_url} target="_blank" rel="noopener noreferrer">{t('shell.footer.verify')} <Icon d={ICONS.out} /></a>}
              </div>
            </div>
          )}
        </section>

        <section>
          <h2>{t('shell.footer.contactHeading')}</h2>
          <a className="foot-phone" href={`tel:+${digits(phone)}`} dir="ltr">{phone}</a>
          <div className="foot-actions">
            <a className="foot-btn wa" href={`https://wa.me/${digits(phone)}`} target="_blank" rel="noopener noreferrer"><Icon d={ICONS.chat} />{t('shell.footer.whatsapp')}</a>
            <a className="foot-btn" href={`tel:+${digits(phone)}`}><Icon d={ICONS.phone} />{t('shell.footer.call')}</a>
          </div>
          {real(settings.whatsapp_channel) && (
            <a className="foot-btn channel" href={settings.whatsapp_channel} target="_blank" rel="noopener noreferrer"><Icon d={ICONS.bell} />{t('shell.footer.channel')}<small>{t('shell.footer.channelHint')}</small></a>
          )}
          <ul className="foot-list">
            {others.map((p) => <li key={p.value}><span>{p.label}</span><a href={`tel:+${digits(p.value)}`} dir="ltr">{p.value}</a></li>)}
            {real(settings.email) && <li><span>{t('shell.footer.email')}</span><a href={`mailto:${settings.email}`} dir="ltr">{settings.email}</a></li>}
          </ul>
        </section>

        <section>
          <h2>{t('shell.footer.officeHeading')}</h2>
          <p className="foot-addr"><Icon d={ICONS.pin} /><span>{real(settings.office_address)}{real(settings.address_national) && <small>{t('shell.footer.nationalAddress', { value: settings.address_national })}</small>}</span></p>
          {real(settings.map_url) && <a className="foot-btn" href={settings.map_url} target="_blank" rel="noopener noreferrer"><Icon d={ICONS.pin} />{t('shell.footer.openMap')}</a>}
        </section>

        <nav aria-label={t('shell.footer.linksHeading')}>
          <h2>{t('shell.footer.linksHeading')}</h2>
          <ul className="foot-links">
            <li><Link href="/#trips">{t('shell.footer.upcoming')}</Link></li>
            <li><Link href="/register">{t('shell.footer.register')}</Link></li>
            <li><Link href="/login">{t('shell.footer.myBooking')}</Link></li>
            <li><Link href="/pay">{t('shell.footer.howToPay')}</Link></li>
          </ul>
        </nav>
      </div>
      <div className="foot-bar">
        <div className="wrap">
          <span>{t('shell.footer.rights', { year: String(year) })}</span>
          {license && <span>{t('shell.footer.licenseLine', { no: license })}</span>}
        </div>
      </div>
    </footer>
  )
}
