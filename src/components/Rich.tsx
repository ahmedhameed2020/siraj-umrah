import { Fragment, type ReactNode } from 'react'

const TAG = /<(b|bl)>(.*?)<\/\1>/g

/**
 * A dictionary string with light markup (ADR-011): `<b>…</b>` is bold, `<bl>…</bl>` is a bold left-to-right value
 * (a number or a Latin name inside Arabic or Urdu text). Nothing else is read as markup, so it is safe for any string.
 * Works on the server and in client components.
 */
export function rich(text: string): ReactNode {
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(TAG)) {
    if (m.index! > last) out.push(text.slice(last, m.index))
    out.push(m[1] === 'bl' ? <b key={m.index} dir="ltr">{m[2]}</b> : <b key={m.index}>{m[2]}</b>)
    last = m.index! + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return <Fragment>{out}</Fragment>
}
