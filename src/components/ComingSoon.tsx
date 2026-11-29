import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import { getDb } from '@/lib/env'
import { getSettings } from '@/lib/trips'

/** Stand-in for screens that are not built yet: sends the visitor to the phone and WhatsApp. */
export async function ComingSoon({ title, text }: { title: string; text: string }) {
  const settings = await getSettings(await getDb())
  const phone = settings.phone ?? ''
  const digits = phone.replace(/\D/g, '')
  return (
    <>
      <SiteHeader />
      <main className="notice wrap">
        <h1 className="h" style={{ fontSize: 34 }}>{title}</h1>
        <p className="soft">{text}</p>
        <div className="cta-row">
          <a className="btn" href={`https://wa.me/${digits}`}>راسلنا على واتساب</a>
          <a className="ghost" href={`tel:+${digits}`} dir="ltr">{phone}</a>
        </div>
      </main>
      <SiteFooter settings={settings} />
    </>
  )
}
