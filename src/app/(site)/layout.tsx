import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { RootDocument, baseMetadata, baseViewport } from '@/components/RootDocument'
import { TabBar } from '@/components/TabBar'
import { getTr } from '@/i18n/server'

/**
 * Root layout of everything a pilgrim or visitor sees (ADR-011): `<html lang dir>` follows the request's language
 * (cookie → booking → Accept-Language → Arabic). URLs carry no language; the staff panel has its own root in (staff).
 */
export async function generateMetadata(): Promise<Metadata> {
  return baseMetadata(await getTr())
}

export const viewport: Viewport = baseViewport

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const { locale, dir } = await getTr()
  return <RootDocument locale={locale} dir={dir} after={<TabBar />}>{children}</RootDocument>
}
