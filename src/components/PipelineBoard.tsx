'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import type { ProgressRow, Stage } from '@/lib/pipeline'
import { normalize, personTags, stageGroups, stageTags, type StageTag } from '@/lib/pipelineView'
import { AdmIcon } from './AdmIcon'

const NAMES: Record<Stage, string> = { docs: 'المستندات', visa: 'التأشيرة', pay: 'الدفع', place: 'التسكين', ready: 'جاهز للسفر' }
const HINTS: Record<Stage, string> = {
  docs: 'راجع المستندات المرفوعة، واطلب الناقص على واتساب.',
  visa: 'علِّم على الحجوزات ثم اختر الحالة. بعد صدورها ارفع صورة التأشيرة وطابقها من صفحة الحجز.',
  pay: 'سجِّل الدفعات من صفحة الحجز أو من قائمة المسجلين.',
  place: 'وزِّع الغرف والحافلات من صفحة التسكين.',
  ready: 'هؤلاء أكملوا كل شيء.',
}
const PAGE = 20
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join(' ')
const firstTwo = (name: string) => name.trim().split(/\s+/).slice(0, 2).join(' ')
const phoneDigits = (p: string) => p.replace(/\D/g, '')

interface Props {
  rows: ProgressRow[]; stages: Stage[]; canEdit: boolean
  initial: { stage?: string; q?: string; tag?: string }
  flash?: string | null
}

