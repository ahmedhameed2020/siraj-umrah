/**
 * WhatsApp texts the guide prepares on the phone (client-safe: no dictionaries imported here).
 * Kept apart from src/lib/guide.ts, which imports every language's guide content for the server.
 */

/** The ready WhatsApp text for «أنا تهت» when the pilgrim is not signed in during the trip: Arabic first, since the supervisor or office reads it (spec «Lost-pilgrim WhatsApp … Arabic-first»). */
export function lostMessageAr(p: { name?: string; number?: string; bus?: number; where: 'located' | 'unknown' | 'denied'; mapUrl?: string }): string {
  const where = p.where === 'located' ? `موقعي: ${p.mapUrl}` : p.where === 'unknown' ? 'لم أستطع تحديد موقعي.' : 'لم أستطع تحديد موقعي، اتصلوا بي.'
  return [
    'السلام عليكم، أنا تائه وأحتاج مساعدة.',
    p.name ? `الاسم: ${p.name}${p.number ? ` · حجز ${p.number}` : ''}` : '',
    p.bus ? `الحافلة ${p.bus}` : '',
    where,
  ].filter(Boolean).join('\n')
}
