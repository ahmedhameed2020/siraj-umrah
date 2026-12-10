import Link from 'next/link'
import { ImportContacts } from '@/components/ImportContacts'
import { MAX_IMPORT_ROWS } from '@/lib/customers'
import { getDb } from '@/lib/env'
import { requireStaff } from '@/lib/session'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'استيراد أرقام' }

export default async function ImportPage() {
  const db = await getDb()
  await requireStaff(db, ['admin', 'booking'])
  return (
    <main className="adm-main crm-page">
      <Link className="adm-link adm-back" href="/admin/customers">→ العملاء</Link>
      <header className="adm-top"><div><h1 className="h">استيراد أرقام</h1><p>يُقرأ الملف على جهازك، وترى ما سيحدث قبل الحفظ. الأرقام لا تتكرر، وملاحظاتكم لا تُمس.</p></div></header>
      <ImportContacts maxRows={MAX_IMPORT_ROWS} />
    </main>
  )
}
