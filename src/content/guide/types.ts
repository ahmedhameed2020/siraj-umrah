/**
 * «رفيق المعتمر»: the shape of the guide's content (ADR-014). One record is one idea, read by the app and by the PDFs.
 * A record never says whether it is approved: that is worked out in engine.ts from the ledger and the record's own
 * fingerprint, so changing a word sends it back to draft by itself.
 */
export type Nature = 'religious' | 'official' | 'practical'
/** What a ruling is, so that a sunnah is never read as an obligation. */
export type Ruling = 'pillar' | 'obligation' | 'sunnah' | 'prohibited' | 'permissible' | 'custom' | 'difference'
export type Kind = 'lesson' | 'dua' | 'mistake' | 'faq' | 'correction'
/** narrated: said here by the Prophet ﷺ. quran: an ayah used as a supplication. general: a sound dua, not tied to this place. */
export type DuaType = 'narrated' | 'quran' | 'general'
export type Route = 'makkah-first' | 'madinah-first' | 'air'
export type Edition = 'full' | 'brief'

export interface SourceRef { id: string; at?: string }

export interface GuideRecord {
  id: string
  chapter: number
  kind: Kind
  nature: Nature
  title: string
  body: string[]
  ruling?: Ruling
  men?: string
  women?: string
  /** Keys in data/texts.json: the words themselves are never typed in a record. */
  quran?: string[]
  hadith?: string[]
  /** mistake: what to do instead, and why. */
  correct?: string
  why?: string
  /** A recognised difference between scholars, said briefly. */
  difference?: string
  /** Something the reader must not rely on yet (say, a season's rules not published). Always shown, in every view and edition. */
  notice?: string
  sources: SourceRef[]
  dua?: { type: DuaType; category: string; when: string; repeat?: string }
  route?: Route
  /** In «المراجعة السريعة» as one line. */
  review?: string
  illustration?: string
  editions: Edition[]
  /** official: the day a person last saw it on an official page. Publishing stops 90 days after it. */
  officialSeen?: string
  /** correction: which published wording it replaces (a path in guide-content.ts) and with what. */
  replaces?: { path: string; was: string }
}

export interface Source {
  id: string
  title: string
  publisher: string
  url: string
  /** How it was checked: 'cut' quote cut from the edition by a script, 'read' the page was opened and read, 'owner' the project's owner opened it and vouches for it, null not yet. */
  check: { method: 'cut' | 'read' | 'owner'; on: string; note?: string } | null
}

export type Lang = 'ar' | 'en' | 'ur'
export type Role = 'sharia' | 'geography' | 'editor' | 'translation'
export interface Reviewer { id: string; name: string; roles: Role[]; credentials: string; addedOn: string; addedBy: string }
export type LedgerEvent =
  | { type: 'source-check'; item: string; lang: Lang; hash: string; at: string; by: string; note?: string }
  | { type: 'approve' | 'reject'; item: string; lang: Lang; hash: string; at: string; reviewer: string; role: Role; note?: string }
  | { type: 'withdraw'; item: string; lang: Lang; at: string; by: string; reason: string }
export interface Ledger { reviewers: Reviewer[]; events: LedgerEvent[] }
export interface HistoryEntry { item: string; lang: Lang; hash: string; on: string; by: string; content: unknown }
export type State = 'draft' | 'source-checked' | 'approved' | 'rejected' | 'withdrawn' | 'expired'

export interface Illustration { id: string; title: string; alt: string; svg: string; roles: Role[] }
export interface AudioTrack {
  id: string; record: string; lang: Lang; title: string
  voice: 'human' | 'synthetic' | 'quran'
  /** A file under /public is public: a track's file is added only together with its approval. */
  src: string; bytes: number; seconds: number; short: boolean
  licence: string
  /** Fingerprint of the text it reads. If the text changes, the recording is out of date and stops. */
  textHash: string
}
