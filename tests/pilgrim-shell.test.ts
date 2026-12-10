import { describe, expect, it } from 'vitest'
import { PILGRIM_TABS, activeTab, barRoute as keyRoute, hidesTabs } from '@/components/pilgrim/routes'
import { getT } from '@/i18n/server'

// The route table holds dictionary keys (ADR-011); read in Arabic, the words are what the shell always showed.
const ar = getT('ar')
const barRoute = (path: string, signedIn: boolean) => { const r = keyRoute(path, signedIn); return { ...r, title: ar(r.title) } }

describe('pilgrim shell routes', () => {
  it('has the four tabs in order', () => {
    expect(PILGRIM_TABS.map((t) => [ar(t.label), t.href])).toEqual([
      ['حجزي', '/portal'], ['حافظتي', '/portal/wallet'], ['الدليل', '/guide'], ['مساعدة', '/portal/help'],
    ])
  })

  it('lights the tab a screen belongs to', () => {
    expect(activeTab('/portal')).toBe('home')
    expect(activeTab('/portal/')).toBe('home')
    expect(activeTab('/portal/trip')).toBe('home')
    expect(activeTab('/pay')).toBe('home')
    expect(activeTab('/portal/wallet')).toBe('wallet')
    expect(activeTab('/portal/papers/statement')).toBe('wallet')
    expect(activeTab('/portal/receipts/abc')).toBe('wallet')
    expect(activeTab('/portal/help')).toBe('help')
    expect(activeTab('/portal/lost')).toBe('help')
    expect(activeTab('/guide')).toBe('guide')
    expect(activeTab('/guide/umrah')).toBe('guide')
    expect(activeTab('/i/AHMAD-YR')).toBeNull()
    expect(activeTab('/portalx')).toBeNull()
  })

  it('gives tab roots no back chevron and sub-screens their parent', () => {
    expect(barRoute('/portal', true)).toMatchObject({ title: 'سراج الحرمين', back: null, action: null })
    expect(barRoute('/portal/wallet', true)).toMatchObject({ title: 'سراج الحرمين', back: null })
    expect(barRoute('/portal/help', true).back).toBeNull()
    expect(barRoute('/portal/lost', true)).toMatchObject({ title: 'تُهت؟', back: '/portal/help' })
    expect(barRoute('/portal/trip', true)).toMatchObject({ title: 'برنامج الرحلة', back: '/portal' })
  })

  it('puts back and print on papers and receipts', () => {
    expect(barRoute('/portal/papers/confirmation', true)).toEqual({ title: 'تأكيد الحجز', back: '/portal/wallet#papers', action: 'print' })
    expect(barRoute('/portal/receipts/r1', true)).toMatchObject({ back: '/portal/wallet#papers', action: 'print' })
    expect(barRoute('/portal/refunds/f1', true)).toMatchObject({ title: 'إيصال استرداد', action: 'print' })
  })

  it('offers sign-in on public guide and pay, and sends pay back by session', () => {
    expect(barRoute('/guide', false).action).toBe('login')
    expect(barRoute('/guide', true).action).toBeNull()
    expect(barRoute('/pay', false)).toMatchObject({ back: '/', action: 'login' })
    expect(barRoute('/pay', true)).toMatchObject({ back: '/portal', action: null })
    expect(barRoute('/i/CODE', false)).toMatchObject({ title: 'دعوة خاصة', back: '/' })
  })

  it('gives every title and tab in English and Urdu too', () => {
    for (const lang of ['en', 'ur'] as const) {
      const t = getT(lang)
      expect(PILGRIM_TABS.map((tab) => t(tab.label)).every((s) => s && !s.startsWith('shell.'))).toBe(true)
      expect(t(keyRoute('/portal/lost', true).title)).not.toBe(ar('shell.titles.lost'))
    }
    expect(getT('en')(keyRoute('/portal/trip', true).title)).toBe('Trip schedule')
  })

  it('leaves the companion and dua reader immersive', () => {
    expect(barRoute('/guide/umrah', true).immersive).toBe(true)
    expect(barRoute('/guide/duas', false).immersive).toBe(true)
    expect(hidesTabs('/guide/umrah')).toBe(true)
    expect(hidesTabs('/guide')).toBe(false)
    expect(hidesTabs('/portal')).toBe(false)
  })
})
