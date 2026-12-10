import type { NextConfig } from 'next'
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare'

/**
 * Security headers on every response. No page of this site is meant to be shown inside another site's frame
 * (that is how clickjacking tricks a signed-in staff member into pressing a button), the site is HTTPS only,
 * and links out do not carry the page address. The camera stays allowed for this site alone: the boarding
 * scanner reads pilgrims' cards with it. Location likewise stays allowed for this site alone: a lost pilgrim's
 * «تُهت؟» report sends where they are, only when they press (ADR-009).
 */
export const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self), payment=(), usb=()' },
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Two root layouts, (site) and (staff) (ADR-011): an address matching no route gets app/global-not-found.tsx.
  experimental: { globalNotFound: true },
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }]
  },
}

export default nextConfig

initOpenNextCloudflareForDev()
