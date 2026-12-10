// DRAFT — machine translation, needs human review (Phase 3)
import type { Dict } from '../types'

export const common = {
  brand: {
    full: 'Siraj Al-Haramain Umrah Campaign',
    name: 'Siraj Al-Haramain',
    short: 'Siraj Al-Haramain',
  },
  meta: {
    title: 'Siraj Al-Haramain Umrah Campaign',
    titleTemplate: '%s · Siraj Al-Haramain',
    description: 'Umrah by bus from Doha. Register from your phone and follow your booking and visa.',
    ogAlt: 'From Doha to the Two Holy Mosques: Umrah by bus with Siraj Al-Haramain',
  },
  actions: {
    back: 'Back',
    retry: 'Try again',
    home: 'Home page',
    close: 'Close',
    signIn: 'Sign in',
    register: 'Register now',
    myBooking: 'My booking',
    guide: 'Pilgrim guide',
    print: 'Print or save as PDF',
  },
  errors: {
    title: 'This page could not open',
    text: 'Something went wrong while loading it. Try again in a moment; if it keeps happening, contact the campaign office.',
    notFoundTitle: 'Page not found',
    notFoundText: 'The link may have changed or been mistyped. Choose where to go from here.',
    usefulLinks: 'Useful links',
  },
  lang: {
    label: 'Language',
    choose: 'Choose a language',
    current: 'Language: {name}',
    change: 'Change language',
  },
  count: {
    people: { zero: 'No one', one: '1 person', other: '{count} people' },
    days: { one: '1 day', other: '{count} days' },
  },
} satisfies Dict['common']
