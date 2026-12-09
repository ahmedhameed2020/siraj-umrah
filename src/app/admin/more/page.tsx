import Link from 'next/link'
import { getDb } from '@/lib/env'
import { featureState } from '@/lib/features'
import { unreadNotifications } from '@/lib/notifications'
import { requireStaff } from '@/lib/session'
import { ROLE_NAMES } from '@/lib/staff'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'المزيد' }

export default async function MorePage() {
  const db = await getDb()
  const staff = await requireStaff(db)
  const unread = await unreadNotifications(db, staff.id)
  const admin = staff.role === 'admin'
  const visa = admin || (await featureState(db)).visaCentre
  return (
    <main className="adm-main">
      <header className="adm-top"><div><h1 className="h">المزيد</h1><p>{staff.name} · {ROLE_NAMES[staff.role]}</p></div></header>
      <ul className="adm-rows">
        {visa && <li><Link href="/admin/visa"><span>مركز التأشيرات<small>الجاهزون للتقديم، الطابور، المقدَّم والصادر</small></span></Link></li>}
        <li><Link href="/admin/push"><span>تنبيهات المعتمرين<small>ليلة السفر، وقبل الميقات، أو رسالة تكتبها، إلى جوالاتهم مباشرة</small></span></Link></li>
        <li><Link href="/admin/boarding"><span>تحضير الركاب<small>يوم السفر: امسح بطاقات المعتمرين عند الصعود</small></span></Link></li>
        <li><Link href="/admin/search"><span>بحث في كل الرحلات<small>بالاسم أو الجوال أو الجواز أو رقم الحجز</small></span></Link></li>
        {staff.role !== 'supervisor' && <li><Link href="/admin/customers"><span>العملاء<small>أرقام «واصل» والحجوزات، وإرسال إعلان الرحلة لقائمة</small></span></Link></li>}
        {staff.role !== 'supervisor' && <li><Link href="/admin/referrals"><span>ادعُ أهلك<small>دعوات المعتمرين لأقاربهم: من فتح الرابط ومن حجز ومن سافر</small></span></Link></li>}
        {staff.role !== 'supervisor' && <li><Link href="/admin/quotes"><span>كلام المعتمرين<small>آراؤهم بعد الرحلة، وما وافقوا على نشره</small></span></Link></li>}
        <li><Link href="/admin/ads"><span>إعلانات الرحلات<small>صور ونصوص جاهزة للنشر على واتساب والصفحات</small></span></Link></li>
        <li><Link href="/admin/notifications"><span>الإشعارات<small>حجوزات ومستندات جديدة</small></span>{unread > 0 && <b className="badge">{unread}</b>}</Link></li>
        {admin && <li><Link href="/admin/numbers"><span>الأرقام<small>المقاعد والحجوزات والمحصَّل والمتبقي لكل رحلة</small></span></Link></li>}
        {admin && <li><Link href="/admin/discounts"><span>الخصومات<small>الكوبونات وخصم المجموعات لكل رحلة</small></span></Link></li>}
        {admin && <li><Link href="/admin/messages"><span>رسائل واتساب الجاهزة<small>عدّل صياغة الرسائل التي يرسلها الموظفون</small></span></Link></li>}
        {admin && <li><Link href="/admin/office"><span>التوقيع والختم<small>يُطبعان على سندات القبض والأوراق</small></span></Link></li>}
        {admin && <li><Link href="/admin/staff"><span>الموظفون<small>الحسابات والصلاحيات</small></span></Link></li>}
      </ul>
      <ul className="adm-rows">
        <li><Link href="/admin/password"><span>تغيير كلمة المرور</span></Link></li>
        <li><form method="post" action="/admin/do/logout"><button type="submit" className="danger">تسجيل الخروج</button></form></li>
      </ul>
    </main>
  )
}
