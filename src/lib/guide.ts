import { applyCorrections, correctionsFor } from '@/content/guide/engine'
import source from '@/data/quran-guide.json'
import type { Locale } from '@/i18n/config'
import { GUIDE_CONTENT } from '@/i18n/dict/guide-content'

/**
 * Content of the pilgrim guide (/guide), in two layers (ADR-011):
 *
 *  - here, what is the same in every language: the order of the steps, which ayah or dua goes with which step,
 *    checklist ids (saved on the phone — never rename them), app links, phone numbers, and the Arabic words of
 *    every dua (never translated) with their transliteration;
 *  - in src/i18n/dict/{ar,en,ur}/guide-content.ts, the words around them, one typed file per language
 *    (`GuideContent`), so the campaign's sheikh and the translators can review each language as a whole.
 *
 * Quran text is never typed anywhere: quranExcerpt() cuts whole words from the stored Tanzil Uthmani ayah in
 * src/data/quran-guide.json, and it is shown in Arabic in every language.
 */

// ─────────────────────────── Quran ───────────────────────────

export type QuranKey = 'maqam' | 'safa' | 'rabbana'
export type Quran = { text: string; ref: string }

/** The excerpt in Arabic (every language) and its reference in the reader's language: «البقرة: ١٢٥» / «Al-Baqarah 2:125». */
export function quranExcerpt(key: string, locale: Locale = 'ar'): Quran {
  const e = source.excerpts.find((x) => x.key === key)
  if (!e) throw new Error(`No Quran excerpt "${key}"`)
  const text = e.ayahText.split(' ').slice(e.from, e.to + 1).join(' ')
  const surah = GUIDE_CONTENT[locale].surah
  const ref = locale === 'ar' ? `${surah}: ${e.ayah.toLocaleString('ar-EG')}` : locale === 'en' ? `${surah} ${e.surah}:${e.ayah}` : `${surah}: ${e.ayah}`
  return { text, ref }
}

// ─────────────────────────── Duas ───────────────────────────

export const DUA_KEYS = ['talbiyah', 'enter', 'exit', 'stone', 'safa-start', 'safa'] as const
export type DuaKey = (typeof DUA_KEYS)[number]

/** The words of each dua, exactly as narrated, in Arabic. Shown as they are in every language (lang="ar" dir="rtl"). */
export const DUA_TEXT: Record<DuaKey, string> = {
  talbiyah: 'لبيك اللهم لبيك، لبيك لا شريك لك لبيك، إن الحمد والنعمة لك والملك، لا شريك لك',
  enter: 'اللهم افتح لي أبواب رحمتك',
  exit: 'اللهم إني أسألك من فضلك',
  stone: 'الله أكبر',
  'safa-start': 'أبدأ بما بدأ الله به',
  safa: 'لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير، لا إله إلا الله وحده، أنجز وعده، ونصر عبده، وهزم الأحزاب وحده',
}

/**
 * How each dua sounds, in English letters (simplified academic style, no diacritics), shown under the Arabic on
 * English and Urdu pages. Phase 3: to be checked by the campaign's sheikh with the meanings.
 */
export const DUA_TRANSLIT: Record<DuaKey, string> = {
  talbiyah: "Labbayka Allahumma labbayk, labbayka la sharika laka labbayk, inna al-hamda wan-ni'mata laka wal-mulk, la sharika lak",
  enter: 'Allahumma-ftah li abwaba rahmatik',
  exit: "Allahumma inni as'aluka min fadlik",
  stone: 'Allahu akbar',
  'safa-start': "Abda'u bima bada'a Allahu bih",
  safa: "La ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamdu wa huwa 'ala kulli shay'in qadir. La ilaha illallahu wahdah, anjaza wa'dah, wa nasara 'abdah, wa hazamal-ahzaba wahdah",
}

/** A dua as a page shows it: the Arabic words, when to say it and its source (translated), and for en/ur the transliteration and meaning. */
export type Dua = { key: DuaKey; when: string; text: string; source: string; translit?: string; meaning?: string }

// ─────────────────────────── Steps ───────────────────────────

export const STEP_IDS = ['ihram', 'talbiyah', 'tawaf', 'rakatain', 'zamzam', 'sai', 'halq'] as const
export type StepId = (typeof STEP_IDS)[number]
/** The ayah and dua that go with a step, the same in every language. */
const STEP_REFS: Partial<Record<StepId, { quran?: QuranKey; say?: DuaKey }>> = {
  talbiyah: { say: 'talbiyah' },
  tawaf: { quran: 'rabbana' },
  rakatain: { quran: 'maqam' },
  sai: { quran: 'safa', say: 'safa' },
}
export type Step = { id: StepId; title: string; body: string[]; quran?: QuranKey; say?: DuaKey }

// ─────────────────────────── Checklist ───────────────────────────

/** Packing list: groups and item ids. The ids are the keys of the ticks saved on the phone (localStorage): never rename. */
export const CHECKLIST_IDS = {
  papers: ['passport', 'qid', 'visa', 'nusuk', 'contact'],
  clothes: ['ihram', 'sandals', 'belt', 'clothes'],
  health: ['meds', 'umbrella', 'unscented', 'charger', 'bag'],
} as const
export type ChecklistGroupId = keyof typeof CHECKLIST_IDS
export type ChecklistItemId = (typeof CHECKLIST_IDS)[ChecklistGroupId][number]
export type ChecklistGroup = { title: string; items: { id: ChecklistItemId; label: string }[] }

// ─────────────────────────── Apps and numbers ───────────────────────────

