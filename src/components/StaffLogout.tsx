'use client'

import type { ReactNode } from 'react'

/**
 * Staff sign-out. Before leaving it adds this browser's push endpoint, so the server stops staff notices to this
 * device (a shared office computer or a phone handed on must not keep receiving pilgrims' names and alerts).
 * Without a service worker or a subscription the form is sent as it is.
 */
export function StaffLogout({ className, children, label }: { className?: string; children: ReactNode; label?: string }) {
  return (
    <form method="post" action="/admin/do/logout" onSubmit={(e) => {
      if (!('serviceWorker' in navigator)) return
      e.preventDefault()
      const form = e.currentTarget
      const field = form.elements.namedItem('endpoint') as HTMLInputElement | null
      const leave = () => form.submit()
      const wait = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))
      Promise.race([navigator.serviceWorker.getRegistration().then((reg) => reg?.pushManager.getSubscription() ?? null), wait])
        .then((sub) => { if (sub && field) field.value = sub.endpoint })
        .then(leave, leave)
    }}>
      <input type="hidden" name="endpoint" defaultValue="" />
      <button type="submit" className={className} aria-label={label} title={label}>{children}</button>
    </form>
  )
}
