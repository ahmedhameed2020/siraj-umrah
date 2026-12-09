import type { Coupon } from '@/lib/discounts'

/** One form for a new coupon and for editing one. A coupon already used keeps its code and amount. */
export function CouponForm({ c, used, trips, campaigns }: {
  c: (Coupon & { uses?: number }) | null; used: boolean
  trips: { id: string; label: string }[]; campaigns: { id: string; name: string }[]
}) {
  return (
    <form method="post" action="/admin/do/coupon-save" className="adm-form">
      {c && <input type="hidden" name="couponId" value={c.id} />}
      <div className="adm-grid">
        <label className="f">الكود <small>حروف إنجليزية وأرقام</small>
          <input name="code" type="text" dir="ltr" required minLength={3} maxLength={24} autoCapitalize="characters" spellCheck={false} defaultValue={c?.code ?? ''} readOnly={used} placeholder="RAJAB100" />
        </label>
        <label className="f">الخصم (ريال) <small>على الحجز كله</small>
          <input name="amount" type="text" inputMode="numeric" dir="ltr" required defaultValue={c?.amount ?? ''} readOnly={used} />
        </label>
      </div>
      {used && <p className="staff-note">استُخدم الكوبون، فالكود والمبلغ ثابتان حتى تبقى السندات صحيحة. أنشئ كوبونًا جديدًا لقيمة أخرى.</p>}
      <label className="f">الرحلة
        <select name="tripId" defaultValue={c?.trip_id ?? ''}>
          <option value="">كل الرحلات</option>
          {trips.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
      </label>
      <div className="adm-grid">
        <label className="f">آخر يوم <small>اختياري</small><input name="validUntil" type="date" dir="ltr" defaultValue={c?.valid_until ?? ''} /></label>
        <label className="f">أقصى عدد استخدام <small>اختياري</small><input name="maxUses" type="text" inputMode="numeric" dir="ltr" defaultValue={c?.max_uses ?? ''} placeholder="بلا حد" /></label>
      </div>
      {campaigns.length > 0 && (
        <label className="f">الإعلان المرتبط <small>لتعرف كم حجزًا جاء منه</small>
          <select name="campaignId" defaultValue={c?.campaign_id ?? ''}>
            <option value="">بلا إعلان</option>
            {campaigns.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
          </select>
        </label>
      )}
      <label className="f">ملاحظة <small>اختياري</small><input name="note" type="text" maxLength={200} defaultValue={c?.note ?? ''} /></label>
      {c && <label className="adm-check"><input type="checkbox" name="active" value="1" defaultChecked={!!c.active} /> فعّال</label>}
      <p className="staff-note">كل رقم جوال يستخدمه مرة واحدة. لا يُجمع مع خصم المجموعة؛ يأخذ الحجز الأكبر. يعود متاحًا إذا أُلغي حجزه.</p>
      <div><button className="btn" type="submit">{c ? 'حفظ' : 'إنشاء الكوبون'}</button></div>
    </form>
  )
}
