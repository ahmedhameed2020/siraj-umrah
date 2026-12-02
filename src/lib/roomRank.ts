/** Room ranking for the placing panel: pure, so the browser can use it without the database code. */
type RoomKind = 'men' | 'women' | 'family'
const floorOf = (label: string) => (/^\d{3,}$/.test(label) ? label.slice(0, -2) : '')

export type RoomFit = 'best' | 'ok' | 'other' | 'no'
type Occupant = { booking_id: string; gender: string }

/**
 * Orders rooms for placing some people from one booking. Their own men's or women's room, or a family room
 * that is empty or already theirs, comes first; an empty family room is a fallback for one gender; a family
 * room holding another family is possible but never chosen for them; a room that breaks a rule is not possible.
 */
export function rankRooms<R extends { id: string; kind: RoomKind; capacity: number; label?: string; people: Occupant[] }>(
  rooms: R[], chosen: (Occupant & { needs_assistance?: boolean })[],
): { room: R; left: number; level: RoomFit; note?: string }[] {
  const order: Record<RoomFit, number> = { best: 0, ok: 1, other: 2, no: 3 }
  const booking = chosen[0]?.booking_id
  const mixed = chosen.some((p) => p.gender !== chosen[0]?.gender)
  const assist = chosen.some((p) => p.needs_assistance)
  const level = (r: R): { level: RoomFit; note?: string } => {
    const left = r.capacity - r.people.length
    if (!chosen.length || left < chosen.length) return { level: 'no' }
    if (r.kind !== 'family') {
      const own = r.kind === 'men' ? 'male' : 'female'
      return chosen.every((p) => p.gender === own) ? { level: 'best' } : { level: 'no' }
    }
    if (r.people.some((p) => p.booking_id !== booking)) return { level: 'other', note: 'فيها عائلة أخرى' }
    return { level: mixed || r.people.length > 0 ? 'best' : 'ok' }
  }
  const floor = (r: R) => Number(floorOf(r.label ?? '') || 0)
  return rooms.map((room) => ({ room, left: room.capacity - room.people.length, ...level(room) }))
    .sort((a, b) => order[a.level] - order[b.level] || (assist ? floor(a.room) - floor(b.room) : 0) || a.left - b.left)
}
