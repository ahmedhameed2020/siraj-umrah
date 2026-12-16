/**
 * Which app bar and which tab each pilgrim screen gets (ADR-010). Pure, so the shell components and
 * tests share one table. Words are dictionary keys (ADR-011): the components turn them into text with `t()`.
 */
import type { TextKey } from '@/i18n/t'

export type TabKey = 'home' | 'wallet' | 'guide' | 'help'

export interface PilgrimTab { key: TabKey; href: string; label: TextKey; icon: string }

export const PILGRIM_TABS: PilgrimTab[] = [
  { key: 'home', href: '/portal', label: 'shell.tabs.home', icon: 'M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5M10 20v-5h4v5' },
  { key: 'wallet', href: '/portal/wallet', label: 'shell.tabs.wallet', icon: 'M4 7.5h16v11.5H4zM4 7.5 16 4v3.5M15.5 13.2h1.2M4 11h16' },
  { key: 'guide', href: '/guide', label: 'shell.tabs.guide', icon: 'M4 5.5c3-1.5 5.5-1 8 1 2.5-2 5-2.5 8-1V19c-3-1.5-5.5-1-8 1-2.5-2-5-2.5-8-1zM12 6.5V20' },
  { key: 'help', href: '/portal/help', label: 'shell.tabs.help', icon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.8M12 17h.01' },
]

export type BarAction = 'print' | 'login' | null

export interface BarRoute {
  /** Centred title (a dictionary key). */
  title: TextKey
  /** Where the back chevron goes; null on tab roots. */
  back: string | null
  /** The single trailing action. */
  action: BarAction
  /** The screen draws its own top bar (immersive companion, dua reader): no app bar, no tabs. */
  immersive?: boolean
}

const TITLES: [RegExp, TextKey][] = [
  [/^\/portal\/wallet/, 'shell.titles.wallet'],
  [/^\/portal\/help/, 'shell.titles.help'],
  [/^\/portal\/lost/, 'shell.titles.lost'],
  [/^\/portal\/trip/, 'shell.titles.trip'],
  [/^\/portal\/papers\/confirmation/, 'shell.titles.confirmation'],
  [/^\/portal\/papers\/statement/, 'shell.titles.statement'],
  [/^\/portal\/papers\/originals/, 'shell.titles.originals'],
  [/^\/portal\/papers/, 'shell.titles.papers'],
  [/^\/portal\/receipts/, 'shell.titles.receipt'],
  [/^\/portal\/refunds/, 'shell.titles.refund'],
  [/^\/portal/, 'shell.titles.portal'],
  [/^\/guide/, 'shell.titles.guide'],
  [/^\/pay/, 'shell.titles.pay'],
  [/^\/i\//, 'shell.titles.invite'],
]

const BRAND: TextKey = 'common.brand.short'
const IMMERSIVE = /^\/guide\/(umrah|duas|learn)(\/|$)/
const PAPERS = /^\/portal\/(papers|receipts|refunds)(\/|$)/
const ROOTS = new Set(['/portal', '/portal/wallet', '/portal/help', '/guide'])

export function barRoute(path: string, signedIn: boolean): BarRoute {
  const p = path.replace(/\/+$/, '') || '/'
  const title = TITLES.find(([re]) => re.test(p))?.[1] ?? BRAND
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
