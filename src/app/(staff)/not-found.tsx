import { NotFoundView } from '@/components/StatusPages'

export const metadata = { title: 'الصفحة غير موجودة', robots: { index: false, follow: false } }

/** notFound() inside a staff page (always Arabic). */
export default function NotFound() {
  return <NotFoundView />
}