export function PipelineBoard({ rows, stages, canEdit, initial, flash }: Props) {
  const firstBusy = stages.find((s) => rows.some((r) => r.stage === s)) ?? stages[0]
  const [stage, setStage] = useState<Stage>(stages.includes(initial.stage as Stage) ? (initial.stage as Stage) : firstBusy)
  const [q, setQ] = useState(initial.q ?? '')
  const [tag, setTag] = useState<StageTag | ''>((initial.tag as StageTag) ?? '')
  const [shown, setShown] = useState(PAGE)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<Set<string>>(new Set())

  useEffect(() => {
    const url = new URL(location.href)
    const set = (k: string, v: string) => (v ? url.searchParams.set(k, v) : url.searchParams.delete(k))
    set('stage', stage); set('q', q.trim()); set('tag', tag)
    for (const k of ['done', 'error']) url.searchParams.delete(k)
    history.replaceState(history.state, '', url)
  }, [stage, q, tag])

  const tags = useMemo(() => stageTags(rows, stage), [rows, stage])
  const groups = useMemo(() => stageGroups(rows, stage), [rows, stage])
  const words = normalize(q).split(' ').filter(Boolean)
  const list = groups.filter((g) => (!tag || g.tags.includes(tag)) && words.every((w) => g.search.includes(w)))
  const people = (g: (typeof list)[number]) => (tag ? g.people.filter((p) => personTags(p, stage).includes(tag)) : g.people)
  const bulk = stage === 'visa' && canEdit
  const pickedHere = [...picked].filter((id) => rows.some((r) => r.pilgrim_id === id && r.stage === stage))

  const go = (s: Stage) => { setStage(s); setTag(''); setShown(PAGE); setPicked(new Set()); setOpen(new Set()) }
  const toggle = (ids: string[], on: boolean) => setPicked((cur) => { const next = new Set(cur); for (const id of ids) on ? next.add(id) : next.delete(id); return next })
  const allIds = list.flatMap((g) => people(g).map((p) => p.pilgrim_id))
  const back = () => (typeof location === 'undefined' ? '' : `${location.pathname}${location.search}`)

  return (
    <>
      {flash && <p className="adm-ok" role="status">{flash}</p>}
      <nav className="pipe-nav" aria-label="المرحلة">
        {stages.map((s) => {
          const n = rows.filter((r) => r.stage === s).length
          return (
            <button key={s} type="button" className={`st-${s}`} aria-current={s === stage ? 'true' : undefined} onClick={() => go(s)}>
              <b>{n}</b>{NAMES[s]}
            </button>
          )
        })}
      </nav>

      <p className="pipe-hint">{HINTS[stage]}</p>

      <div className="btools">
        <label className="bsearch">
          <AdmIcon name="search" size={18} />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE) }} placeholder="ابحث بالاسم أو رقم الحجز أو الجوال" aria-label="بحث" enterKeyHint="search" />
          {q && <button type="button" onClick={() => setQ('')} aria-label="مسح البحث"><AdmIcon name="close" size={16} /></button>}
        </label>
        {stage === 'place' && <Link className="back btool" href="/admin/rooms"><AdmIcon name="bed" size={18} /><span>التسكين</span></Link>}
      </div>
      {tags.length > 1 && (
        <nav className="chips bchips" aria-label="تصفية">
          <button type="button" className="chip" aria-pressed={!tag} onClick={() => setTag('')}>الكل <b>{rows.filter((r) => r.stage === stage).length}</b></button>
          {tags.map((t) => <button key={t.key} type="button" className="chip" aria-pressed={tag === t.key} onClick={() => { setTag(tag === t.key ? '' : t.key); setShown(PAGE) }}>{t.label} <b>{t.count}</b></button>)}
        </nav>
      )}

      {groups.length === 0 && <p className="adm-empty">لا أحد في «{NAMES[stage]}».</p>}
      {groups.length > 0 && list.length === 0 && <div className="adm-empty">لا نتائج. <button type="button" className="linkish" onClick={() => { setQ(''); setTag('') }}>عرض الكل</button></div>}
      {list.length > 0 && <p className="bcount">{list.length} {list.length === 1 ? 'حجز' : 'حجوزات'} · {list.reduce((n, g) => n + people(g).length, 0)} معتمرًا</p>}

      <form method="post" action="/admin/do/visa-set" className="pipe-form" onSubmit={(e) => {
        if (!pickedHere.length) { e.preventDefault(); return }
        // Come back to the same stage, search and filter.
        const field = e.currentTarget.elements.namedItem('back') as HTMLInputElement | null
        if (field) field.value = back()
      }}>
        <input type="hidden" name="back" defaultValue="/admin/bookings?view=pipeline&stage=visa" />
        {pickedHere.map((id) => <input key={id} type="hidden" name="pilgrimId" value={id} />)}
        <ul className="pgroups">
          {list.slice(0, shown).map((g) => {
            const mine = people(g)
            const ids = mine.map((p) => p.pilgrim_id)
            const all = ids.every((id) => picked.has(id))
            const some = !all && ids.some((id) => picked.has(id))
            const expanded = open.has(g.booking_id)
            return (
              <li key={g.booking_id} className={all || some ? 'on' : undefined}>
                <div className="pg-row">
                  {bulk && <input type="checkbox" name="pick" checked={all} ref={(el) => { if (el) el.indeterminate = some }} onChange={(e) => toggle(ids, e.target.checked)} aria-label={`اختيار حجز ${g.lead_name}`} />}
                  <Link className="pg-main" href={`/admin/bookings/${g.booking_id}${stage === 'docs' || (stage === 'visa' && g.tags.some((t) => t === 'upload' || t === 'verify' || t === 'mismatch')) ? '?tab=docs' : stage === 'pay' ? '?tab=pay' : ''}`}>
                    <i className="avatar" aria-hidden="true">{initials(g.lead_name)}</i>
                    <span className="pg-text">
                      <strong><span>{g.lead_name}</span>{mine.length > 1 && <em>{mine.length} أفراد</em>}</strong>
                      <span className="pg-sub">
                        <span className={`tag${stage === 'ready' ? ' paid' : g.tags.includes('unclear') || g.tags.includes('rejected') ? ' cancelled' : ''}`}>{g.note}</span>
                        <small><span dir="ltr">{g.number}</span>{mine.length > 1 && <> · {mine.map((p) => firstTwo(p.name_ar)).slice(0, 3).join('، ')}{mine.length > 3 ? '…' : ''}</>}</small>
                      </span>
                    </span>
                  </Link>
                  {g.lead_phone && stage !== 'ready' && <a className="pg-wa" href={`https://wa.me/${phoneDigits(g.lead_phone)}`} target="_blank" rel="noopener noreferrer" aria-label={`واتساب ${g.lead_name}`}><AdmIcon name="chat" size={17} /></a>}
                  {bulk && mine.length > 1 && <button type="button" className="pg-more" onClick={() => setOpen((cur) => { const n = new Set(cur); expanded ? n.delete(g.booking_id) : n.add(g.booking_id); return n })} aria-expanded={expanded}>الأفراد</button>}
                </div>
                {bulk && expanded && (
                  <ul className="pg-people">
                    {mine.map((p) => (
                      <li key={p.pilgrim_id}>
                        <label className="adm-check"><input type="checkbox" name="pick" checked={picked.has(p.pilgrim_id)} onChange={(e) => toggle([p.pilgrim_id], e.target.checked)} /> <span>{p.name_ar}</span> <small>{p.visa === 'applied' ? 'قُدِّمت' : p.visa === 'rejected' ? 'رُفضت' : 'لم تُقدَّم'}</small></label>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
        {list.length > shown && (
          <button type="button" className="back wide pg-load" onClick={() => setShown((n) => n + PAGE)}>عرض المزيد ({list.length - shown})</button>
        )}
        {bulk && list.length > 0 && (
          <div className={`pipe-bulk${pickedHere.length ? ' has' : ''}`}>
            <label className="pick-all"><input type="checkbox" checked={allIds.length > 0 && allIds.every((id) => picked.has(id))} onChange={(e) => toggle(allIds, e.target.checked)} />{pickedHere.length ? `${pickedHere.length} مختار` : `تحديد الكل (${allIds.length})`}</label>
            {pickedHere.length > 0 && (
              <>
                <button className="back" type="submit" name="status" value="applied">قُدِّمت</button>
                <button className="btn" type="submit" name="status" value="issued">صدرت</button>
                <button className="back danger" type="submit" name="status" value="rejected">رُفضت</button>
              </>
            )}
          </div>
        )}
      </form>
    </>
  )
}
