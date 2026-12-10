'use client'

import { ErrorView } from '@/components/StatusPages'

/** A staff page failed while loading (always Arabic). */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView reset={reset} />
}
