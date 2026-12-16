/** Word-by-word comparison (longest common subsequence), for «قبل» and «بعد» in the reviewer's report. */
export type Piece = { op: 'same' | 'del' | 'add'; text: string }
export function wordDiff(a: string, b: string): Piece[] {
  const x = a.split(/(\s+)/).filter(Boolean), y = b.split(/(\s+)/).filter(Boolean)
  const L = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1))
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i]![j] = x[i] === y[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!)
  const out: Piece[] = []
  const push = (op: Piece['op'], text: string) => { const l = out.at(-1); if (l?.op === op) l.text += text; else out.push({ op, text }) }
  let i = 0, j = 0
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { push('same', x[i]!); i++; j++ } else if (L[i + 1]![j]! >= L[i]![j + 1]!) push('del', x[i++]!); else push('add', y[j++]!)
  }
  while (i < x.length) push('del', x[i++]!)
  while (j < y.length) push('add', y[j++]!)
  return out
}
/** The readable words of a history snapshot, one line per field. */
export function plain(content: unknown): string {
  const c = content as Record<string, unknown>
  const line = (k: string, label = '') => (c[k] ? [`${label}${Array.isArray(c[k]) ? (c[k] as unknown[]).join('\n') : String(c[k])}`] : [])
  return [...line('title'), ...line('body'), ...line('notice', 'تنبيه: '), ...line('men', 'للرجل: '), ...line('women', 'للمرأة: '), ...line('correct', 'الصحيح: '), ...line('why', 'لماذا: '), ...line('difference', 'الخلاف: '), ...line('review', 'الملخص: '), ...line('quranText'), ...line('hadithText')].join('\n')
}
