// DRAFT — machine translation, needs human review (Phase 3)
import type { Dict } from '../types'

export const push = {
  nightBefore: {
    title: 'Your trip is tomorrow, in sha Allah',
    body: 'We meet tomorrow at the campaign office. Check the packing list before you sleep: passport, ihram and medicines.',
    bus: 'Coach {n}',
    time: 'leaves at {time}',
    seat: 'your seat {n}',
    join: ', ',
    tail: 'Check the packing list before you sleep.',
  },
  miqat: {
    title: 'We are approaching the miqat',
    body: 'Get ready for ihram: put on your ihram, make the intention for Umrah at the miqat and say “Labbayka ‘Umrah”. The Umrah companion is with you step by step.',
  },
  busChange: {
    title: 'Coach {bus} has a new departure time',
    bodyTime: 'New departure time: {time}. Details in “My booking”.',
    body: 'The departure time has changed. Details in “My booking”.',
  },
  review: {
    title: 'Welcome home, praise be to Allah',
    body: 'May Allah accept your Umrah. Tell us what you thought of the trip; it helps us, and helps others choose.',
  },
  /** Automatic countdown (ADR-013): a week and three days before departure, and two hours before the bus. */
  countdown: {
    title7: 'One week until your trip',
    title3: '3 days until your trip',
    needs: 'Your booking still needs: {items}. Finish it in “Booking”.',
    docs: 'documents',
    pay: 'the remaining payment',
    and: ' and ',
    ready7: 'Your papers are complete. Check the packing list in “Guide”.',
    ready3: 'Pack your bag: Ihram, medicines, a charger. Your card and documents are in “Wallet”.',
  },
  busSoon: {
    title: 'Bus {bus} leaves at {time}',
    body: 'About two hours to go. Your boarding card is in “Wallet”.',
  },
} satisfies Dict['push']
