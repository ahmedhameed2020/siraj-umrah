import { describe, expect, test } from 'vitest'
import { rankRooms } from '@/lib/rooms'

type P = { booking_id: string; gender: 'male' | 'female' | '' }
const room = (id: string, kind: 'men' | 'women' | 'family', capacity: number, people: P[] = [], label = id) => ({ id, kind, capacity, people, label })
const me = (b = 'B1', gender: P['gender'] = 'male'): P => ({ booking_id: b, gender })

describe('rankRooms', () => {
  test('a man alone gets a men’s room first, never another family’s room by default', () => {
    const r = rankRooms([room('303', 'family', 4, [me('X', 'female'), me('X', 'male'), me('X', 'female')]), room('401', 'men', 4, [me('Y'), me('Z')]), room('202', 'men', 4)], [me()])
    expect(r.map((x) => [x.room.id, x.level])).toEqual([['401', 'best'], ['202', 'best'], ['303', 'other']])
    expect(r[2].note).toBe('فيها عائلة أخرى')
  })

  test('a mixed family goes to an empty family room or one its own people already share', () => {
    const fam = [me('B1', 'male'), me('B1', 'female')]
    const r = rankRooms([room('F1', 'family', 4, [me('X', 'female')]), room('F2', 'family', 4), room('F3', 'family', 4, [me('B1', 'female')]), room('M', 'men', 4)], fam)
    expect(r.map((x) => [x.room.id, x.level])).toEqual([['F3', 'best'], ['F2', 'best'], ['F1', 'other'], ['M', 'no']])
  })

  test('an empty family room is a fallback for one gender, after their own rooms', () => {
    const r = rankRooms([room('F', 'family', 4), room('W', 'women', 4)], [me('B1', 'female')])
    expect(r.map((x) => [x.room.id, x.level])).toEqual([['W', 'best'], ['F', 'ok']])
  })

  test('too few beds, or gender not known yet for a men’s or women’s room, is not possible', () => {
    const r = rankRooms([room('M', 'men', 2, [me('Y')]), room('F', 'family', 4)], [me('B1', ''), me('B1', 'male')])
    expect(r.find((x) => x.room.id === 'M')!.level).toBe('no')
    expect(r.find((x) => x.room.id === 'F')!.level).toBe('best')
  })

  test('someone who needs help gets the lower floor among equals', () => {
    const r = rankRooms([room('501', 'men', 4), room('201', 'men', 4)], [{ ...me(), needs_assistance: true }])
    expect(r.map((x) => x.room.id)).toEqual(['201', '501'])
  })
})
