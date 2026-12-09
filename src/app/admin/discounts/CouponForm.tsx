import type { Coupon } from '@/lib/discounts'
import { Affix, Field, Row, Switch } from '@/components/form/Form'
import { DateField, SaveBar } from '@/components/form/FormClient'
import { Wizard } from '@/components/form/Wizard'

/** One form for a new coupon and for editing one. A coupon already used keeps its code and amount. */
export function CouponForm({ c, used, trips, campaigns }: {
  c: (Coupon & { uses?: number }) | null; used: boolean
  trips: { id: string; label: string }[]; campaigns: { id: string; name: string }[]
}) {
  return (
    <form method="post" action="/admin/do/coupon-save">
      {c && <input type="hidden" name="couponId" value={c.id} />}
      <Wizard mode={c ? 'edit' : 'create'} submitLabel="إنشاء الكوبون" footer={<SaveBar label="حفظ" />} steps={[
        { id: 'code', title: 'الكود والخصم', hint: 'يكتبه المعتمر في استمارة الحجز، أو يأتي مع رابط الإعلان.', content: <>
          <Row>
            <Field label="الكود" hint={used ? 'ثابت بعد أول استخدام' : 'حروف إنجليزية وأرقام'} size="m">
              <input name="code" type="text" dir="ltr" required minLength={3} maxLength={24} autoCapitalize="characters" spellCheck={false} defaultValue={c?.code ?? ''} readOnly={used} placeholder="RAJAB100" style={{ textTransform: 'uppercase', fontWeight: 600, letterSpacing: 1 }} />
            </Field>
            <Field label="الخصم على الحجز كله" size="m"><Affix unit="ر.ق" name="amount" required pattern="[0-9٠-٩]+" defaultValue={c?.amount ?? ''} readOnly={used} /></Field>
          </Row>
          {used && <p className="fx-note">استُخدم الكوبون، فالكود والمبلغ ثابتان حتى تبقى السندات صحيحة. أنشئ كوبونًا جديدًا لقيمة أخرى.</p>}
        </> },
        { id: 'limits', title: 'الحدود', hint: 'كلها اختيارية. كل رقم جوال يستخدمه مرة واحدة، ويعود متاحًا إذا أُلغي حجزه.', content: <>
          <Field label="الرحلة">
            <select name="tripId" defaultValue={c?.trip_id ?? ''}>
              <option value="">كل الرحلات</option>
              {trips.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </Field>
          <Row>
            <Field as="div" label="آخر يوم" hint="فارغ: بلا نهاية"><DateField name="validUntil" defaultValue={c?.valid_until ?? ''} placeholder="بلا نهاية" /></Field>
            <Field label="أقصى عدد استخدام" size="m"><Affix unit="مرة" name="maxUses" defaultValue={c?.max_uses ?? ''} placeholder="بلا حد" /></Field>
          </Row>
        </> },
        { id: 'track', title: 'المتابعة', hint: 'لا يُجمع مع خصم المجموعة؛ يأخذ الحجز الأكبر منهما.', content: <>
          {campaigns.length > 0 && (
            <Field label="الإعلان المرتبط" hint="لتعرف كم حجزًا جاء منه">
              <select name="campaignId" defaultValue={c?.campaign_id ?? ''}>
                <option value="">بلا إعلان</option>
                {campaigns.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="ملاحظة" hint="اختياري، للمكتب فقط"><input name="note" type="text" maxLength={200} defaultValue={c?.note ?? ''} /></Field>
          {c && <Switch name="active" label="الكوبون فعّال" hint="أوقفه ليتوقف قبوله فورًا، دون أن يتغيّر شيء في الحجوزات السابقة." defaultChecked={!!c.active} />}
        </> },
      ]} />
    </form>
  )
}
