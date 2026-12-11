'use client'

/**
 * Prints the guidance card alone, on one page, whatever page it sits on (help, wallet, «تُهت؟»):
 * a copy of the card goes into #print-root, everything else is hidden while printing, and the copy is removed after.
 */
export function GuardPrintButton({ target, label }: { target: string; label: string }) {
  const print = () => {
    const card = document.querySelector(`#${CSS.escape(target)} .lost-card`)
    if (!card) { window.print(); return }
    document.getElementById('print-root')?.remove()
    const root = document.createElement('div')
    root.id = 'print-root'
    root.appendChild(card.cloneNode(true))
    document.body.appendChild(root)
    const html = document.documentElement
    html.classList.add('print-guard')
    const done = () => { html.classList.remove('print-guard'); root.remove(); window.removeEventListener('afterprint', done) }
    window.addEventListener('afterprint', done)
    // Left in place if afterprint never fires (some phones): #print-root is hidden on screen and replaced on the next print.
    window.print()
  }
  return <button type="button" className="btn" onClick={print}>{label}</button>
}
