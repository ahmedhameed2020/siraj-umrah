import type { PersonInput, RegistrationInput } from '@/lib/registration'

export const TRIP_ID = 'trip-2026-12-18'

export function person(overrides: Partial<PersonInput> = {}): PersonInput {
  return {
    name_ar: 'محمد أحمد عبد الله', name_en: 'Mohamed Ahmed Abdullah', nationality: 'مصري', gender: 'male',
    birth_date: '1980-05-01', qid: '28481800123', passport_no: 'A12345678', passport_expiry: '2031-03-01',
    phone: '+97455500147', has_whatsapp: true, emergency_name: 'أحمد (أخ)', emergency_phone: '+97455500148',
    needs_assistance: false, ...overrides,
  }
}

export function registration(overrides: Partial<RegistrationInput> = {}): RegistrationInput {
  return {
    tripId: TRIP_ID, service: 'trip_visa', roomType: 'quad', payMethod: 'fawran',
    lead: person(), companions: [], acceptedTerms: true, ...overrides,
  }
}

/** A distinct valid passport number for the nth generated person. */
export function passportNo(n: number): string {
  return `P${String(n).padStart(8, '0')}`
}
