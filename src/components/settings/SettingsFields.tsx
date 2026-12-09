import { Field } from '@/components/form/Form'
import { DateField } from '@/components/form/FormClient'
import type { FieldDef } from '@/lib/settingsAdmin'

type Kind = FieldDef['kind']

const INVALID: Record<Kind, string> = {
  text: 'القيمة غير صالحة.',
  phone: 'رقم غير صحيح. اكتبه مثل ‎+974 5555 1234‎.',
  email: 'بريد غير صحيح، مثل name@example.com.',
  url: 'رابط غير صحيح: يجب أن يبدأ بـ https://',
  date: 'تاريخ غير صحيح.',
  iban: 'رقم IBAN غير صحيح: يبدأ بـ QA ثم 27 حرفًا ورقمًا.',
  textarea: 'النص غير صالح.',
  number: 'اكتب رقمًا صحيحًا.',
}
const LTR: Kind[] = ['phone', 'email', 'url', 'iban', 'number', 'date']
const maxOf = (def: FieldDef) => def.max ?? (def.kind === 'textarea' ? 600 : 200)

/** The Arabic message for `?error=<field>:<code>` on this field, or nothing. */
export function fieldError(def: FieldDef, code: string | undefined): string | undefined {
  if (!code) return undefined
  if (code === 'required') return 'هذه الخانة مطلوبة.'
  if (code === 'too_long') return `أطول من المسموح (${maxOf(def)} حرفًا على الأكثر).`
  return INVALID[def.kind]
}

/** One setting as a labelled control: the input follows the field's kind; errors show under it. */
export function SettingField({ def, value, error }: { def: FieldDef; value: string; error?: string }) {
  const dir = def.dir ?? (LTR.includes(def.kind) ? 'ltr' : undefined)
  const common = { name: def.key, defaultValue: value, required: def.required, maxLength: maxOf(def), dir, 'aria-invalid': error ? true : undefined } as const
  const label = <>{def.label}{!def.required && <small className="set-opt"> (اختياري)</small>}</>
  if (def.kind === 'date') {
    return (
      <Field label={label} hint={def.hint} error={error} size="m" as="div">
        <DateField name={def.key} defaultValue={value} required={def.required} invalid={!!error} />
      </Field>
    )
  }
  if (def.kind === 'textarea') {
    return <Field label={label} hint={def.hint} error={error}><textarea {...common} rows={3} /></Field>
  }
  const input =
    def.kind === 'phone' ? <input {...common} type="tel" inputMode="tel" autoComplete="off" placeholder="+974 5555 1234" />
    : def.kind === 'email' ? <input {...common} type="email" inputMode="email" autoComplete="off" spellCheck={false} />
    : def.kind === 'url' ? <input {...common} type="url" inputMode="url" placeholder="https://" spellCheck={false} />
    : def.kind === 'iban' ? <input {...common} type="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="QA00 XXXX 0000 0000 0000 0000 0000 0" />
    : def.kind === 'number' ? <input {...common} type="text" inputMode="numeric" />
    : <input {...common} type="text" />
  return <Field label={label} hint={def.hint} error={error} size={def.kind === 'phone' || def.kind === 'number' ? 'm' : undefined}>{input}</Field>
}
