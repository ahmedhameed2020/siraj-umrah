import { Fragment, type CSSProperties, type ReactNode } from 'react'
import type { Dua, Quran } from '@/lib/guide'

/**
 * A translated sentence with elements inside it: `rich(t('guide.trip.signIn'), { link: <Link …/> })` puts the link
 * where the sentence says «{link}», so each language keeps its own word order. Names not given stay as written.
 * Works in server and client components (no hooks).
 */
export function rich(text: string, parts: Record<string, ReactNode>): ReactNode {
  return text.split(/(\{\w+\})/).map((piece, i) => {
    const name = /^\{(\w+)\}$/.exec(piece)?.[1]
    return <Fragment key={i}>{name && name in parts ? parts[name] : piece}</Fragment>
  })
}

/**
 * The Arabic words of a dua, exactly as narrated, in every language: always lang="ar" dir="rtl" in its own font,
 * so an English or Urdu page never restyles or reorders it.
 */
export function DuaArabic({ text, as: Tag = 'p', className, style }: { text: string; as?: 'p' | 'b'; className?: string; style?: CSSProperties }) {
  return <Tag lang="ar" dir="rtl" className={className} style={style}>{text}</Tag>
}

/**
 * Under the Arabic, on English and Urdu pages: how it sounds (English letters, left to right) and what it means.
 * Renders nothing in Arabic, where `guideFor('ar')` gives neither.
 */
export function DuaGloss({ dua, labels, className = 'g-gloss' }: { dua: Pick<Dua, 'translit' | 'meaning'>; labels: { translit: string; meaning: string }; className?: string }) {
  if (!dua.translit && !dua.meaning) return null
  return (
    <dl className={className}>
      {dua.translit && <div><dt>{labels.translit}</dt><dd lang="ar-Latn" dir="ltr" className="g-translit">{dua.translit}</dd></div>}
      {dua.meaning && <div><dt>{labels.meaning}</dt><dd className="g-meaning">{dua.meaning}</dd></div>}
    </dl>
  )
}

/**
 * A Quran excerpt: the Tanzil Uthmani text in Arabic in every language, between the ornate brackets that belong to
 * its typography, then its reference in the page's language. `className` picks the guide («g-ayah») or companion («c-ayah») look.
 */
export function QuranAyah({ q, className }: { q: Quran; className: string }) {
  return (
    <figure className={className}>
      <blockquote lang="ar" dir="rtl">{'﴿'}{q.text}{'﴾'}</blockquote>
      <figcaption>[{q.ref}]</figcaption>
    </figure>
  )
}
