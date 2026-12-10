import { Notice, PageHead, Section, Switch } from '@/components/form/Form'
import { SaveBar } from '@/components/form/FormClient'
import { StaffPushButton } from '@/components/StaffPushButton'
import { getDb } from '@/lib/env'
import { getPrefs } from '@/lib/inbox'
import { requireStaff } from '@/lib/session'
import { staffDeviceCount } from '@/lib/staffPush'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'ما يصلني' }

const devices = (n: number) =>
  n === 0 ? 'لم تُفعَّل الإشعارات على أي جهاز بعد.'
  : n === 1 ? 'الإشعارات مفعّلة على جهاز واحد.'
  : n === 2 ? 'الإشعارات مفعّلة على جهازين.'
  : n <= 10 ? `الإشعارات مفعّلة على ${n} أجهزة.`
  : `الإشعارات مفعّلة على ${n} جهازًا.`

export default async function NotifySettingsPage({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const { done, error } = await searchParams
  const prefs = await getPrefs(db, staff.id)
  const count = await staffDeviceCount(db, staff.id)
  return (
    <main className="adm-main">
      <PageHead back={{ href: '/admin/notifications', label: 'الإشعارات' }} title="ما يصلني"
        sub="اختر ما يصل إلى جوالك من إشعارات. كل شيء يبقى في صندوق الإشعارات وإن أطفأته هنا." />
      {done === 'saved' && <Notice tone="ok">حُفظت اختياراتك.</Notice>}
      {error && <Notice tone="bad">تعذّر الحفظ. حاول مرة أخرى.</Notice>}

      <Section title="هذا الجهاز" hint={devices(count)}>
        <StaffPushButton />
      </Section>

      <form method="post" action="/admin/do/notify-prefs" className="fx-form">
        <input type="hidden" name="back" value="/admin/notifications/settings" />
        <Section title="إشعارات الجوال" hint="تصل فور حدوثها إلى كل جهاز فعّلت عليه الإشعارات.">
          <Switch name="push_new_booking" label="حجز جديد" hint="عند تسجيل حجز جديد أو حجز بدعوة، أو وصول انطباع من معتمر." defaultChecked={prefs.push.new_booking} />
          <Switch name="push_docs" label="المستندات" hint="عند رفع مستند أو إعادة رفعه بعد طلب التوضيح." defaultChecked={prefs.push.docs} />
          <Switch name="push_cancelled" label="الإلغاء" hint="عند إلغاء حجز أو انتهاء مهلته." defaultChecked={prefs.push.cancelled} />
          {staff.role === 'admin' && (
            <Switch name="push_money" label="المدفوعات" hint="عند تسجيل دفعة، للمدير وحده." defaultChecked={prefs.push.money} />
          )}
          <Switch name="push_assigned" label="مهمة أُسندت إليك" hint="عندما يفوّض إليك زميل مهمة." defaultChecked={prefs.push.assigned} />
        </Section>
        <Section title="ملخص الصباح" hint="رسالة واحدة الساعة الثامنة صباحًا بما ينتظرك، ولا تصل إن لم يكن هناك شيء.">
          <Switch name="digest" label="أرسل لي ملخص الصباح" hint="عدد المستندات للمراجعة، ومهل الدفع، والمهام المسندة إليك." defaultChecked={prefs.digest} />
        </Section>
        <SaveBar label="حفظ الاختيارات" />
      </form>
    </main>
  )
}