export type Store = 'appStore' | 'googlePlay'
export const APP_IDS = ['nusuk', 'tawakkalna', 'train', 'mutawwif', 'asefny'] as const
export type AppId = (typeof APP_IDS)[number]
const APP_LINKS: Record<AppId, { official: boolean; links: { store: Store; href: string }[] }> = {
  nusuk: {
    official: true,
    links: [
      { store: 'appStore', href: 'https://apps.apple.com/sa/app/id6469515422' },
      { store: 'googlePlay', href: 'https://play.google.com/store/search?q=Nusuk&c=apps' },
    ],
  },
  tawakkalna: { official: true, links: [{ store: 'googlePlay', href: 'https://play.google.com/store/search?q=Tawakkalna&c=apps' }] },
  train: { official: true, links: [{ store: 'googlePlay', href: 'https://play.google.com/store/search?q=Haramain%20Train&c=apps' }] },
  mutawwif: {
    official: false,
    links: [
      { store: 'appStore', href: 'https://apps.apple.com/sa/app/id547963253' },
      { store: 'googlePlay', href: 'https://play.google.com/store/search?q=%D8%A7%D9%84%D9%85%D8%B7%D9%88%D9%81&c=apps' },
    ],
  },
  asefny: { official: true, links: [{ store: 'googlePlay', href: 'https://play.google.com/store/search?q=Asefny&c=apps' }] },
}
/** The store-link label is a UI word (dict `guide.apps.<store>`), so links carry the store, not its name. */
export type App = { id: AppId; name: string; what: string; official: boolean; links: { store: Store; href: string }[] }

export const NUMBER_IDS = ['emergency', 'ambulance', 'police', 'civilDefence', 'health', 'highway', 'traffic', 'nusukIn', 'nusukOut'] as const
export type NumberId = (typeof NUMBER_IDS)[number]
const NUMBER_VALUES: Record<NumberId, string> = { emergency: '911', ambulance: '997', police: '999', civilDefence: '998', health: '937', highway: '996', traffic: '993', nusukIn: '1966', nusukOut: '+966920002814' }

// ─────────────────────────── The Umrah companion ───────────────────────────

/** Words shown by the Umrah companion (/guide/umrah), one block per stage (see src/lib/companion.ts STAGES). */
export interface CompanionText {
  start: { title: string; lead: string; notes: string[]; action: string }
  ihram: { title: string; notes: string[]; action: string }
  talbiyah: { title: string; notes: string[]; action: string }
  tawaf: { title: string; atStone: string; betweenCorners: string; menFirst: string; idtiba: string; free: string; action: string }
  rakatain: { title: string; notes: string[]; action: string }
  zamzam: { title: string; notes: string[]; action: string }
  sai: { title: string; first: string; onHill: string; green: string; action: string }
  halq: { title: string; notes: string[]; action: string }
  done: { title: string; lead: string; action: string }
}
export const COMPANION_QURAN: QuranKey[] = ['rabbana', 'maqam', 'safa']

// ─────────────────────────── One language's words ───────────────────────────

/**
 * Everything the guide says in one language. Arabic is the source; English and Urdu translate it faithfully
 * (no new rulings) and add `meaning` to every dua. Lists (forbidden, mistakes, notes) keep the Arabic order and length.
 */
export interface GuideContent {
  /** The surah's name in Quran references («البقرة»). */
  surah: string
  steps: Record<StepId, { title: string; body: string[] }>
  duas: Record<DuaKey, { when: string; source: string; meaning?: string }>
  forbidden: string[]
  mistakes: string[]
  checklist: { groups: Record<ChecklistGroupId, string>; items: Record<ChecklistItemId, string> }
  apps: Record<AppId, { name: string; what: string }>
  numbers: Record<NumberId, string>
  companion: CompanionText
}
/** English and Urdu must give the meaning of every dua. */
export type TranslatedGuideContent = GuideContent & { duas: Record<DuaKey, { when: string; source: string; meaning: string }> }

/** The guide, resolved for one language: lists in display order, ready to hand to pages and client components. */
export function guideFor(locale: Locale) {
  // Arabic corrections take effect one by one, each only once a scholar approved it (ADR-014).
  const c = locale === 'ar' ? applyCorrections(GUIDE_CONTENT.ar, correctionsFor()) : GUIDE_CONTENT[locale]
  const duas: Dua[] = DUA_KEYS.map((key) => ({
    key,
    text: DUA_TEXT[key],
    when: c.duas[key].when,
    source: c.duas[key].source,
    // Arabic readers read the words themselves; transliteration and meaning are for the other languages.
    ...(locale === 'ar' ? {} : { translit: DUA_TRANSLIT[key], meaning: c.duas[key].meaning }),
  }))
  const steps: Step[] = STEP_IDS.map((id) => ({ id, ...c.steps[id], ...STEP_REFS[id] }))
  const checklist: ChecklistGroup[] = (Object.keys(CHECKLIST_IDS) as ChecklistGroupId[]).map((g) => ({
    title: c.checklist.groups[g],
    items: CHECKLIST_IDS[g].map((id) => ({ id, label: c.checklist.items[id] })),
  }))
  const apps: App[] = APP_IDS.map((id) => ({ id, ...c.apps[id], ...APP_LINKS[id] }))
  const numbers = NUMBER_IDS.map((id) => ({ id, label: c.numbers[id], number: NUMBER_VALUES[id] }))
  return { steps, duas, forbidden: c.forbidden, mistakes: c.mistakes, checklist, apps, numbers, companion: c.companion }
}
export type Guide = ReturnType<typeof guideFor>
