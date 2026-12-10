import type { DeviceStatus } from '@/lib/device'
import { qatarStamp } from '@/lib/format'

/** ADR-012, staff side: does this booking's phone have the app and the reminders? `long` adds when the app last opened. */
export function DeviceMarks({ status, long }: { status?: DeviceStatus; long?: boolean }) {
  const s = status ?? { app: false, push: false, seenAt: null }
  return (
    <span className="dev-marks" aria-label={`التطبيق ${s.app ? 'مثبّت' : 'غير مثبّت'}، التذكيرات ${s.push ? 'مفعّلة' : 'غير مفعّلة'}`}>
      <span className={s.app ? 'ok' : 'no'}>التطبيق {s.app ? '✓' : '✗'}</span>{' · '}
      <span className={s.push ? 'ok' : 'no'}>التذكيرات {s.push ? '✓' : '✗'}</span>
      {long && s.seenAt && <>{' · '}<small>آخر فتح للتطبيق {qatarStamp(s.seenAt)}</small></>}
    </span>
  )
}
