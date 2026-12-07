import { describe, expect, test } from 'vitest'
import type { ProgressRow } from '@/lib/pipeline'
import { stageGroups, stageTags } from '@/lib/pipelineView'

const row = (o: Partial<ProgressRow>): ProgressRow => ({
  pilgrim_id: 'p', name_ar: 'محمد', gender: 'male', is_lead: 1, booking_id: 'b', number: 'SH-1218-001', service: 'trip_visa', lead_name: 'محمد', lead_phone: '+97455500147',
  docs: 'done', docs_missing: 0, visa: 'none', paid: 'none', placed: false, has_room: false, has_bus: false, bus_no: null, visa_need: 'campaign', visa_doc: 'missing', stage: 'docs', ...o,
})

describe('stage groups', () => {
  test('pilgrims of one stage are grouped by booking, in booking order, with only that stage’s members', () => {
    const rows = [
      row({ pilgrim_id: 'a1', booking_id: 'A', number: 'SH-1', docs: 'missing', docs_missing: 2 }),
      row({ pilgrim_id: 'b1', booking_id: 'B', number: 'SH-2', lead_name: 'سالم', name_ar: 'سالم', docs: 'review' }),
      row({ pilgrim_id: 'a2', booking_id: 'A', number: 'SH-1', is_lead: 0, name_ar: 'فاطمة', gender: 'female', docs: 'unclear' }),
      row({ pilgrim_id: 'a3', booking_id: 'A', number: 'SH-1', is_lead: 0, stage: 'visa' }),
    ]
    const groups = stageGroups(rows, 'docs')
    expect(groups.map((g) => [g.booking_id, g.people.map((p) => p.pilgrim_id)])).toEqual([['A', ['a1', 'a2']], ['B', ['b1']]])
    expect(groups[0].tags).toEqual(['missing', 'unclear'])
    expect(groups[0].note).toBe('ينقص مستندان · صورة غير واضحة')
    expect(groups[1].note).toBe('للمراجعة')
  })

  test('each stage has its own tags to narrow the list, counted in people', () => {
    const rows = [
      row({ pilgrim_id: '1', stage: 'visa', visa: 'applied' }), row({ pilgrim_id: '2', stage: 'visa', visa: 'none', booking_id: 'c' }),
      row({ pilgrim_id: '3', stage: 'place', has_room: true, has_bus: false }), row({ pilgrim_id: '4', stage: 'place', booking_id: 'd' }),
    ]
    expect(stageTags(rows, 'visa')).toEqual([{ key: 'none', label: 'لم تُقدَّم', count: 1 }, { key: 'applied', label: 'قُدِّمت', count: 1 }])
    expect(stageTags(rows, 'place')).toEqual([{ key: 'no_room', label: 'بدون غرفة', count: 1 }, { key: 'no_bus', label: 'بدون حافلة', count: 2 }])
    expect(stageGroups(rows, 'visa')[0].note).toBe('قُدِّمت')
    expect(stageGroups(rows, 'place').map((g) => g.note)).toEqual(['بدون حافلة', 'بدون غرفة ولا حافلة'])
  })

  test('a group knows the words to search it by: names, booking number and phone, in any digits', () => {
    const [g] = stageGroups([row({ pilgrim_id: '1', name_ar: 'فاطمة علي', number: 'SH-1218-004', lead_phone: '+974 5550 0147' })], 'docs')
    expect(g.search).toContain('فاطمة علي')
    expect(g.search).toContain('sh 1218 004')
    expect(g.search).toContain('97455500147')
  })
})
