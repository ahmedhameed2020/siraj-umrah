/**
 * The campaign's identity as papers and new screens show it. It comes from settings, so another office
 * could set its own without code changes; until set, it is this campaign's.
 */
export interface Brand { name_ar: string; name_en: string }
export const DEFAULT_BRAND: Brand = { name_ar: 'حملة سراج الحرمين للعمرة', name_en: 'Siraj Al-Haramain Umrah Campaign' }

export function brand(settings: Record<string, string | undefined>): Brand {
  const set = (v?: string) => (v && !v.includes('[') ? v.trim() : '')
  return { name_ar: set(settings.brand_name_ar) || DEFAULT_BRAND.name_ar, name_en: set(settings.brand_name_en) || DEFAULT_BRAND.name_en }
}
