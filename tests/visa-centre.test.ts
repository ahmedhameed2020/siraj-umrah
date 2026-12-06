import { describe, expect, test } from 'vitest'
import type { ProgressRow } from '@/lib/pipeline'
import type { ApplicationRow } from '@/lib/visaApps'
import { visaCentre } from '@/lib/visaCentre'

const row = (o: Partial<ProgressRow>): ProgressRow => ({
  pilgrim_id: 'p', name_ar: 'س', gender: 'male', is_lead: 1, booking_id: 'b', number: 'SH-1', service: 'trip_visa', lead_name: 'س', lead_phone: null,
  docs: 'done', docs_missing: 0, visa: 'none', paid: 'none', placed: false, has_room: false, has_bus: false, bus_no: null, visa_need: 'campaign', visa_doc: 'missing', stage: 'visa', ...o,
})
const app = (pilgrim_id: string, status: ApplicationRow['status']): ApplicationRow => ({ id: `a-${pilgrim_id}`, pilgrim_id, status } as ApplicationRow)

describe('the visa centre sorts pilgrims from the pipeline, without its own rules', () => {
  const rows = [
    row({ pilgrim_id: 'ready' }),
    row({ pilgrim_id: 'papers', stage: 'docs', docs: 'missing', docs_missing: 2 }),
    row({ pilgrim_id: 'unpaid', stage: 'pay', paid: 'none' }),
    row({ pilgrim_id: 'queued' }),
    row({ pilgrim_id: 'unclear' }),
    row({ pilgrim_id: 'sent', visa: 'applied' }),
    row({ pilgrim_id: 'issued', visa: 'issued', visa_doc: 'match', stage: 'pay' }),
    row({ pilgrim_id: 'tomatch', visa: 'issued', visa_doc: 'uploaded' }),
    row({ pilgrim_id: 'no', visa: 'rejected' }),
    row({ pilgrim_id: 'tripOnly', service: 'trip', visa: 'na', visa_need: 'own', stage: 'docs' }),
    row({ pilgrim_id: 'bus2', bus_no: 2 }),
  ]
  const apps = [app('queued', 'queued'), app('unclear', 'uncertain'), app('sent', 'submitted')]
  const c = visaCentre(rows, apps)
  const ids = (k: keyof typeof c.sections) => c.sections[k].map((e) => e.row.pilgrim_id)

  test('each section holds the right people', () => {
    expect(ids('ready')).toEqual(['ready', 'bus2'])
    expect(ids('missing')).toEqual(['papers', 'unpaid'])
    expect(ids('processing')).toEqual(['queued', 'unclear'])
    expect(ids('submitted')).toEqual(['sent'])
    expect(ids('issued')).toEqual(['issued'])
    expect(ids('matching')).toEqual(['tomatch'])
    expect(ids('rejected')).toEqual(['no'])
    expect(c.sections.missing[1].why).toBe('بانتظار الدفع')
  })

  test('the campaign does not handle visas for a trip-only booking', () => {
    expect(Object.values(c.sections).flat().some((e) => e.row.pilgrim_id === 'tripOnly')).toBe(false)
  })

  test('a bus narrows every section; the buses found are listed', () => {
    expect(visaCentre(rows, apps, 2).sections.ready.map((e) => e.row.pilgrim_id)).toEqual(['bus2'])
    expect(c.buses).toEqual([2])
  })
})
