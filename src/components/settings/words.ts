/** Arabic counting: one, two (dual), three to ten (plural), eleven and up (singular, accusative). */
export function arCount(n: number, one: string, two: string, few: string, many: string): string {
  return n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`
}

/** «منذ 5 دقائق» from an ISO timestamp. */
export function ago(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000))
  if (minutes < 1) return 'الآن'
  if (minutes < 60) return `منذ ${arCount(minutes, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة')}`
  if (minutes < 60 * 24) return `منذ ${arCount(Math.round(minutes / 60), 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}`
  return `منذ ${arCount(Math.round(minutes / 1440), 'يوم', 'يومين', 'أيام', 'يومًا')}`
}

/** The licence line for the owner's home page: «ترخيص الحملة ينتهي خلال 45 يومًا», or that it has ended. */
export function licenseText(daysLeft: number): string {
  if (daysLeft < 0) return 'انتهى ترخيص الحملة'
  if (daysLeft === 0) return 'ترخيص الحملة ينتهي اليوم'
  return `ترخيص الحملة ينتهي خلال ${arCount(daysLeft, 'يوم واحد', 'يومين', 'أيام', 'يومًا')}`
}
