/**
 * Which app bar and which tab each pilgrim screen gets (ADR-010). Pure, so the shell components and
 * tests share one table. Strings live here, one place, ready for Phase 2 (English/Urdu).
 */

export type TabKey = 'home' | 'wallet' | 'guide' | 'help'

export interface PilgrimTab { key: TabKey; href: string; label: string; icon: string }

export const PILGRIM_TABS: PilgrimTab[] = [
  { key: 'home', href: '/portal', label: 'حجزي', icon: 'M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5M10 20v-5h4v5' },
  { key: 'wallet', href: '/portal/wallet', label: 'حافظتي', icon: 'M4 7.5h16v11.5H4zM4 7.5 16 4v3.5M15.5 13.2h1.2M4 11h16' },
  { key: 'guide', href: '/guide', label: 'الدليل', icon: 'M4 5.5c3-1.5 5.5-1 8 1 2.5-2 5-2.5 8-1V19c-3-1.5-5.5-1-8 1-2.5-2-5-2.5-8-1zM12 6.5V20' },
  { key: 'help', href: '/portal/help', label: 'مساعدة', icon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.8M12 17h.01' },
]

export type BarAction = 'print' | 'login' | null

export interface BarRoute {
  /** Centred title. */
  title: string
  /** Where the back chevron goes; null on tab roots. */
  back: string | null
  /** The single trailing action. */
  action: BarAction
  /** The screen draws its own top bar (immersive companion, dua reader): no app bar, no tabs. */
  immersive?: boolean
}

const TITLES: [RegExp, string][] = [
  [/^\/portal\/wallet/, 'حافظتي'],
  [/^\/portal\/help/, 'مساعدة'],
  [/^\/portal\/lost/, 'تُهت؟'],
  [/^\/portal\/trip/, 'برنامج الرحلة'],
  [/^\/portal\/papers\/confirmation/, 'تأكيد الحجز'],
  [/^\/portal\/papers\/statement/, 'كشف الحساب'],
  [/^\/portal\/papers\/originals/, 'إيصال المستندات'],
  [/^\/portal\/papers/, 'أوراقي'],
  [/^\/portal\/receipts/, 'إيصال استلام'],
  [/^\/portal\/refunds/, 'إيصال استرداد'],
  [/^\/portal/, 'حجزي'],
  [/^\/guide/, 'دليل المعتمر'],
  [/^\/pay/, 'الدفع'],
  [/^\/i\//, 'دعوة خاصة'],
]

const BRAND = 'سراج الحرمين'
const IMMERSIVE = /^\/guide\/(umrah|duas)(\/|$)/
const PAPERS = /^\/portal\/(papers|receipts|refunds)(\/|$)/
const ROOTS = new Set(['/portal', '/portal/wallet', '/portal/help', '/guide'])

export function barRoute(path: string, signedIn: boolean): BarRoute {
  const p = path.replace(/\/+$/, '') || '/'
  const title = TITLES.find(([re]) => re.test(p))?.[1] ?? 'سراج الحرمين'
  if (IMMERSIVE.test(p)) return { title, back: null, action: null, immersive: true }
  if (PAPERS.test(p)) return { title, back: '/portal/wallet#papers', action: 'print' }
  // A tab's own page opens with a large title, as native apps do; the bar then carries the campaign name, not the same word twice.
  if (ROOTS.has(p)) return { title: BRAND, back: null, action: signedIn || p !== '/guide' ? null : 'login' }
  if (p.startsWith('/portal/lost')) return { title, back: '/portal/help', action: null }
  if (p.startsWith('/portal')) return { title, back: '/portal', action: null }
  if (p.startsWith('/pay')) return { title, back: signedIn ? '/portal' : '/', action: signedIn ? null : 'login' }
  return { title, back: '/', action: null }
}

/** The tab a screen belongs to, or null when none should light up. */
export function activeTab(path: string): TabKey | null {
  const p = path.replace(/\/+$/, '') || '/'
  if (p.startsWith('/guide')) return 'guide'
  if (/^\/portal\/(help|lost)(\/|$)/.test(p)) return 'help'
  if (/^\/portal\/(wallet|papers|receipts|refunds|documents)(\/|$)/.test(p)) return 'wallet'
  if (/^\/(portal|pay)(\/|$)/.test(p)) return 'home'
  return null
}

/** Screens that never show the pilgrim tabs even when signed in. */
export function hidesTabs(path: string): boolean {
  return IMMERSIVE.test(path)
}
