'use client'

import { useEffect, useState } from 'react'

/**
 * ADR-013, «أضف الرحلة لتقويم جوالك». The iPhone opens an .ics straight into «Add to Calendar»; Android browsers
 * only download it, so there the link goes to Google Calendar's "add event" page, which opens the calendar app.
 */
export function CalendarLink({ label, google }: { label: string; google: string | null }) {
  const [href, setHref] = useState('/portal/calendar.ics')
  useEffect(() => {
    if (google && /Android/i.test(navigator.userAgent)) setHref(google)
  }, [google])
  const external = href.startsWith('https://')
  return <a className="p-hero-cal" href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{label}</a>
}
