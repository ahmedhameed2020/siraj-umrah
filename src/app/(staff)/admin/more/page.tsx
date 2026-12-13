import Link from 'next/link'
import { StaffLogout } from '@/components/StaffLogout'
import { getDb } from '@/lib/env'
import { featureState } from '@/lib/features'
import { inboxCounts } from '@/lib/inbox'
import { openAlerts } from '@/lib/lost'
import { requireStaff } from '@/lib/session'
import { ROLE_NAMES } from '@/lib/staff'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'المزيد' }

export default async function MorePage() {
  const db = await getDb()
  const staff = await requireStaff(db)
  const lost = (await openAlerts(db)).length
  const unread = await inboxCounts(db, staff, new Date()).then((c) => c.unread + c.mine + c.byKind.lost)
  const admin = staff.role === 'admin'
  const visa = admin || (await featureState(db)).visaCentre
  return (
    <main className="adm-main">
      <header className="adm-top"><div><h1 className="h">المزيد</h1><p>{staff.name} · {ROLE_NAMES[staff.role]}</p></div></header>
      <ul className="adm-rows">
        <li><Link href="/admin/lost" className={lost ? 'lost-row' : undefined}><span>بلاغات التائهين<small>{lost ? 'معتمر ينتظر من يصل إليه الآن' : 'من يضغط «تُهت؟» من المعتمرين يظهر هنا فورًا'}</small></span>{lost > 0 && <b className="badge hot">{lost}</b>}</Link></li>
        {visa && <li><Link href="/admin/visa"><span>مركز التأشيرات<small>الجاهزون للتقديم، الطابور، المقدَّم والصادر</small></span></Link></li>}
        <li><Link href="/admin/push"><span>تنبيهات المعتمرين<small>ليلة السفر، وقبل الميقات، أو رسالة تكتبها، إلى جوالاتهم مباشرة</small></span></Link></li>
        <li><Link href="/admin/boarding"><span>تحضير الركاب<small>يوم السفر: امسح بطاقات المعتمرين عند الصعود</small></span></Link></li>
        <li><Link href="/admin/search"><span>بحث في كل الرحلات<small>بالاسم أو الجوال أو الجواز أو رقم الحجز</small></span></Link></li>
        {staff.role !== 'supervisor' && <li><Link href="/admin/customers"><span>العملاء<small>أرقام «واصل» والحجوزات، وإرسال إعلان الرحلة لقائمة</small></span></Link></li>}
        {staff.role !== 'supervisor' && <li><Link href="/admin/referrals"><span>ادعُ أهلك<small>دعوات المعتمرين لأقاربهم: من فتح الرابط ومن حجز ومن سافر</small></span></Link></li>}
        {staff.role !== 'supervisor' && <li><Link href="/admin/quotes"><span>كلام المعتمرين<small>آراؤهم بعد الرحلة، وما وافقوا على نشره</small></span></Link></li>}
        <li><Link href="/admin/ads"><span>إعلانات الرحلات<small>صور ونصوص جاهزة للنشر على واتساب والصفحات</small></span></Link></li>
        <li><Link href="/admin/notifications"><span>الإشعارات<small>ما ينتظر قرارك، وما جدّ على الحجوزات</small></span>{unread > 0 && <b className="badge">{unread}</b>}</Link></li>
        {admin && <li><Link href="/admin/numbers"><span>الأرقام<small>المقاعد والحجوزات والمحصَّل والمتبقي لكل رحلة</small></span></Link></li>}
        {admin && <li><Link href="/admin/discounts"><span>الخصومات<small>الكوبونات وخصم المجموعات لكل رحلة</small></span></Link></li>}
        {admin && <li><Link href="/admin/messages"><span>رسائل واتساب الجاهزة<small>عدّل صياغة الرسائل التي يرسلها الموظفون</small></span></Link></li>}
        {admin && <li><Link href="/admin/extensions"><span>إضافات كروم<small>تعبئة التأشيرة، وواصل لعملاء واتساب: التنزيل وطريقة التثبيت</small></span></Link></li>}
        {admin && <li><Link href="/admin/staff"><span>الموظفون<small>الحسابات والصلاحيات</small></span></Link></li>}
      </ul>
      <ul className="adm-rows">
        <li><Link href="/admin/settings"><span>الإعدادات<small>{admin ? 'بيانات الحملة، الشعار والتوقيع والختم، الدفع، وحسابك' : 'حسابك وكلمة المرور'}</small></span></Link></li>
        <li><StaffLogout className="danger">تسجيل الخروج</StaffLogout></li>
      </ul>
    </main>
  )
}
