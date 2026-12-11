import { GuardPrintButton } from '@/components/GuardPrintButton'

/** What `guardCard()` in src/lib/lost.ts returns: who the pilgrim is, where they sleep, whom to call. */
export interface GuardCardData {
  name: string; campaign: string; hotel: string | null; room: string | null
  supervisor: { name: string; phone: string } | null; office: string | null
}

const WORDS = {
  title: 'بطاقة الإرشاد', hint: 'اعرضها على أي حارس أو موظف',
  ask: { ar: 'أنا تائه، أرجو الاتصال بـ', en: 'I am lost, please call', ur: 'میں راستہ بھول گیا ہوں، براہ کرم اس نمبر پر کال کریں' },
  office: 'مكتب الحملة · Office', name: 'الاسم · Name', group: 'الحملة · Group', hotel: 'الفندق · Hotel', room: 'الغرفة · Room',
  print: 'اطبع البطاقة أو احفظها',
}

/**
 * The card a lost pilgrim shows a guard, in Arabic, English and Urdu. Shared by «تُهت؟», the wallet and help.
 * The three lines keep their own language and direction whatever the page's language becomes.
 */
export function GuardCard({ card, id = 'guard', print = true }: { card: GuardCardData; id?: string; print?: boolean }) {
  return (
    <section className="lost-guard" aria-labelledby={`${id}-h`} id={id}>
      <h2 id={`${id}-h`}>{WORDS.title} <small>{WORDS.hint}</small></h2>
      <div className="lost-card">
        <p className="lc-ask" lang="ar" dir="rtl">{WORDS.ask.ar}</p>
        <p className="lc-ask" lang="en" dir="ltr">{WORDS.ask.en}</p>
        <p className="lc-ask" lang="ur" dir="rtl">{WORDS.ask.ur}</p>
        {card.supervisor && <p className="lc-phone"><span>{card.supervisor.name}</span><b dir="ltr">{card.supervisor.phone}</b></p>}
        {card.office && (!card.supervisor || card.office !== card.supervisor.phone) && <p className="lc-phone office"><span>{WORDS.office}</span><b dir="ltr">{card.office}</b></p>}
        <dl>
          <div><dt>{WORDS.name}</dt><dd>{card.name}</dd></div>
          <div><dt>{WORDS.group}</dt><dd>{card.campaign}</dd></div>
          {card.hotel && <div><dt>{WORDS.hotel}</dt><dd>{card.hotel}</dd></div>}
          {card.room && <div><dt>{WORDS.room}</dt><dd dir="ltr">{card.room}</dd></div>}
        </dl>
      </div>
      {print && <div className="lost-print"><GuardPrintButton target={id} label={WORDS.print} /></div>}
    </section>
  )
}
