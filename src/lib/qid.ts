import { normalizeDigits } from './rules'

/** Country codes (ISO 3166 numeric) that appear in Qatari ID numbers, with the nationality in Arabic. */
const NATIONALITY_BY_CODE: Record<string, string> = {
  '634': 'قطري', '818': 'مصري', '729': 'سوداني', '736': 'سوداني', '760': 'سوري', '400': 'أردني', '275': 'فلسطيني',
  '422': 'لبناني', '887': 'يمني', '368': 'عراقي', '788': 'تونسي', '504': 'مغربي', '012': 'جزائري', '434': 'ليبي',
  '478': 'موريتاني', '706': 'صومالي', '682': 'سعودي', '414': 'كويتي', '048': 'بحريني', '512': 'عُماني', '784': 'إماراتي',
  '356': 'هندي', '586': 'باكستاني', '050': 'بنغلاديشي', '144': 'سريلانكي', '524': 'نيبالي', '608': 'فلبيني',
  '360': 'إندونيسي', '364': 'إيراني', '792': 'تركي', '004': 'أفغاني', '231': 'إثيوبي', '232': 'إريتري', '566': 'نيجيري',
  '404': 'كيني', '826': 'بريطاني', '840': 'أمريكي',
}

export const NATIONALITIES = [...new Set(Object.values(NATIONALITY_BY_CODE))]

/**
 * A Qatari ID number is 11 digits: century (2 = 1900s, 3 = 2000s), two digits of the birth year,
 * a three-digit country code, then a serial. Returns what can be read from it, or null if it is not one.
 */
export function readQid(input: string): { birthYear: number; nationality: string | undefined } | null {
  const qid = normalizeDigits(input ?? '')
  if (!/^[23]\d{10}$/.test(qid)) return null
  const birthYear = (qid[0] === '2' ? 1900 : 2000) + Number(qid.slice(1, 3))
  return { birthYear, nationality: NATIONALITY_BY_CODE[qid.slice(3, 6)] }
}
