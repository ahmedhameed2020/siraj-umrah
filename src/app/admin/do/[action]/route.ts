import { cancelBooking, markPaid, recordPayment, setBookingAmount, setBookingRoom, setTripHoldHours, type ActionResult } from '@/lib/admin'
import { reviewDocument } from '@/lib/documents'
import { resetTemplate, saveTemplate, type MessageKey } from '@/lib/messages'
import type { RoomType } from '@/lib/rules'
import type { Role } from '@/lib/auth'
import type { Db } from '@/lib/db'
import { getDb } from '@/lib/env'
import { toAsciiDigits } from '@/lib/rules'
import { endStaffSession, getStaff, startStaffSession } from '@/lib/session'
import { addStaff, changePassword, createFirstAdmin, resetStaffPassword, setStaffActive, setStaffRole, staffLogin, type StaffMember } from '@/lib/staff'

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
    return to(result.staff.must_change ? '/admin/password' : '/admin')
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

  if (action === 'password') {
    if (text('next') !== text('next2')) return to('/admin/password?error=mismatch')
    const result = await changePassword(db, staff.id, text('current'), text('next'))
    return to(result.ok ? '/admin?done=password' : `/admin/password?error=${result.error}`)
  }
  if (staff.must_change) return to('/admin/password')

  if (action.startsWith('staff-')) {
    if (staff.role !== 'admin') return to('/admin')
    const id = text('staffId')
    if (action === 'staff-add') {
      const result = await addStaff(db, { name: text('name'), email: text('email'), role: text('role') as Role, password: text('password') }, staff.id)
      return to(result.ok ? '/admin/staff?done=added' : `/admin/staff?error=${result.error === 'invalid' ? Object.keys(result.fields)[0] : result.error}`)
    }
    const result =
      action === 'staff-active' ? await setStaffActive(db, id, text('active') === '1', staff.id)
      : action === 'staff-role' ? await setStaffRole(db, id, text('role') as Role, staff.id)
      : action === 'staff-reset' ? await resetStaffPassword(db, id, text('password'), staff.id)
      : null
    if (!result) return new Response('Not found', { status: 404 })
    return to(result.ok ? `/admin/staff?done=${action.slice(6)}` : `/admin/staff?error=${result.error}`)
  }
  if (action === 'message-save' || action === 'message-reset') {
    if (staff.role !== 'admin') return to('/admin')
    const key = text('key') as MessageKey
    const result = action === 'message-save' ? await saveTemplate(db, key, text('body'), staff.id) : await resetTemplate(db, key)
    return to(result.ok ? `/admin/messages?done=${action === 'message-save' ? 'saved' : 'reset'}` : '/admin/messages?error=invalid')
  }
  if (action === 'trip-hold') {
    if (staff.role !== 'admin') return to('/admin')
    const hours = text('hours') === '' ? null : Number(text('hours'))
    const result = await setTripHoldHours(db, text('tripId'), hours, staff.id)
    return to(result.ok ? '/admin?done=hold' : '/admin?error=hold')
  }
  const bookingId = text('bookingId')
  if (action === 'doc-accepted' || action === 'doc-unclear') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const reviewed = await reviewDocument(db, text('documentId'), action === 'doc-accepted' ? 'accepted' : 'unclear', staff.id, text('note'))
    return to(`/admin/bookings/${encodeURIComponent(bookingId)}?${reviewed.ok ? 'done=doc' : 'error=doc'}#docs`)
  }
  const result = await bookingAction(db, action, staff, bookingId, text)
  if (!result) return new Response('Not found', { status: 404 })
  return to(`/admin/bookings/${encodeURIComponent(bookingId)}?${result.ok ? `done=${action}` : `error=${result.error}`}`)
}

async function bookingAction(db: Db, action: string, staff: StaffMember, bookingId: string, text: (name: string) => string): Promise<ActionResult | null> {
  if (!['paid', 'payment', 'amount', 'cancelled', 'room'].includes(action)) return null
  if (!EDITORS.includes(staff.role)) return { ok: false, error: 'not_open' }
  if (action === 'paid') return markPaid(db, bookingId, staff.id, new Date(), text('note'))
  if (action === 'payment') {
    const paid = Number(toAsciiDigits(text('amount')).replace(/[,\s]/g, ''))
    return recordPayment(db, bookingId, paid, text('method') as 'fawran' | 'cash', staff.id, new Date(), text('note'))
  }
  if (action === 'cancelled') return cancelBooking(db, bookingId, staff.id, text('note'))
  if (action === 'room') return setBookingRoom(db, bookingId, text('room') as RoomType, staff.id)
  const amount = Number(toAsciiDigits(text('amount')).replace(/[,\s]/g, ''))
  return setBookingAmount(db, bookingId, amount, staff.id, text('note'))
}
