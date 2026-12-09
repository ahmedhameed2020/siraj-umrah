import type { InviterSummary } from '@/lib/referrals'
import type { ReferralSettings } from '@/lib/referrals'

/** Portal card «ادعُ أهلك»: the pilgrim's code, a WhatsApp share, and how their invitations are doing. */
export function InviteCard({ summary, settings, site }: { summary: InviterSummary; settings: ReferralSettings; site: string }) {
  const link = `${site}/i/${summary.code.code}`
  const message = `السلام عليكم، اعتمرت مع حملة سراج الحرمين وأنصحك بها. سجّل من رابطي ولك خصم ${settings.off} ر.ق على أول عمرة معهم:\n${link}`
  return (
    <section className="p-invite" id="invite">
      <small>ادعُ أهلك</small>
      <h2>شارك الأجر مع من تحب</h2>
      <p>لقريبك خصم {settings.off} ر.ق على أول عمرة معنا، ولك {settings.reward} ر.ق رصيد في رحلتك القادمة حين يسافر.</p>
      <p className="p-invite-code" dir="ltr" aria-label="كود الدعوة">{summary.code.code}</p>
      <a className="p-invite-go" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">أرسل الدعوة على واتساب</a>
      <p className="p-invite-stats">
        <span>دعوت {summary.invited} · سافر {summary.travelled}</span>
        {summary.credit > 0 && <b>رصيدك {summary.credit} ر.ق</b>}
      </p>
      {summary.credit > 0 && <p className="p-invite-note">يُخصم الرصيد وحده من حجزك القادم بالرقم نفسه.</p>}
    </section>
  )
}
