'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { useT } from '@/i18n/client'

const PATHS = {
  home: 'M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5M10 20v-5h4v5',
  trip: 'M5 16.5V7a2.5 2.5 0 0 1 2.5-2.5h9A2.5 2.5 0 0 1 19 7v9.5M5 12h14M4 16.5h16M7.5 19.5v-3M16.5 19.5v-3',
  rites: 'M12 21a9 9 0 1 0-9-9M12 16.5A4.5 4.5 0 1 0 7.5 12M3 12v5M7.5 12v3',
  duas: 'M4 5.5c3-1.5 5.5-1 8 1 2.5-2 5-2.5 8-1V19c-3-1.5-5.5-1-8 1-2.5-2-5-2.5-8-1zM12 6.5V20',
  more: 'M4 7h16M4 12h16M4 17h10',
  back: 'M9 5l7 7-7 7', // points right: back in Arabic; mirrored for English
  next: 'M15 5l-7 7 7 7',
  save: 'M7 4h10v16l-5-4-5 4z',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  share: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7',
  note: 'M5 19l1-4L16 5l3 3L9 18zM13 8l3 3',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.5 4.5',
  phone: 'M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 6a2 2 0 0 1 2-2',
  offline: 'M12 4v10M8 10.5l4 4 4-4M5 19h14',
  bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  close: 'M6 6l12 12M18 6L6 18',
  text: 'M4 18L9 6l5 12M5.8 14h6.4M15 18l3-7 3 7M16 16h4',
  undo: 'M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3',
  pause: 'M9 6v12M15 6v12',
  play: 'M8 5.5v13l11-6.5z',
} as const
export type IconName = keyof typeof PATHS
export function Icon({ name, size = 24, fill = false }: { name: IconName; size?: number; fill?: boolean }) {
  return <svg className={name === 'back' || name === 'next' ? 'i-dir' : undefined} width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={name === 'dots' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
}

/** A bottom sheet on the browser's own <dialog>: focus, Escape and Android's back button close it. */
export function Sheet({ open, onClose, title, tall = false, children }: { open: boolean; onClose: () => void; title: string; tall?: boolean; children: ReactNode }) {
  const { t } = useT()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className={`ga-sheet${tall ? ' tall' : ''}`} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      {open && <div className="ga-sheet-in">
        <header><h2>{title}</h2><button type="button" className="ga-ib" onClick={onClose} aria-label={t('guide.app.close')}><Icon name="close" /></button></header>
        {children}
      </div>}
    </dialog>
  )
}

/** A row of an inset list: icon, words, and where it leads. */
export function Row({ icon, title, hint, href, onClick, end, tone }: { icon?: IconName; title: ReactNode; hint?: ReactNode; href?: string; onClick?: () => void; end?: ReactNode; tone?: 'bad' }) {
  const inner = <>{icon && <i className={tone}><Icon name={icon} size={22} /></i>}<span><b>{title}</b>{hint && <small>{hint}</small>}</span>{end ?? <em><Icon name="next" size={18} /></em>}</>
  return <li>{href ? <a href={href} onClick={onClick}>{inner}</a> : <button type="button" onClick={onClick}>{inner}</button>}</li>
}
