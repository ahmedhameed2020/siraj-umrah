import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { RootDocument, baseMetadata, baseViewport } from '@/components/RootDocument'
import { trFor } from '@/i18n/server'

/** Root layout of the staff panel (/admin): always Arabic, right to left (ADR-011). admin/layout.tsx adds the panel chrome. */
export const metadata: Metadata = baseMetadata(trFor('ar'))
export const viewport: Viewport = baseViewport

export default function StaffRootLayout({ children }: { children: ReactNode }) {
  return <RootDocument locale="ar" dir="rtl">{children}</RootDocument>
}
