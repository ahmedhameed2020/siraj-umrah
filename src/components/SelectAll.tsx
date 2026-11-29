'use client'

/** Ticks or clears every checkbox in the form it sits in: the whole group in one tap. */
export function SelectAll({ label }: { label: string }) {
  return (
    <label className="pick-all">
      <input type="checkbox" onChange={(e) => e.currentTarget.form?.querySelectorAll<HTMLInputElement>('input[name="pilgrimId"]').forEach((box) => { box.checked = e.currentTarget.checked })} />
      {label}
    </label>
  )
}
