import { describe, expect, test } from 'vitest'
import { parseBulkResults } from '@/lib/visaBulk'

const apps = [
  { id: 'a1', reference: 'APP-20481', name_ar: 'خالد حسن' },
  { id: 'a2', reference: 'APP-20482', name_ar: 'سارة محمود' },
  { id: 'a3', reference: 'app 20483', name_ar: 'نور ناصر' },
]

describe('reading pasted portal results', () => {
  test('matches each line to a submitted application by its reference, and reads a visa number or a refusal', () => {
    const r = parseBulkResults('APP-20481  6011 2290 47\nAPP-20482\t6011229048\nAPP-20483 مرفوض\nAPP-20999 6011229051\n\n', apps)
    expect(r).toEqual([
      { line: 1, ref: 'APP-20481', appId: 'a1', name: 'خالد حسن', result: 'issued', visaNo: '6011229047' },
      { line: 2, ref: 'APP-20482', appId: 'a2', name: 'سارة محمود', result: 'issued', visaNo: '6011229048' },
      { line: 3, ref: 'APP-20483', appId: 'a3', name: 'نور ناصر', result: 'rejected' },
      { line: 4, ref: 'APP-20999', appId: null, name: null, result: 'unmatched' },
    ])
  })
  test('a line with no visa number or refusal word, or the same application twice, is flagged and never recorded', () => {
    const r = parseBulkResults('APP-20481\nAPP-20482 x!\nAPP-20482 60112290\napp-20482 60112291', apps)
    expect(r.map((l) => l.result)).toEqual(['unreadable', 'unreadable', 'issued', 'duplicate'])
  })
  test('accepts English refusal words and Arabic-Indic digits', () => {
    const r = parseBulkResults('APP-20481 rejected\nAPP-20482 ٦٠١١٢٢٩٠٤٨', apps)
    expect(r[0].result).toBe('rejected')
    expect(r[1]).toMatchObject({ result: 'issued', visaNo: '6011229048' })
  })
})
