'use client'

/**
 * «افتح واتساب ثم التالي»: opens WhatsApp on the ready message in a new tab and, in the same tap, records the
 * send so the page moves on to the next person. Without script the link still opens and the form still posts.
 */
export function SendNext({ href, campaignId, contactId }: { href: string; campaignId: string; contactId: string }) {
  return (
    <form method="post" action="/admin/do/crm-send" className="crm-send-form"
      onSubmit={() => { window.open(href, '_blank', 'noopener') }}>
      <input type="hidden" name="campaignId" value={campaignId} />
      <input type="hidden" name="contactId" value={contactId} />
      <input type="hidden" name="kind" value="sent" />
      <button type="submit" className="btn staff-wa">افتح واتساب ثم التالي</button>
    </form>
  )
}
