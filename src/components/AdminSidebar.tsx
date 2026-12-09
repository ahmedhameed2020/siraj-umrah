'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { AdmIcon, type IconName } from './AdmIcon'

interface Item { href: string; label: string; icon: IconName; badge?: number; match: (path: string, view: string | null) => boolean }

/**
 * The staff panel's side navigation: always open on a wide screen, a drawer from the right on a phone.
 * The phone's menu button (in the title bar) opens it with an `adm:menu` event.
 */
export function AdminSidebar({ name, roleName, admin, unread, visa, crm = false }: { name: string; roleName: string; admin: boolean; unread: number; visa: boolean; crm?: boolean }) {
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

  const daily: Item[] = [
    { href: '/admin', label: 'اليوم', icon: 'today', match: (p) => p === '/admin' || p.startsWith('/admin/today') },
    { href: '/admin/bookings', label: 'المسجلون', icon: 'people', match: (p, v) => (p.startsWith('/admin/bookings') && v !== 'pipeline') || p.startsWith('/admin/pilgrims') || p.startsWith('/admin/receipts') || p.startsWith('/admin/search') || p.startsWith('/admin/remind') },
    { href: '/admin/bookings?view=pipeline', label: 'مسار المعتمرين', icon: 'route', match: (p, v) => p === '/admin/bookings' && v === 'pipeline' },
    ...(visa ? [{ href: '/admin/visa', label: 'مركز التأشيرات', icon: 'passport', match: (p: string) => p.startsWith('/admin/visa') || p.startsWith('/admin/passports') } as Item] : []),
    { href: '/admin/rooms', label: 'التسكين والحافلات', icon: 'bed', match: (p) => p.startsWith('/admin/rooms') },
    { href: '/admin/boarding', label: 'تحضير الركاب', icon: 'scan', match: (p) => p.startsWith('/admin/boarding') },
  ]
  const manage: Item[] = [
    ...(admin ? [{ href: '/admin/trips', label: 'الرحلات', icon: 'trips', match: (p: string) => p.startsWith('/admin/trips') } as Item] : []),
    ...(crm ? [
      { href: '/admin/customers', label: 'العملاء', icon: 'phone', match: (p: string) => p.startsWith('/admin/customers') } as Item,
      { href: '/admin/referrals', label: 'ادعُ أهلك', icon: 'team', match: (p: string) => p.startsWith('/admin/referrals') } as Item,
    ] : []),
    { href: '/admin/ads', label: 'الإعلانات', icon: 'megaphone', match: (p) => p.startsWith('/admin/ads') },
    { href: '/admin/push', label: 'تنبيهات المعتمرين', icon: 'bell', match: (p) => p.startsWith('/admin/push') },
    { href: '/admin/notifications', label: 'الإشعارات', icon: 'bell', badge: unread, match: (p) => p.startsWith('/admin/notifications') },
    ...(admin ? [
      { href: '/admin/discounts', label: 'الخصومات', icon: 'money', match: (p: string) => p.startsWith('/admin/discounts') } as Item,
      { href: '/admin/messages', label: 'رسائل واتساب', icon: 'chat', match: (p: string) => p.startsWith('/admin/messages') } as Item,
      { href: '/admin/staff', label: 'الموظفون', icon: 'team', match: (p: string) => p.startsWith('/admin/staff') } as Item,
      { href: '/admin/office', label: 'التوقيع والختم', icon: 'edit', match: (p: string) => p.startsWith('/admin/office') } as Item,
    ] : []),
  ]
  const list = (items: Item[]) => items.map((i) => {
    const on = i.match(path, view)
    return (
      <Link key={i.href} href={i.href} className={on ? 'on' : undefined} aria-current={on ? 'page' : undefined}>
        <AdmIcon name={i.icon} size={20} />
        <span>{i.label}</span>
        {!!i.badge && <b>{i.badge}</b>}
      </Link>
    )
  })

  return (
    <>
      <div className="adm-scrim" onClick={() => setOpen(false)} aria-hidden="true" />
      <aside className={`adm-side${open ? ' open' : ''}`} aria-label="أقسام اللوحة" inert={!wide && !open}>
        <div className="adm-side-head">
          <img src="/icons/icon-192.png" alt="" width={38} height={38} />
          <div><b>سراج الحرمين</b><small>لوحة الإدارة</small></div>
          <button type="button" className="adm-side-close" onClick={() => setOpen(false)} aria-label="إغلاق القائمة"><AdmIcon name="close" size={20} /></button>
        </div>
        <form className="adm-side-search" action="/admin/search" role="search">
          <AdmIcon name="search" size={18} />
          <input type="search" name="q" placeholder="بحث في كل الرحلات" aria-label="بحث في كل الرحلات" enterKeyHint="search" />
        </form>
        <nav>
          <small>العمل اليومي</small>
          {list(daily)}
          <small>الإدارة</small>
          {list(manage)}
        </nav>
        <div className="adm-side-foot">
          <span className="avatar" aria-hidden="true">{name.trim().charAt(0)}</span>
          <div><b>{name}</b><small>{roleName}</small></div>
          <Link href="/admin/password" aria-label="تغيير كلمة المرور" title="تغيير كلمة المرور"><AdmIcon name="key" size={19} /></Link>
          <form method="post" action="/admin/do/logout"><button type="submit" aria-label="تسجيل الخروج" title="تسجيل الخروج"><AdmIcon name="logout" size={19} /></button></form>
        </div>
      </aside>
    </>
  )
}
