import Link from 'next/link'
import type { ReactNode } from 'react'

/*
 * The staff panel's form kit. Plain markup and CSS (fx-*) so every form still works without script;
 * the few pieces that need script (DateField, SaveBar) live in FormClient.tsx.
 */

/** Page title row: a way back, the title with an optional status pill, a line under it, and the page's own buttons. */
export function PageHead({ back, title, pill, sub, actions }: {
  back?: { href: string; label: string }; title: string; pill?: { text: string; tone?: 'ok' | 'warn' | 'off' }; sub?: ReactNode; actions?: ReactNode
}) {
  return (
    <header className="fx-head">
      <div className="fx-head-main">
        {back && <Link className="fx-crumb" href={back.href}>{back.label} ›</Link>}
        <h1 className="h">{title}{pill && <span className={`fx-pill ${pill.tone ?? 'ok'}`}>{pill.text}</span>}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="fx-head-actions">{actions}</div>}
    </header>
  )
}

/** A titled part of a form: what it is about on one side, its fields on the other. */
export function Section({ title, hint, id, children, aside }: { title: string; hint?: ReactNode; id?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="fx-sec" id={id}>
      <header><h2>{title}</h2>{hint && <p>{hint}</p>}{aside}</header>
      <div className="fx-body">{children}</div>
    </section>
  )
}

/** A label, the control, and a hint or an error under it. `size` sets how wide it may grow in a row. */
export function Field({ label, hint, error, children, size, as = 'label' }: {
  label: ReactNode; hint?: ReactNode; error?: string | false; children: ReactNode; size?: 's' | 'm' | 'l'; as?: 'label' | 'div'
}) {
  const Tag = as
  return (
    <Tag className={`fx-field${size ? ` ${size}` : ''}${error ? ' bad' : ''}`}>
      <span className="fx-label">{label}</span>
      {children}
      {error ? <small className="fx-err">{error}</small> : hint ? <small className="fx-hint">{hint}</small> : null}
    </Tag>
  )
}

/** Fields side by side on a wide screen, stacked on a phone. */
export const Row = ({ children }: { children: ReactNode }) => <div className="fx-row">{children}</div>

/** A number with its unit inside the box: «575 ر.ق», «49 مقعدًا». */
export function Affix({ unit, ...input }: { unit: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <span className="fx-affix"><input type="text" inputMode="numeric" dir="ltr" {...input} /><em>{unit}</em></span>
}

/** On or off, as a switch. Posts `value` (default 1) when on, like a checkbox. */
export function Switch({ name, label, hint, defaultChecked, value = '1' }: { name: string; label: ReactNode; hint?: ReactNode; defaultChecked?: boolean; value?: string }) {
  return (
    <label className="fx-switch">
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" name={name} value={value} defaultChecked={defaultChecked} />
    </label>
  )
}

/** A few choices, all in view (instead of a drop-down). */
export function Segmented({ name, options, defaultValue, label }: { name: string; label: string; defaultValue?: string; options: { value: string; label: string; hint?: string }[] }) {
  return (
    <fieldset className="fx-seg-wrap">
      <legend className="fx-label">{label}</legend>
      <div className="fx-seg">
        {options.map((o) => (
          <label key={o.value} title={o.hint}>
            <input type="radio" name={name} value={o.value} defaultChecked={o.value === defaultValue} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      {options.some((o) => o.hint) && <small className="fx-hint fx-seg-hints">{options.filter((o) => o.hint).map((o) => <span key={o.value} data-for={o.value}><b>{o.label}:</b> {o.hint}</span>)}</small>}
    </fieldset>
  )
}

/** Several can be on at once: chips that tick. Each posts its own name. */
export function Chips({ label, items, error }: { label: string; error?: string | false; items: { name: string; label: string; defaultChecked?: boolean; value?: string }[] }) {
  return (
    <fieldset className={`fx-chips-wrap${error ? ' bad' : ''}`}>
      <legend className="fx-label">{label}</legend>
      <div className="fx-chips">
        {items.map((i) => (
          <label key={i.name}><input type="checkbox" name={i.name} value={i.value ?? '1'} defaultChecked={i.defaultChecked} /><span>{i.label}</span></label>
        ))}
      </div>
      {error && <small className="fx-err">{error}</small>}
    </fieldset>
  )
}

/** A whole-form message: saved, or what to fix. */
export function Notice({ tone, children }: { tone: 'ok' | 'bad'; children: ReactNode }) {
  return <div className={`fx-notice ${tone}`} role={tone === 'ok' ? 'status' : 'alert'}>{children}</div>
}

/** A page's separate parts as tabs (plain links, so each part keeps its own address). */
export function PageTabs({ tabs, current }: { tabs: { id: string; label: string; href: string; badge?: string }[]; current: string }) {
  return (
    <nav className="fx-tabs" aria-label="أقسام الصفحة">
      {tabs.map((t) => <Link key={t.id} href={t.href} aria-current={t.id === current ? 'page' : undefined}>{t.label}{t.badge && <small>{t.badge}</small>}</Link>)}
    </nav>
  )
}
