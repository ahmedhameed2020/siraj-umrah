'use client'

import { ErrorView } from '@/components/StatusPages'

/** A pilgrim/visitor page failed while loading; worded in the page's language (the layout's I18nProvider). */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView reset={reset} />
}
