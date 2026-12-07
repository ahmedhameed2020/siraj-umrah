import { describe, expect, test } from 'vitest'
import { checkDigit } from '@/lib/mrz'
import { matchVisa, parseVisaText } from '@/lib/visaRead'

// A made-up visa laid out like the Saudi e-visa PDF (text layer, English labels left, Arabic right, MRZ at the bottom).
const cd = (s: string) => String(checkDigit(s))
const passport = 'B12345678', dob = '880415', until = '270310'
const mrz1 = 'V<EGYSAMIR<<MOHAMED<ALI<HASSAN<<<<<<<<<<<<<<<<'.slice(0, 44)
const mrz2 = (passport + cd(passport) + 'EGY' + dob + cd(dob) + 'M' + until + cd(until)).padEnd(42, '<') + '00'
const VISA = `
                    Visa No.                 6012345678                    رقم التأشيرة
                    Date of Issue            10/12/2026                    صالحة اعتبارا من
                    Valid until              10/03/2027                    صالحة لغاية
                    Duration of Stay     Days 9 0 | يوم ٩٠                 مدة الإقامة
                    Passport No.              B12345678                    رقم جواز السفر
Place of issue      Saudi Digital Embassy ‐ السفارة السعودية الرقمية      مصدر التأشيرة
Name                     م ح م د س م ي ر                                    الاسم
Nationality                Egypt ‐ م ص ر                                      الجنسية
Birth Date                 15/04/1988                                        تاريخ الميلاد
Type Of Visa         Tourism Visit ‐ ز ي ا ر ة س ي ا ح ة                    نوع التأشيرة
Entry Type             Single ‐ س ف ر ة و ا ح د ة                           عدد مرات
       Residence / Visa Number            23456789012                       الإقامة / رقم التأشيرة
                 ${mrz1}
                 ${mrz2}
`

describe('reading a visa', () => {
  test('reads the labelled fields and the machine-readable strip', () => {
    expect(parseVisaText(VISA)).toEqual({
      visa_no: '6012345678', valid_from: '2026-12-10', valid_until: '2027-03-10', passport_no: 'B12345678',
      birth_date: '1988-04-15', iso3: 'EGY', name_en: 'MOHAMED ALI HASSAN SAMIR', type: 'tourism', type_text: 'Tourism Visit',
    })
  })
  test('the residence number further down is never taken as the visa number, and Arabic-Indic digits are read', () => {
    const r = parseVisaText('Visa No. ٦٠١٢٣٤٥٦٧٨\nResidence / Visa Number 23456789012')
    expect(r.visa_no).toBe('6012345678')
  })
  test('an umrah visa, and a value on the line under its label', () => {
    const r = parseVisaText('Visa No.\n   6099988877\nType Of Visa   Umrah ‐ عمرة\nValid until\n01/02/2027')
    expect(r).toMatchObject({ visa_no: '6099988877', type: 'umrah', valid_until: '2027-02-01' })
  })
  test('a page with no visa on it reads as nothing', () => {
    expect(parseVisaText('hello world')).toEqual({})
  })
})

describe('comparing the visa with the pilgrim', () => {
  const p = { name_en: 'Mohamed Samir Ali Hassan', passport_no: 'b12345678', nationality: 'مصري', birth_date: '1988-04-15' }
  test('every point that agrees is ticked, whatever the order of the names', () => {
    expect(matchVisa(parseVisaText(VISA), p)).toEqual({ name_ok: true, passport_ok: true, nationality_ok: true, birth_ok: true, umrah_ok: true })
  })
  test('a point that differs is flagged, and one the visa did not show is left for the staff', () => {
    const r = matchVisa({ passport_no: 'B12345679', name_en: 'MOHAMED SAMIR', iso3: 'SDN', type: 'other' }, p)
    expect(r).toEqual({ name_ok: false, passport_ok: false, nationality_ok: false, birth_ok: null, umrah_ok: false })
  })
})

describe('reading a photographed visa', () => {
  test('when the passport label is not read, the number comes from the strip, checked by its digit', () => {
    const r = parseVisaText(`${mrz1}\n${mrz2}`)
    expect(r).toEqual({ passport_no: 'B12345678', iso3: 'EGY', name_en: 'MOHAMED ALI HASSAN SAMIR' })
    const bad = mrz2.slice(0, 9) + String((Number(mrz2[9]) + 1) % 10) + mrz2.slice(10)
    expect(parseVisaText(`${mrz1}\n${bad}`).passport_no).toBeUndefined()
  })
})
