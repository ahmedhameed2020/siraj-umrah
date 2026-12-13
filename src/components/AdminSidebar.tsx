'use client'

import Link from 'next/link'
import { StaffLogout } from './StaffLogout'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { AdmIcon, type IconName } from './AdmIcon'
import { AdminCommands, type CommandPage } from './AdminCommands'

interface Item { href: string; label: string; icon: IconName; badge?: number; hot?: boolean; match: (path: string, view: string | null) => boolean }

/**
 * The staff panel's side navigation: always open on a wide screen, a drawer from the right on a phone.
 * The phone's menu button (in the title bar) opens it with an `adm:menu` event.
 */
export function AdminSidebar({ name, roleName, admin, unread, lost = 0, visa, crm = false, logo = '/icons/icon-192.png' }: { name: string; roleName: string; admin: boolean; unread: number; lost?: number; visa: boolean; crm?: boolean; logo?: string }) {
  const path = usePathname()
  const view = useSearchParams().get('view')
  const [open, setOpen] = useState(false)

  useEffect(() => { setOpen(false) }, [path, view])
  useEffect(() => {
    const toggle = () => setOpen((o) => !o)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('adm:menu', toggle)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('adm:menu', toggle); window.removeEventListener('keydown', onKey) }
  }, [])
  useEffect(() => { document.documentElement.classList.toggle('adm-drawer', open) }, [open])
  // On a phone the closed drawer is off screen: its links must not take keyboard focus until it opens.
  const [wide, setWide] = useState(true)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)')
    const sync = () => setWide(mq.matches)
    sync(); mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  const today: Item = { href: '/admin', label: 'اليوم', icon: 'today', match: (p) => p === '/admin' || p.startsWith('/admin/today') }
  const alertsOn = path.startsWith('/admin/notifications')
  const settingsOn = path.startsWith('/admin/settings')
  // Three workspaces, each a short list. A workspace with nothing in it for this role is not offered.
  type Space = { key: string; title: string; items: Item[] }
  const all: Space[] = [
    { key: 'ops', title: 'التشغيل', items: [
      today,
      { href: '/admin/lost', label: 'بلاغات التائهين', icon: 'pin', badge: lost, hot: true, match: (p) => p.startsWith('/admin/lost') },
      { href: '/admin/bookings', label: 'المسجلون', icon: 'people', match: (p, v) => (p.startsWith('/admin/bookings') && v !== 'pipeline') || p.startsWith('/admin/pilgrims') || p.startsWith('/admin/receipts') || p.startsWith('/admin/search') || p.startsWith('/admin/remind') },
      { href: '/admin/bookings?view=pipeline', label: 'مسار المعتمرين', icon: 'route', match: (p, v) => p === '/admin/bookings' && v === 'pipeline' },
      ...(visa ? [{ href: '/admin/visa', label: 'مركز التأشيرات', icon: 'passport', match: (p: string) => p.startsWith('/admin/visa') || p.startsWith('/admin/passports') } as Item] : []),
      { href: '/admin/rooms', label: 'التسكين والحافلات', icon: 'bed', match: (p) => p.startsWith('/admin/rooms') },
      { href: '/admin/boarding', label: 'تحضير الركاب', icon: 'scan', match: (p) => p.startsWith('/admin/boarding') },
      { href: '/admin/push', label: 'تنبيهات المعتمرين', icon: 'mobile', match: (p) => p.startsWith('/admin/push') },
    ] },
    { key: 'growth', title: 'التسويق', items: crm ? [
      { href: '/admin/customers', label: 'العملاء', icon: 'phone', match: (p: string) => p.startsWith('/admin/customers') },
      { href: '/admin/ads', label: 'الإعلانات', icon: 'megaphone', match: (p) => p.startsWith('/admin/ads') },
      ...(admin ? [{ href: '/admin/discounts', label: 'الخصومات', icon: 'tag', match: (p: string) => p.startsWith('/admin/discounts') } as Item] : []),
      { href: '/admin/referrals', label: 'ادعُ أهلك', icon: 'heart', match: (p: string) => p.startsWith('/admin/referrals') },
      { href: '/admin/quotes', label: 'كلام المعتمرين', icon: 'quote', match: (p: string) => p.startsWith('/admin/quotes') },
    ] : [] },
    { key: 'admin', title: 'الإدارة', items: admin ? [
      { href: '/admin/trips', label: 'الرحلات', icon: 'trips', match: (p: string) => p.startsWith('/admin/trips') },
      { href: '/admin/numbers', label: 'الأرقام', icon: 'pay', match: (p: string) => p.startsWith('/admin/numbers') },
      { href: '/admin/staff', label: 'الموظفون', icon: 'team', match: (p: string) => p.startsWith('/admin/staff') },
      { href: '/admin/messages', label: 'رسائل واتساب', icon: 'chat', match: (p: string) => p.startsWith('/admin/messages') },
      { href: '/admin/extensions', label: 'إضافات كروم', icon: 'download', match: (p: string) => p.startsWith('/admin/extensions') },
    ] : [] },
  ]
  const spaces = all.filter((w) => w.items.length)
  // Supervisors (and staff without marketing) see the ads page in the operations list instead.
  if (!crm) spaces[0].items.push({ href: '/admin/ads', label: 'الإعلانات', icon: 'megaphone', match: (p) => p.startsWith('/admin/ads') })

  // The workspace follows the page; a tab press shows another list without leaving the page.
  const here = (settingsOn && spaces.some((w) => w.key === 'admin') ? 'admin' : undefined) ?? spaces.find((w) => w.items.some((i) => i.match(path, view)))?.key ?? spaces[0].key
  const [space, setSpace] = useState(here)
  useEffect(() => { setSpace(here) }, [here])
  const shown = spaces.find((w) => w.key === space) ?? spaces[0]

  // The keyboard layer's pages: every link this person has, with a «G then key» for the busiest ones.
  const KEYS: Record<string, string> = { '/admin': 't', '/admin/bookings': 'b', '/admin/rooms': 'r', '/admin/visa': 'v', '/admin/settings': 's' }
  const pages: CommandPage[] = [
    ...spaces.flatMap((w) => w.items).map((i) => ({ href: i.href, label: i.label, icon: i.icon, key: KEYS[i.href] })),
    { href: '/admin/notifications', label: 'الإشعارات', icon: 'bell' },
    { href: '/admin/settings', label: 'الإعدادات', icon: 'gear', key: 's' },
  ]

  const link = (i: Item) => {
    const on = i.match(path, view)
    return (
      <Link key={i.href} href={i.href} className={on ? 'on' : undefined} aria-current={on ? 'page' : undefined}>
        <AdmIcon name={i.icon} size={20} />
        <span>{i.label}</span>
        {!!i.badge && <b className={i.hot ? 'hot' : undefined}>{i.badge}</b>}
      </Link>
    )
  }

  return (
    <>
      <AdminCommands pages={pages} canBook={crm} />
      <div className="adm-scrim" onClick={() => setOpen(false)} aria-hidden="true" />
      <aside className={`adm-side${open ? ' open' : ''}`} aria-label="أقسام اللوحة" inert={!wide && !open}>
        <div className="adm-side-head">
          <img src={logo} alt="" width={38} height={38} />
          <div><b>سراج الحرمين</b><small>لوحة الإدارة</small></div>
          <button type="button" className="adm-side-close" onClick={() => setOpen(false)} aria-label="إغلاق القائمة"><AdmIcon name="close" size={20} /></button>
        </div>
        <form className="adm-side-search" action="/admin/search" role="search">
          <AdmIcon name="search" size={18} />
          <input type="search" name="q" placeholder="بحث في كل الرحلات" aria-label="بحث في كل الرحلات" enterKeyHint="search"
            onFocus={(e) => { e.currentTarget.blur(); setOpen(false); window.dispatchEvent(new Event('adm:search')) }} />
          <kbd className="adm-side-kbd" aria-hidden="true">Ctrl K</kbd>
        </form>
        {spaces.length > 1 && (
          <div className="adm-side-tabs" role="tablist" aria-label="مساحة العمل" style={{ gridTemplateColumns: `repeat(${spaces.length}, 1fr)` }}>
            {spaces.map((w) => (
              <button key={w.key} type="button" role="tab" aria-selected={w.key === shown.key} aria-controls="adm-space" onClick={() => setSpace(w.key)}>{w.title}</button>
            ))}
          </div>
        )}
        <nav id="adm-space" aria-label={shown.title}>{shown.items.map(link)}</nav>
        <div className="adm-side-foot">
          <Link href="/admin/settings?s=account" className="adm-side-who" title="حسابي">
            <span className="avatar" aria-hidden="true">{name.trim().charAt(0)}</span>
            <div><b>{name}</b><small>{roleName}</small></div>
          </Link>
          <Link href="/admin/notifications" className={`adm-side-bell${alertsOn ? ' on' : ''}`} aria-current={alertsOn ? 'page' : undefined} aria-label={unread ? `الإشعارات: ${unread} بانتظارك` : 'الإشعارات'} title="الإشعارات"><AdmIcon name="bell" size={19} />{unread > 0 && <b>{unread > 99 ? '99+' : unread}</b>}</Link>
          <Link href="/admin/settings" className={settingsOn ? 'on' : undefined} aria-current={settingsOn ? 'page' : undefined} aria-label="الإعدادات" title="الإعدادات"><AdmIcon name="gear" size={19} /></Link>
          <StaffLogout label="تسجيل الخروج"><AdmIcon name="logout" size={19} /></StaffLogout>
        </div>
      </aside>
    </>
  )
}
