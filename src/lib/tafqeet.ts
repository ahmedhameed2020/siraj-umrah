/** A whole amount in Arabic words, the way an office writes «مبلغ وقدره» on a receipt (up to 999,999). */
const ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة']
const TEENS = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر']
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون']
const HUNDREDS = ['', 'مائة', 'مئتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة']

function below1000(n: number): string {
  const parts: string[] = []
  const h = Math.floor(n / 100), r = n % 100
  if (h) parts.push(HUNDREDS[h])
  if (r >= 10 && r < 20) parts.push(TEENS[r - 10])
  else if (r) {
    const t = Math.floor(r / 10), o = r % 10
    parts.push([o ? ONES[o] : '', t ? TENS[t] : ''].filter(Boolean).join(' و'))
  }
  return parts.join(' و')
}

export function amountInWords(n: number): string {
  if (!Number.isInteger(n) || n <= 0 || n > 999_999) return String(n)
  const th = Math.floor(n / 1000), rest = n % 1000
  const thousands = th === 0 ? '' : th === 1 ? 'ألف' : th === 2 ? 'ألفان' : th <= 10 ? `${below1000(th)} آلاف` : `${below1000(th)} ألف`
  return [thousands, rest ? below1000(rest) : ''].filter(Boolean).join(' و')
}
