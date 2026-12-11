import type { ReactNode } from 'react'
import { roomLabel, serviceLabel } from '@/lib/admin'
import { nights, type Contract, type Stay } from '@/lib/contracts'
import { genderLabel, money } from '@/lib/format'
import { verifyUrl } from '@/lib/qr'
import type { RoomType } from '@/lib/rules'
import { Paper, type Settings } from './Paper'

/** 2026-12-18 → 18/12/2026, as the office writes dates. */
const dmy = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '')
/** When the pilgrim agreed, in Qatar time: «03/12/2026 · 4:05 م». */
const at = (iso: string) => {
  const q = new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString()
  const h = Number(q.slice(11, 13))
  return `${dmy(q.slice(0, 10))} · ${h % 12 || 12}:${q.slice(14, 16)} ${h < 12 ? 'ص' : 'م'}`
}
/** The Umrah season, as the Hijri year of the trip: «1448». */
export function season(date: string): string {
  try { return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric' }).format(new Date(`${date}T12:00:00Z`)).replace(/\D/g, '') } catch { return '' }
}
const or = (v: string | null | undefined) => (v && v.trim() ? v : '—')
/** The first party as the office writes it on its own contract and vouchers (owner, 11 Dec 2026). */
const CONTRACT_EMAIL = 'sirajalharamayn@gmail.com'
const CONTRACT_ADDRESS = 'أبو هامور، شارع السوق المركزي، بجوار مركز مسيمير الصحي، الدوحة'
const STAY_LABELS = ['اسم الفندق', 'التصنيف', 'البعد عن الحرم', 'العنوان', 'من تاريخ', 'إلى تاريخ', 'مدة الإقامة']
const voidMark = (status: string) => (status === 'cancelled' ? 'ملغي' : status === 'expired' ? 'منتهي' : undefined)

function Part({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <section className="ct-part">
      <h3><span className="ct-n">{n}</span>{title}</h3>
      {children}
    </section>
  )
}
/** Label/value cells, two pairs to a row on paper and one on a phone. */
function Grid({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="ct-grid">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}
const ltr = (v: string | null | undefined) => (v && v.trim() ? <bdi dir="ltr">{v}</bdi> : '—')

/**
 * The contract between the campaign and one pilgrim, laid out after the office's Word contract:
 * the two parties, the Umrah and its cost, travel there and back, and lodging. No clauses, by the owner's choice.
 * Amounts show for the owner and the pilgrim only.
 */
export function ContractPaper({ c, settings, withMoney }: { c: Contract; settings: Settings; withMoney: boolean }) {
  const { pilgrim: p, booking: b, details: d } = c
  const email = settings.contract_email || CONTRACT_EMAIL
  const frame = { ...settings, email, office_address: settings.contract_address || CONTRACT_ADDRESS }
  const mobiles = [settings.phone, settings.phone_4 || '+974 7797 7624'].filter(Boolean)
  const lines = [settings.phone_3, settings.phone_2].filter(Boolean)
  const stayCol = (s: Stay | null): ReactNode[] => {
    if (!s) return []
    const n = nights(s.from, s.to)
    return [or(s.hotel), or(s.stars), or(s.distance), or(s.address), ltr(dmy(s.from)), ltr(dmy(s.to)), n ? `${n} ${n > 10 ? 'ليلة' : n > 2 ? 'ليالٍ' : n === 2 ? 'ليلتان' : 'ليلة'}` : '—']
  }
  const mk = stayCol(d.makkah), md = stayCol(d.madinah)
  const s = season(c.trip.depart_date)

  return (
    <Paper title="عقد خدمات العمرة" number={c.number} date={dmy(b.created_at.slice(0, 10))} verify={verifyUrl('k', p.id)} settings={frame} void={voidMark(b.status)}
      sign={[
        { label: 'الطرف الأول', name: 'حملة سراج الحرمين للعمرة', foot: 'التوقيع والختم' },
        { label: 'الطرف الثاني', name: p.name_ar, mark: c.accepted ? <span className="ct-ok">✓ وافق إلكترونيًا</span> : undefined,
          foot: c.accepted ? <>بتاريخ <bdi>{at(c.accepted.at)}</bdi>{c.accepted.by && <> · بواسطة {c.accepted.by}</>}</> : 'التوقيع' },
      ]}>
      <div className="ct-title">
        <b>عقد خدمات العمرة{s && <> لموسم {s}هـ</>}</b>
        <span>بين حملة سراج الحرمين للعمرة والمعتمر الموضّح اسمه أدناه</span>
      </div>

      <div className="ct-parties">
        <Part n="١" title="الطرف الأول: الحملة">
          <Grid rows={[
            ['اسم الحملة', 'حملة سراج الحرمين للعمرة'],
            ['العنوان', or(frame.office_address)],
            ['الجوال', <span className="ct-nums" key="m">{mobiles.map((x) => <bdi key={x} dir="ltr">{x}</bdi>)}</span>],
            ['الهاتف', <span className="ct-nums" key="l">{lines.map((x) => <bdi key={x} dir="ltr">{x}</bdi>)}</span>],
            ['البريد الإلكتروني', ltr(email)],
          ]} />
        </Part>
        <Part n="٢" title="الطرف الثاني: المعتمر">
          <Grid rows={[
            ['الاسم', <span key="n"><b>{p.name_ar}</b>{p.name_en && <small dir="ltr">{p.name_en}</small>}</span>],
            ['الجنسية', or(p.nationality)],
            [p.qid ? 'رقم البطاقة' : 'رقم الجواز', ltr(p.qid || p.passport_no)],
            ['الجوال', ltr(p.phone)],
            ['الجنس', or(genderLabel(p.gender as never))],
            ['العنوان', or(p.address ?? 'دولة قطر')],
          ]} />
        </Part>
      </div>

      <Part n="٣" title="صنف العمرة والتكلفة">
        <Grid rows={[
          ['صنف العمرة', serviceLabel(b.service as never)],
          ...(b.room_type ? [['السكن', `غرفة ${roomLabel(b.room_type as RoomType)}`] as [string, string]] : []),
          ...(withMoney ? [
            ['التكلفة', c.price == null ? 'تُحدَّد عند التأكيد' : <b className="ct-price" key="p">{money(c.price)}&nbsp;<small>ريال قطري</small></b>],
            ['السداد', c.paid === 'full' ? 'الدفع الكامل' : c.paid === 'part' ? 'دفعة مقدّمة والباقي قبل السفر' : 'لم يُسدَّد بعد'],
          ] as [string, ReactNode][] : []),
        ]} />
      </Part>

      <Part n="٤" title="رحلة الذهاب والعودة">
        <table className="ct-table">
          <thead><tr><th></th><th>الذهاب</th><th>العودة</th></tr></thead>
          <tbody>
            <tr><th>التاريخ</th><td>{ltr(dmy(d.go.date))}</td><td>{ltr(dmy(d.back.date))}</td></tr>
            <tr><th>التوقيت</th><td>{or(d.go.time)}</td><td>{or(d.back.time)}</td></tr>
            <tr><th>الشركة الناقلة</th><td>{or(d.go.carrier)}</td><td>{or(d.back.carrier)}</td></tr>
            {(d.go.flight_no || d.back.flight_no) && <tr><th>رقم الرحلة</th><td>{ltr(d.go.flight_no)}</td><td>{ltr(d.back.flight_no)}</td></tr>}
          </tbody>
        </table>
        {(d.vehicle || d.tickets) && <Grid rows={[...(d.vehicle ? [['وسيلة السفر', d.vehicle] as [string, string]] : []), ...(d.tickets ? [['التذاكر', d.tickets] as [string, string]] : [])]} />}
      </Part>

      <Part n="٥" title="بيانات الإقامة">
        {d.madinah ? (
          <table className="ct-table">
            <thead><tr><th></th><th>مكة المكرمة</th><th>المدينة المنورة</th></tr></thead>
            <tbody>{STAY_LABELS.map((label, i) => <tr key={label}><th>{label}</th><td>{mk[i]}</td><td>{md[i]}</td></tr>)}</tbody>
          </table>
        ) : (
          <>
            <p className="ct-city">مكة المكرمة</p>
            <Grid rows={STAY_LABELS.map((label, i) => [label, mk[i]] as [string, ReactNode])} />
            <p className="ct-city">المدينة المنورة: <span>لا يوجد</span></p>
          </>
        )}
      </Part>

      {d.notes && <Part n="٦" title="ملاحظات"><p className="ct-notes">{d.notes}</p></Part>}

    </Paper>
  )
}
