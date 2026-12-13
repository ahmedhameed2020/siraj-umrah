import Link from 'next/link'
import { AdmIcon } from '@/components/AdmIcon'
import { PageHead, Section } from '@/components/form/Form'
import { getDb } from '@/lib/env'
import { requireStaff } from '@/lib/session'
import visa from '../../../../../extension/manifest.json'
import wasel from '../../../../../extensions/wasel/manifest.json'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'إضافات كروم' }

/*
 * The two Chrome extensions, for the admin to install on the office's computers.
 * The zips are built from the repo on every deploy (scripts/zip-extensions.mjs), so they are always the latest.
 */
const INSTALL = (folder: string) => [
  <>نزّل الملف وفُكّ ضغطه، وضع مجلد «{folder}» في مكان ثابت مثل «المستندات». لا تحذفه ولا تنقله بعد التثبيت.</>,
  <>افتح في كروم: <code dir="ltr">chrome://extensions</code></>,
  <>فعّل «وضع المطوّر» (Developer mode) من أعلى الصفحة.</>,
  <>اضغط «تحميل إضافة غير مضغوطة» (Load unpacked) واختر مجلد «{folder}».</>,
  <>(اختياري) اضغط أيقونة القطعة 🧩 بجانب شريط العنوان وثبّت الإضافة لتبقى ظاهرة.</>,
]

const UPDATE = 'للتحديث: نزّل الملف الجديد، وضع ملفاته مكان القديمة في المجلد نفسه، ثم اضغط زر التحديث ↻ على بطاقة الإضافة في chrome://extensions.'

export default async function ExtensionsPage() {
  const db = await getDb()
  await requireStaff(db, ['admin'])

  return (
    <main className="adm-main">
      <PageHead title="إضافات كروم" sub="الإضافتان اللتان تعملان مع المنصة. نزّلهما على أجهزة المكتب، وكل تحميل من هنا هو آخر نسخة." />

      <Section title="سراج الحرمين: تعبئة التأشيرة" hint={`النسخة ${visa.version}`}>
        <p className="fx-note">تملأ نموذج التأشيرة الإلكترونية في ksavisa.sa من بيانات المعتمر، خطوة بخطوة، وتزامن الطلبات والتأشيرات الصادرة مع <Link href="/admin/visa">مركز التأشيرات</Link>. <b>لا تضغط «التالي» ولا تقدّم الطلب ولا تدفع</b>؛ هذا يبقى على الموظف.</p>
        <div><a className="fx-btn primary" href="/downloads/siraj-visa-extension.zip" download><AdmIcon name="download" size={18} /> تنزيل الإضافة</a></div>
        <ol className="ext-steps">{INSTALL('siraj-visa-extension').map((s, i) => <li key={i}>{s}</li>)}</ol>
        <p className="fx-note">بعد التثبيت: سجّل الدخول إلى لوحة الإدارة في كروم نفسه بحساب له صلاحية تقديم التأشيرات، ثم افتح ksavisa.sa وسيظهر مربع «سراج الحرمين» أسفل الصفحة. {UPDATE}</p>
      </Section>

      <Section title="واصل: عملاء واتساب" hint={`النسخة ${wasel.version}`}>
        <p className="fx-note">تسحب أرقام المحادثات من واتساب ويب وترتّبها في عملاء، مع التذكيرات والحملات والتقارير، وتصدّر Excel تستورده في <Link href="/admin/customers">العملاء</Link>. كل بياناتها على الجهاز نفسه، ولا ترسل أي رسالة وحدها.</p>
        <div><a className="fx-btn primary" href="/downloads/wasel-extension.zip" download><AdmIcon name="download" size={18} /> تنزيل الإضافة</a></div>
        <ol className="ext-steps">{INSTALL('wasel-ext').map((s, i) => <li key={i}>{s}</li>)}</ol>
        <p className="fx-note">بعد التثبيت: افتح web.whatsapp.com وسجّل الدخول من جوال المكتب، ثم اضغط زر «واصل» العائم. إن كان واتساب ويب مفتوحًا قبل التثبيت فحدّث الصفحة مرة. نزّل نسخة احتياطية من إعدادات واصل بين حين وآخر، لأن حذف الإضافة يحذف بياناتها. {UPDATE}</p>
      </Section>
    </main>
  )
}
