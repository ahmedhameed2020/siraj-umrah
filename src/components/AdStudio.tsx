'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { QUIZ, TEMPLATES, adAngles, adFacts, captionFor, suggestToday, type AdInput, type Lang, type Template } from '@/lib/ads'
import { renderAd, type Format } from '@/lib/adRender'
import { AdmIcon } from './AdmIcon'

const FORMATS: Record<Format, { label: string; hint: string }> = {
  story: { label: 'ستوري وحالة واتساب', hint: '9:16' },
  post: { label: 'منشور', hint: '4:5' },
}

export interface Photo { key: string; src: string; thumb?: string; label: string }
interface Props { input: AdInput; photos: Photo[]; trips: { id: string; label: string }[]; coupons: { id: string; code: string; amount: number }[]; canSend: boolean
  /** Pilgrims' published words, for «قالوا عنّا». */
  quotes?: { id: string; text: string; name: string; month: string }[] }

export function AdStudio({ input: base, photos, trips, coupons, canSend, quotes = [] }: Props) {
  const [template, setTemplate] = useState<Template>(TEMPLATES[0].key)
  const [format, setFormat] = useState<Format>('story')
  const [lang, setLang] = useState<Lang>('ar')
  const [qr, setQr] = useState(true)
  const [showPrice, setShowPrice] = useState(false)
  const [own, setOwn] = useState<Photo[]>([])
  const [photoKey, setPhotoKey] = useState('')
  const [caption, setCaption] = useState<'whatsapp' | 'instagram' | 'english'>('whatsapp')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [couponId, setCouponId] = useState('')
  const [part, setPart] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const coupon = coupons.find((c) => c.id === couponId) ?? null
  const said = template === 'quote' ? quotes[part % Math.max(1, quotes.length)] ?? null : null
  const input = useMemo(() => ({ ...base, coupon: coupon ? { code: coupon.code, amount: coupon.amount } : null, quote: said ? { text: said.text, name: said.name, month: said.month } : null }), [base, coupon, said])
  const templates = TEMPLATES.filter((t) => t.key !== 'quote' || quotes.length > 0)
  const ideas = useMemo(() => suggestToday(base), [base])
  const pick = (t: Template, p = 0) => { setTemplate(t); setPart(p); setPhotoKey('') }

  const all = [...own, ...photos]
  const def = TEMPLATES.find((t) => t.key === template)!.photo
  const photo = all.find((p) => p.key === (photoKey || def)) ?? all[0]
  const facts = useMemo(() => adFacts({ ...input, showPrice }, lang), [input, showPrice, lang])
  const ad = useMemo(() => captionFor(adAngles({ ...input, showPrice }), template, input.quote), [input, showPrice, template])

  useEffect(() => {
    if (!canvas.current || !photo) return
    let stale = false
    setBusy(true); setFailed(false)
    renderAd(canvas.current, { template, format, facts, photo: photo.src, qr, part })
      .catch(() => { if (!stale) setFailed(true) })
      .finally(() => { if (!stale) setBusy(false) })
    return () => { stale = true }
  }, [template, format, facts, photo, qr, part])

  const fileName = `siraj-${input.trip.id}-${template}${template === 'quiz' || template === 'series' || template === 'quote' ? `-${part + 1}` : ''}-${format}${lang === 'en' ? '-en' : ''}.png`
  const blob = () => new Promise<Blob>((resolve, reject) => canvas.current?.toBlob((b) => (b ? resolve(b) : reject(new Error('empty'))), 'image/png'))
  const text = ad[caption]
  const download = async () => {
    const url = URL.createObjectURL(await blob())
    const a = document.createElement('a'); a.href = url; a.download = fileName; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  const share = async () => {
    const file = new File([await blob()], fileName, { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], text }) } catch { /* the person closed the share sheet */ }
    } else await download()
  }
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { /* blocked */ } }
  const addPhoto = (file?: File) => {
    if (!file) return
    const p = { key: `own-${Date.now()}`, src: URL.createObjectURL(file), label: 'صورتك' }
    setOwn((cur) => [p, ...cur]); setPhotoKey(p.key)
  }

  return (
    <div className="ad-studio">
      {trips.length > 1 && (
        <nav className="adm-trips" aria-label="الرحلة">
          {trips.map((t) => <a key={t.id} className="chip" href={`/admin/ads?trip=${encodeURIComponent(t.id)}`} aria-current={t.id === input.trip.id ? 'true' : undefined}>{t.label}</a>)}
        </nav>
      )}

      <section className="ad-ideas" aria-label="اقتراح اليوم">
        <h3>اقتراح اليوم</h3>
        <div>
          {ideas.map((i) => (
            <button key={i.title} type="button" onClick={() => pick(i.template, i.part)} aria-pressed={template === i.template && (i.part === undefined || i.part === part)}>
              <b>{i.title}</b><small>{i.why}</small>
            </button>
          ))}
        </div>
      </section>

      <div className="ad-templates" role="radiogroup" aria-label="القالب">
        {templates.map((t) => (
          <button key={t.key} type="button" role="radio" aria-checked={t.key === template} onClick={() => pick(t.key)}>
            <img src={`/media/ads/tpl-${t.key}.jpg`} alt="" />
            <span>{t.name}</span>
          </button>
        ))}
      </div>

      <div className="ad-layout">
        <div className="ad-preview">
          <canvas ref={canvas} className={`fmt-${format}${busy ? ' busy' : ''}`} aria-label="معاينة الإعلان" />
          {failed && <p className="reg-hint">تعذّر تجهيز الصورة. جرّب صورة أخرى.</p>}
          <div className="ad-actions">
            <button type="button" className="btn" onClick={share} disabled={busy}><AdmIcon name="chat" size={18} />مشاركة</button>
            <button type="button" className="back" onClick={download} disabled={busy}><AdmIcon name="download" size={18} />تحميل الصورة</button>
          </div>
          {canSend && (
            <a className="back ad-send" href={`/admin/customers/send/new?s=asked&trip=${encodeURIComponent(input.trip.id)}${coupon ? `&coupon=${coupon.id}` : ''}`}>
              <AdmIcon name="phone" size={18} />أرسله لقائمة من العملاء
            </a>
          )}
        </div>

        <div className="ad-controls">
          {template === 'quote' && quotes.length > 0 && (
            <>
              <h3>الكلام <small>منشور بموافقة أصحابه</small></h3>
              <div className="chips">
                {quotes.map((q, i) => (
                  <button key={q.id} type="button" className="chip" aria-pressed={part % quotes.length === i} onClick={() => setPart(i)}>{q.name}: {[...q.text].slice(0, 28).join('')}{[...q.text].length > 28 ? '…' : ''}</button>
                ))}
              </div>
            </>
          )}
          {(template === 'quiz' || template === 'series') && (
            <>
              <h3>{template === 'quiz' ? 'السؤال' : 'الجزء'}</h3>
              <div className="chips">
                {(template === 'quiz' ? QUIZ.map((q) => q.q) : ['١ · قبل الرحلة', '٢ · في الطريق', '٣ · وصلنا']).map((label, i) => (
                  <button key={label} type="button" className="chip" aria-pressed={part === i} onClick={() => setPart(i)}>{label}</button>
                ))}
              </div>
            </>
          )}

          <h3>المقاس</h3>
          <div className="chips">
            {(Object.keys(FORMATS) as Format[]).map((f) => <button key={f} type="button" className="chip" aria-pressed={f === format} onClick={() => setFormat(f)}>{FORMATS[f].label} <small dir="ltr">{FORMATS[f].hint}</small></button>)}
          </div>

          <h3>اللغة</h3>
          <div className="chips">
            <button type="button" className="chip" aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
            <button type="button" className="chip" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>English</button>
          </div>

          <h3>الصورة</h3>
          <div className="ad-photos">
            {all.map((p) => (
              <button key={p.key} type="button" aria-pressed={p.key === photo?.key} onClick={() => setPhotoKey(p.key)} title={p.label}>
                <img src={p.thumb ?? p.src} alt={p.label} />
              </button>
            ))}
            <label className="ad-photo-add" title="صورة من جهازك">
              <AdmIcon name="plus" size={22} /><span>من جهازك</span>
              <input type="file" accept="image/*" onChange={(e) => { addPhoto(e.target.files?.[0]); e.target.value = '' }} />
            </label>
          </div>

          <div className="ad-toggles">
            <label className="adm-check"><input type="checkbox" checked={qr} onChange={(e) => setQr(e.target.checked)} /> <span>رمز QR للتسجيل</span></label>
            <label className="adm-check"><input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} /> <span>إظهار السعر</span></label>
          </div>
          {facts.badge && <p className="reg-hint">يظهر على الإعلان تلقائيًا: «{facts.badge}».</p>}

          {coupons.length > 0 && (
            <>
              <h3>كوبون على الإعلان</h3>
              <div className="chips">
                <button type="button" className="chip" aria-pressed={!couponId} onClick={() => setCouponId('')}>بلا كوبون</button>
                {coupons.map((c) => <button key={c.id} type="button" className="chip" aria-pressed={couponId === c.id} onClick={() => setCouponId(c.id)} dir="ltr">{c.code}</button>)}
              </div>
              {coupon && <p className="reg-hint">يظهر الكود على الصورة وفي النص، ويُكتب تلقائيًا في استمارة من يفتح رابط التسجيل.</p>}
            </>
          )}

          <h3>النص المرافق</h3>
          <div className="chips">
            <button type="button" className="chip" aria-pressed={caption === 'whatsapp'} onClick={() => setCaption('whatsapp')}>واتساب</button>
            <button type="button" className="chip" aria-pressed={caption === 'instagram'} onClick={() => setCaption('instagram')}>إنستجرام وفيسبوك</button>
            <button type="button" className="chip" aria-pressed={caption === 'english'} onClick={() => setCaption('english')}>English</button>
          </div>
          <pre className="msg-preview ad-caption" dir={caption === 'english' ? 'ltr' : 'rtl'}>{text}</pre>
          <button type="button" className="back btool wide-btn" onClick={copy}><AdmIcon name="docs" size={18} /><span>{copied ? 'تم النسخ ✓' : 'انسخ النص'}</span></button>
        </div>
      </div>
    </div>
  )
}
