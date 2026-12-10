import { getTr } from '@/i18n/server'
import type { InviterSummary } from '@/lib/referrals'
import type { ReferralSettings } from '@/lib/referrals'

/** Portal card «ادعُ أهلك»: the pilgrim's code, a WhatsApp share, and how their invitations are doing. */
export async function InviteCard({ summary, settings, site }: { summary: InviterSummary; settings: ReferralSettings; site: string }) {
  const { t } = await getTr()
  const link = `${site}/i/${summary.code.code}`
  const message = t('portal.invite.message', { off: settings.off, link })
  return (
    <section className="p-invite" id="invite">
      <small>{t('portal.invite.eyebrow')}</small>
      <h2>{t('portal.invite.title')}</h2>
      <p>{t('portal.invite.text', { off: settings.off, reward: settings.reward })}</p>
      <p className="p-invite-code" dir="ltr" aria-label={t('portal.invite.code')}>{summary.code.code}</p>
      <a className="p-invite-go" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">{t('portal.invite.send')}</a>
      <p className="p-invite-stats">
        <span>{t('portal.invite.stats', { invited: summary.invited, travelled: summary.travelled })}</span>
        {summary.credit > 0 && <b>{t('portal.invite.credit', { credit: summary.credit })}</b>}
      </p>
      {summary.credit > 0 && <p className="p-invite-note">{t('portal.invite.note')}</p>}
    </section>
  )
}
