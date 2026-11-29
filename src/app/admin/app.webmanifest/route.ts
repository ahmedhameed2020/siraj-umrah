// The staff panel installs as its own app, separate from the pilgrims' one.
const MANIFEST = {
  id: '/admin',
  name: 'سراج الحرمين · الإدارة',
  short_name: 'سراج · الإدارة',
  description: 'لوحة موظفي حملة سراج الحرمين: المسجلون والرحلات والدفعات.',
  lang: 'ar',
  dir: 'rtl',
  start_url: '/admin',
  scope: '/admin',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#F3F6F2',
  theme_color: '#6E1433',
  icons: [
    { src: '/icons/admin-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/admin-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/admin-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}

export function GET() {
  return new Response(JSON.stringify(MANIFEST), { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } })
}
