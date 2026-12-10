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
  tools: {
    copy: 'Copy',
    copied: 'Copied ✓',
    print: 'Print / save as PDF',
  },
  upload: {
    title: 'Upload documents',
    done: 'Documents complete ✓',
    count: '{done} of {all}',
    hint: 'Take them with your phone camera now, or come back later from “My booking”. Only campaign staff can see them.',
    kind: { passport: 'Passport photo', residence: 'Residence card photo', photo: 'Personal photo', visa: 'Visa copy' },
    kindHint: {
      passport: 'The full data page, clear',
      residence: 'Qatari ID card, front side',
      photo: 'White background, face clear',
      visa: 'The full Umrah visa: a photo or a PDF file',
    },
    errors: {
      bad_file: 'This file is not a picture or a PDF. Take a photo of the document with your phone camera.',
      too_large: 'The file is larger than 8 MB. Take a photo with the camera instead of uploading a large file.',
      wrong_code: 'We could not verify the booking. Reload the page and try again.',
      locked: 'Too many attempts. Wait a quarter of an hour, then try again.',
      not_found: 'Booking not found.',
      invalid: 'The file could not be uploaded.',
      unreadable: 'This picture could not be read. Take a photo of the document directly with your phone camera.',
      offline: 'The connection dropped. Try again.',
    },
    busy: 'Uploading…',
    uploaded: '✓ Done · change',
    pick: 'Take or upload',
    note: 'Office note: {note}. Please retake it.',
  },
} satisfies Dict['common']
