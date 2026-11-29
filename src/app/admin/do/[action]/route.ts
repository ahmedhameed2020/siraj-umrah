import { cancelBooking, markPaid, setBookingAmount, setBookingRoom, type ActionResult } from '@/lib/admin'
import type { RoomType } from '@/lib/rules'
import type { Role } from '@/lib/auth'
import type { Db } from '@/lib/db'
import { getDb } from '@/lib/env'
import { toAsciiDigits } from '@/lib/rules'
import { endStaffSession, getStaff, startStaffSession } from '@/lib/session'
import { createFirstAdmin, staffLogin, type StaffMember } from '@/lib/staff'

// Plain form posts answered with a redirect: the staff screens work without any page script.
const EDITORS: Role[] = ['admin', 'booking']

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const to = (path: string) => new Response(null, { status: 303, headers: { Location: new URL(path, request.url).toString() } })

  // A form on another site must not be able to act with a signed-in browser.
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })

  const { action } = await params
  const form = await request.formData()
  const text = (name: string) => String(form.get(name) ?? '')
  const db = await getDb()

  if (action === 'login') {
    const result = await staffLogin(db, text('email'), text('password'), new Date())
    if (!result.ok) return to(`/admin/login?error=${result.error}`)
    await startStaffSession(db, result.staff)
    return to('/admin')
  }
  if (action === 'setup') {
    const password = text('password')
    if (password !== text('password2')) return to('/admin/setup?error=mismatch')
    const result = await createFirstAdmin(db, { name: text('name'), email: text('email'), password })
    if (!result.ok) return to(result.error === 'exists' ? '/admin/login' : `/admin/setup?error=${Object.keys(result.fields)[0]}`)
    const login = await staffLogin(db, text('email'), password, new Date())
    if (login.ok) await startStaffSession(db, login.staff)
    return to('/admin')
  }
  if (action === 'logout') {
    await endStaffSession()
    return to('/admin/login')
  }

  const staff = await getStaff(db)
  if (!staff) return to('/admin/login')
  const bookingId = text('bookingId')
  const result = await bookingAction(db, action, staff, bookingId, text)
  if (!result) return new Response('Not found', { status: 404 })
  return to(`/admin/bookings/${encodeURIComponent(bookingId)}?${result.ok ? `done=${action}` : `error=${result.error}`}`)
}

async function bookingAction(db: Db, action: string, staff: StaffMember, bookingId: string, text: (name: string) => string): Promise<ActionResult | null> {
  if (!['paid', 'amount', 'cancelled', 'room'].includes(action)) return null
  if (!EDITORS.includes(staff.role)) return { ok: false, error: 'not_open' }
  if (action === 'paid') return markPaid(db, bookingId, staff.id, new Date(), text('note'))
  if (action === 'cancelled') return cancelBooking(db, bookingId, staff.id, text('note'))
  if (action === 'room') return setBookingRoom(db, bookingId, text('room') as RoomType, staff.id)
  const amount = Number(toAsciiDigits(text('amount')).replace(/[,\s]/g, ''))
  return setBookingAmount(db, bookingId, amount, staff.id, text('note'))
}
