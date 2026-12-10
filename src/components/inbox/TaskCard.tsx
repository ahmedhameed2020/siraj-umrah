import Link from 'next/link'
import { AdmIcon, type IconName } from '@/components/AdmIcon'
import type { Task, TaskKind } from '@/lib/inbox'
import { TASK_LOOK, ago, when } from './words'

export interface Colleague { id: string; name: string }

const LOOK: Record<TaskKind, { icon: IconName; tone: string; label: string }> = {
  lost: { icon: 'pin', tone: 'red', label: 'بلاغ معتمر تائه' },
  doc: { icon: 'docs', tone: 'blue', label: 'مستند للمراجعة' },
  hold: { icon: 'clock', tone: 'amber', label: 'مهلة دفع' },
  quote: { icon: 'quote', tone: 'violet', label: 'انطباع بانتظار النشر' },
  passport: { icon: 'passport', tone: 'red', label: 'جواز ينتهي قريبًا' },
  receipt: { icon: TASK_LOOK.receipt.icon, tone: TASK_LOOK.receipt.tone, label: TASK_LOOK.receipt.label },
}

/**
 * One task from «يحتاج قرارك»: what it is, who has it, its quick action, and handing it to a colleague.
 * Every button is a plain form post, so it works without page script.
 */
export function TaskCard({ task, me, now, back, colleagues, whatsapp, canPublish, canDelegate = true }: {
  task: Task; me: string; now: number; back: string; colleagues: Colleague[]
  /** The ready wa.me link with the payment reminder, for a hold task with a phone. */
  whatsapp?: string | null
  /** Only the owner may publish a quote. */
  canPublish: boolean
  /** Taking and handing tasks over is for the office (admin, booking); a supervisor only acts on them. */
  canDelegate?: boolean
}) {
  const look = LOOK[task.kind]
  const mine = task.assignee?.id === me
  const others = canDelegate ? colleagues.filter((c) => c.id !== me) : []
  const tel = task.phone ? task.phone.replace(/[^\d+]/g, '') : ''
  const quoteId = task.kind === 'quote' ? task.key.slice('quote:'.length) : ''
  return (
    <li className={`ibx-task t-${look.tone}${task.kind === 'lost' ? ' urgent' : ''}${mine ? ' mine' : ''}`}>
      <span className="ibx-ico" aria-hidden="true"><AdmIcon name={look.icon} size={19} /></span>
      <div className="ibx-body">
        <p className="ibx-title"><b>{task.title}</b><span className="ibx-time" title={look.label}>{task.kind === 'hold' ? when(task.at, now) : ago(new Date(Math.min(Date.parse(task.at), now)).toISOString(), now)}</span></p>
        <p className="ibx-detail">{task.detail}{task.number && <> · <span dir="ltr">{task.number}</span></>}</p>
        {task.assignee && (
          <p className={`ibx-who${mine ? ' mine' : ''}`}>
            <span className="ibx-chip"><AdmIcon name="man" size={14} />{mine ? 'مُسند إليك' : `مع ${task.assignee.name}`}</span>
            {task.note && <q>{task.note}</q>}
          </p>
        )}
        <div className="ibx-actions">
          {task.kind === 'hold' && whatsapp && <a className="ibx-btn primary" href={whatsapp} target="_blank" rel="noreferrer"><AdmIcon name="chat" size={16} />ذكّره واتساب</a>}
          {task.kind === 'hold' && !whatsapp && <span className="ibx-muted">لا جوال مسجَّل</span>}
          {task.kind === 'quote' && canPublish && (task.rating ?? 5) >= 4 && (
            <form method="post" action="/admin/do/quote-publish">
              <input type="hidden" name="id" value={quoteId} />
              <input type="hidden" name="back" value={back} />
              <button className="ibx-btn primary" type="submit"><AdmIcon name="check" size={16} />انشر</button>
            </form>
          )}
          {task.kind === 'lost' && tel && <a className="ibx-btn" href={`tel:${tel}`}><AdmIcon name="phone" size={16} />اتصل بالمعتمر</a>}
          {task.kind === 'receipt' && <a className="ibx-btn primary" href={`/admin/claims/${encodeURIComponent(task.key.slice('receipt:'.length))}`} target="_blank" rel="noreferrer"><AdmIcon name="docs" size={16} />{TASK_LOOK.receipt.open}</a>}
          <Link className={`ibx-btn${task.kind === 'doc' || task.kind === 'passport' || task.kind === 'lost' ? ' primary' : ''}`} href={task.href}>
            {task.kind === 'lost' ? 'افتح البلاغات' : task.kind === 'passport' || task.kind === 'hold' ? 'افتح الحجز' : task.kind === 'receipt' ? TASK_LOOK.receipt.review : 'راجِع'}
          </Link>
          {canDelegate && !mine && (
            <form method="post" action="/admin/do/task-assign">
              <input type="hidden" name="key" value={task.key} />
              <input type="hidden" name="to" value={me} />
              <input type="hidden" name="back" value={back} />
              <button className="ibx-btn ghost" type="submit">أنا عليها</button>
            </form>
          )}
          {canDelegate && task.assignee && (
            <form method="post" action="/admin/do/task-assign">
              <input type="hidden" name="key" value={task.key} />
              <input type="hidden" name="to" value="" />
              <input type="hidden" name="back" value={back} />
              <button className="ibx-btn ghost quiet" type="submit">إلغاء التفويض</button>
            </form>
          )}
        </div>
        {others.length > 0 && (
          <details className="ibx-delegate">
            <summary>فوّض إلى…</summary>
            <form method="post" action="/admin/do/task-assign">
              <input type="hidden" name="key" value={task.key} />
              <input type="hidden" name="back" value={back} />
              <label><span>الزميل</span>
                <select name="to" required defaultValue={task.assignee && !mine ? task.assignee.id : ''}>
                  <option value="" disabled>اختر زميلًا</option>
                  {others.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label><span>ملاحظة <small>(اختيارية)</small></span>
                <input type="text" name="note" maxLength={200} placeholder="مثلًا: كلّمه قبل العصر" />
              </label>
              <button className="ibx-btn primary" type="submit">فوّض</button>
            </form>
          </details>
        )}
      </div>
    </li>
  )
}
