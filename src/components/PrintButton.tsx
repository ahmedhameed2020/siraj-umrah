'use client'

import { useT } from '@/i18n/client'
import { arText } from '@/i18n/arFallback'

/** Print or save as PDF. Worded in the page's language; the staff panel (no dictionaries loaded) gets Arabic. */
export function PrintButton({ label }: { label?: string }) {
  const { t } = useT()
  const text = label ?? (t.has('common.tools.print') ? t('common.tools.print') : arText('common.tools.print'))
  return <button type="button" className="btn" onClick={() => window.print()}>{text}</button>
}
