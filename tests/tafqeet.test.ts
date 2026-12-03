import { describe, expect, test } from 'vitest'
import { amountInWords } from '@/lib/tafqeet'

describe('amount in Arabic words, as written on a receipt', () => {
  test.each([
    [1, 'واحد'], [12, 'اثنا عشر'], [21, 'واحد وعشرون'], [100, 'مائة'], [200, 'مئتان'], [575, 'خمسمائة وخمسة وسبعون'],
    [1000, 'ألف'], [2050, 'ألفان وخمسون'], [3500, 'ثلاثة آلاف وخمسمائة'], [15000, 'خمسة عشر ألف'], [100000, 'مائة ألف'],
    [250300, 'مئتان وخمسون ألف وثلاثمائة'],
  ])('%i → %s', (n, words) => expect(amountInWords(n)).toBe(words))
})
