import { setFeature } from '@/lib/features'
import { MAX_LOGO_BYTES, SECTIONS, removeLogo, saveLogo, saveSection, type SettingsSection } from '@/lib/settingsAdmin'
import { saveVisaDetails } from '@/lib/visaDetails'
import { PUSH_TEMPLATES, canSendPush, pushRecipients, sendToTrip } from '@/lib/push'
import { notifyBusChange, resetSchedule, setScheduleVisible, saveSchedule } from '@/lib/tripDay'
import { cancelBooking, cancelMany, deleteBooking, markPaid, reopenBooking, recordPayment, signOutAllDevices, unlockLogin, setBookingAmount, setBookingRoom, updatePilgrim, type ActionResult } from '@/lib/admin'
import { qatarDate } from '@/lib/trips'
import { addNote } from '@/lib/activity'
import { PERMS, type Perm } from '@/lib/permissions'
import { revokeTokensFor } from '@/lib/connector'
import { receiveOriginals, recordRefund, returnOriginal, type OriginalKind } from '@/lib/papers'
import { checkIn, undoCheckIn, type Leg } from '@/lib/boarding'
import { addCompanion, removeCompanion } from '@/lib/companions'
import { reviewDocument } from '@/lib/documents'
import { applyVisaStatus } from '@/lib/visaApps'
import { checkVisa } from '@/lib/visa'
import { addBus, autoSeats, removeLastBus, saveBusInfo, setSeat } from '@/lib/buses'
import { addHotel, addRoom, assignBus, assignRoom, autoAssignBuses, autoAssignRooms, deleteHotel, deleteRoom, renameHotel, type City, type RoomKind } from '@/lib/rooms'
import { resetTemplate, saveTemplate, type MessageKey } from '@/lib/messages'
import { ROOM_TYPES, type RoomType } from '@/lib/rules'
import { deleteChildBand, saveChildBand, saveTrip, type TripInput } from '@/lib/tripAdmin'
import { detailsFromForm, saveTripContract } from '@/lib/contracts'
import type { Role } from '@/lib/auth'
import type { Db } from '@/lib/db'
import { afterResponse, getDb, getEnv } from '@/lib/env'
import { toAsciiDigits } from '@/lib/rules'
import { LOGIN_LIMITS, forgiveHit, rateLimit } from '@/lib/guard'
import { endStaffSession, getStaff, signingKey, startStaffSession } from '@/lib/session'
import { applyCouponToBooking, createCoupon, recomputeGroup, setGroupDiscount, updateCoupon } from '@/lib/discounts'
import { applyCreditToBooking, setReferralSettings } from '@/lib/referrals'
import { moderateQuote } from '@/lib/quotes'
import { assignTask, markAllRead, markRead, savePrefs } from '@/lib/inbox'
import { noticeMark, pushAssigned, pushNewNotices, removeStaffDevices } from '@/lib/staffPush'
import { resolveLost } from '@/lib/lost'
import { acceptClaim, rejectClaim } from '@/lib/claims'
import { addCustomer, createCampaign, recordSend, setDailyCap, updateCustomer } from '@/lib/customers'
import { addStaff, changePassword, createFirstAdmin, resetStaffPassword, saveAccess, setStaffActive, setStaffRole, staffLogin, unlockStaff, updateStaffDetails, type StaffMember } from '@/lib/staff'

/** Where a form asks to return: only a path inside the staff panel, never another site. */
const localPath = (path: string, fallback: string) => (/^\/admin(\/[\w\-/]*)?(\?[\w\-=&%.]*)?$/.test(path) ? path : fallback)

// Plain form posts answered with a redirect: the staff screens work without any page script.
const EDITORS: Role[] = ['admin', 'booking']

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const to = (path: string) => new Response(null, { status: 303, headers: { Location: new URL(path, request.url).toString() } })

  // A form on another site must not be able to act with a signed-in browser.
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })

  const { action } = await params
  const form = await request.formData().catch(() => new FormData())
  const text = (name: string) => String(form.get(name) ?? '')
  const db = await getDb()

  if (action === 'login') {
    const now = new Date()
    const key = await signingKey(db)
    const visitor = request.headers.get('cf-connecting-ip') ?? 'unknown'
    // Every attempt is counted before it is checked, so a burst cannot share one count; a right one is forgiven after.
    if (!(await rateLimit(db, 'staff-login', visitor, key, now, LOGIN_LIMITS)).ok) return to('/admin/login?error=locked')
    const result = await staffLogin(db, text('email'), text('password'), now)
    if (!result.ok) return to(`/admin/login?error=${result.error}`)
    await forgiveHit(db, 'staff-login', visitor, key, now)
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
    // Any connector tokens this person still holds end with the session.
    const leaving = await getStaff(db, { ignoreStamp: true })
    if (leaving) await revokeTokensFor(db, leaving.id, new Date())
    // This browser stops receiving staff notices; the person's other devices keep theirs.
    if (leaving) await removeStaffDevices(db, leaving.id, text('endpoint'))
    await endStaffSession()
    return to('/admin/login')
  }

  const staff = await getStaff(db)
  if (!staff) return to('/admin/login')

  if (action === 'password') {
    // The settings page's account section posts here too and gets its answer back there.
    const fromSettings = text('from') === 'settings' && !staff.must_change
    const fail = (code: string) => to(fromSettings ? `/admin/settings?s=account&error=password:${code}` : `/admin/password?error=${code}`)
    if (text('next') !== text('next2')) return fail('mismatch')
    const result = await changePassword(db, staff.id, text('current'), text('next'))
    // The new password signs other devices out; this one gets a fresh session.
    // It also ends the connector tokens the old password's sessions were handed.
    if (result.ok) { await revokeTokensFor(db, staff.id, new Date()); const fresh = await getStaff(db, { ignoreStamp: true }); if (fresh) await startStaffSession(db, fresh) }
    if (!result.ok) return fail(result.error)
    return to(fromSettings ? '/admin/settings?s=account&done=password' : '/admin?done=password')
  }
  if (staff.must_change) return to('/admin/password')

  // The notifications centre (ADR-007): back to the page the form came from, with what happened.
  const backTo = (fallback: string, key: 'done' | 'error', value: string) => {
    const url = new URL(localPath(text('back'), fallback), request.url)
    url.searchParams.delete('done'); url.searchParams.delete('error'); url.searchParams.set(key, value)
    return to(`${url.pathname}${url.search}`)
  }
  if (action === 'notify-prefs') {
    // Anyone on staff chooses what reaches their own phone.
    const on = (name: string) => form.has(name)
    await savePrefs(db, staff.id, {
      push: { new_booking: on('push_new_booking'), docs: on('push_docs'), cancelled: on('push_cancelled'), money: on('push_money'), assigned: on('push_assigned') },
      digest: on('digest'),
    })
    return to('/admin/notifications/settings?done=saved')
  }
  if (action === 'task-assign' || action === 'notice-read' || action === 'notice-read-all') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const now = new Date()
    if (action === 'notice-read') {
      await markRead(db, staff.id, form.getAll('id').map(String), now)
      return backTo('/admin/notifications?tab=fyi', 'done', 'read')
    }
    if (action === 'notice-read-all') {
      await markAllRead(db, staff, now)
      return backTo('/admin/notifications?tab=fyi', 'done', 'read-all')
    }
    const key = text('key'), assignee = text('to') || null
    const r = await assignTask(db, key, assignee, staff, text('note'), now)
    if (!r.ok) return backTo('/admin/notifications', 'error', r.error)
    if (assignee && assignee !== staff.id) {
      await afterResponse(pushAssigned(db, assignee, key, staff.name, now))
    }
    return backTo('/admin/notifications', 'done', !assignee ? 'unassigned' : assignee === staff.id ? 'mine' : 'assigned')
  }

  if (action === 'lost-resolve') {
    // «وُجد ✓» (ADR-009): any staff role closes a lost-pilgrim report.
    const ok = await resolveLost(db, text('id'), staff.id, text('note').trim().slice(0, 200), new Date())
    return to(ok ? '/admin/lost?done=resolved' : '/admin/lost?error=not_found')
  }

  if (action === 'feature-remind') {
    // ADR-013: the owner switches an automatic reminder on or off.
    const key = text('key')
    if (key === 'remind_7d' || key === 'remind_3d' || key === 'remind_bus') await setFeature(db, key, text('on') === '1', staff)
    return to('/admin/settings?s=features&done=feature')
  }
  if (action === 'feature-visa') {
    await setFeature(db, 'visa_centre_enabled', text('on') === '1', staff)
    return to(localPath(text('back'), '/admin/visa'))
  }
  if (action === 'settings-save') {
    if (staff.role !== 'admin') return to('/admin/settings?s=account')
    const section = text('section')
    if (!Object.hasOwn(SECTIONS, section)) return to('/admin/settings')
    const s = section as SettingsSection
    const input = Object.fromEntries(SECTIONS[s].fields.map((f) => [f.key, text(f.key)]))
    const result = await saveSection(db, s, input, { id: staff.id, role: staff.role })
    if (result.ok) return to(`/admin/settings?s=${s}&done=saved`)
    if (result.error === 'forbidden') return to('/admin/settings?s=account')
    return to(`/admin/settings?s=${s}&error=${encodeURIComponent(`${result.field}:${result.code}`)}`)
  }
  if (action === 'logo-upload' || action === 'logo-remove') {
    if (staff.role !== 'admin') return to('/admin/settings?s=account')
    const back = '/admin/settings?s=identity'
    if (action === 'logo-remove') { await removeLogo(db, staff.id); return to(`${back}&done=logo-removed`) }
    const file = form.get('file')
    if (!(file instanceof Blob) || file.size === 0) return to(`${back}&error=logo:bad_file`)
    if (file.size > MAX_LOGO_BYTES) return to(`${back}&error=logo:too_large`)
    const result = await saveLogo(db, (await getEnv()).DOCS, new Uint8Array(await file.arrayBuffer()), staff.id)
    return to(result.ok ? `${back}&done=logo` : `${back}&error=logo:${result.error}`)
  }
  if (action.startsWith('staff-')) {
    if (staff.role !== 'admin') return to('/admin')
    const id = text('staffId')
    if (action === 'staff-add') {
      const result = await addStaff(db, { name: text('name'), email: text('email'), phone: text('phone'), role: text('role') as Role, password: text('password') }, staff.id)
      return to(result.ok ? `/admin/staff/${result.id}?done=added` : `/admin/staff/new?error=${result.error === 'invalid' ? Object.keys(result.fields)[0] : result.error}`)
    }
    const result =
      action === 'staff-active' ? await setStaffActive(db, id, text('active') === '1', staff.id)
      : action === 'staff-role' ? await setStaffRole(db, id, text('role') as Role, staff.id)
      : action === 'staff-reset' ? await resetStaffPassword(db, id, text('password'), staff.id)
      : action === 'staff-details' ? await updateStaffDetails(db, id, { name: text('name'), email: text('email'), phone: text('phone') }, staff.id)
      : action === 'staff-unlock' ? await unlockStaff(db, id, staff.id)
      : action === 'staff-access' ? await saveAccess(db, id, text('role') as Role, form.getAll('perm').map(String).filter((p): p is Perm => PERMS.includes(p as Perm)), staff)
      : null
    if (!result) return new Response('Not found', { status: 404 })
    // A change of account or rights ends the connector tokens that colleague holds.
    if (result.ok && (action === 'staff-active' || action === 'staff-role' || action === 'staff-access' || action === 'staff-reset')) await revokeTokensFor(db, id, new Date())
    if (!result.ok && (result.error === 'not_found' || result.error === 'self')) return to(`/admin/staff?error=${result.error}`)
    const page = `/admin/staff/${encodeURIComponent(id)}`
    return to(result.ok ? `${page}?done=${action.slice(6)}` : `${page}?error=${result.error}`)
  }
  if (action === 'booking-coupon') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const id = text('bookingId')
    const r = await applyCouponToBooking(db, id, text('code'), staff.id, new Date())
    return to(`/admin/bookings/${encodeURIComponent(id)}?${r.ok ? 'done=coupon' : `error=coupon-${r.error}`}`)
  }
  if (action === 'booking-credit') {
    // Money is the owner's: only the admin applies «ادعُ أهلك» credit, after checking with the phone's owner.
    if (staff.role !== 'admin') return to('/admin')
    const id = text('bookingId')
    const r = await applyCreditToBooking(db, id, staff.id, new Date())
    return to(`/admin/bookings/${encodeURIComponent(id)}?${r.ok ? 'done=credit' : 'error=credit-none'}`)
  }
  if (action === 'trip-contract') {
    // The trip's travel and lodging for its pilgrims' contracts: the owner's, like the rest of the trip.
    if (staff.role !== 'admin') return to('/admin')
    const id = text('tripId')
    const ok = await saveTripContract(db, id, detailsFromForm(form), staff.id, new Date())
    return to(`/admin/trips/${encodeURIComponent(id)}?tab=contract&${ok ? 'done=contract' : 'error=contract'}`)
  }
  if (action === 'booking-regroup' || action === 'coupon-save' || action === 'trip-group') {
    if (staff.role !== 'admin') return to('/admin')
    if (action === 'booking-regroup') {
      const id = text('bookingId')
      await recomputeGroup(db, id, staff.id)
      return to(`/admin/bookings/${encodeURIComponent(id)}?done=regroup`)
    }
    if (action === 'trip-group') {
      const id = text('tripId')
      const ok = await setGroupDiscount(db, id, text('on') === '1', Number(text('min')), Number(text('off')), staff.id)
      return to(`${localPath(text('back'), '/admin/trips')}${text('back').includes('?') ? '&' : '?'}${ok ? 'done=group' : 'error=group'}#group`)
    }
    const id = text('couponId')
    const input = { code: text('code'), amount: text('amount'), tripId: text('tripId'), validUntil: text('validUntil'), maxUses: text('maxUses'), campaignId: text('campaignId'), note: text('note') }
    if (id) {
      const r = await updateCoupon(db, id, { ...input, active: text('active') === '1' }, staff.id)
      return to(`/admin/discounts/${encodeURIComponent(id)}?${r.ok ? 'done=saved' : `error=${r.error}`}`)
    }
    const r = await createCoupon(db, input, staff.id)
    return to(r.ok ? `/admin/discounts/${r.id}?done=added` : `/admin/discounts/new?error=${r.error}`)
  }
  if (action === 'quote-publish' || action === 'quote-hide') {
    if (staff.role !== 'admin') return to('/admin')
    const r = await moderateQuote(db, text('id'), action === 'quote-publish', staff.id, new Date())
    // Published from the inbox: back there.
    if (text('back')) return backTo('/admin/quotes', r.ok ? 'done' : 'error', r.ok ? (action === 'quote-publish' ? 'published' : 'hidden') : r.error)
    return to(`/admin/quotes?${r.ok ? `done=${action === 'quote-publish' ? 'published' : 'hidden'}` : `error=${r.error}`}`)
  }
  if (action === 'referral-settings') {
    if (staff.role !== 'admin') return to('/admin')
    const ok = await setReferralSettings(db, { off: Number(text('off')), reward: Number(text('reward')), cap: Number(text('cap')) }, staff.id)
    return to(`/admin/referrals?${ok ? 'done=saved' : 'error=invalid'}#settings`)
  }
  if (action.startsWith('crm-')) {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const today = qatarDate(new Date())
    if (action === 'crm-update') {
      const id = text('contactId')
      const r = await updateCustomer(db, id, { name: text('name'), note: text('note'), doNotContact: text('dnc') === '1' }, staff.id)
      return to(`/admin/customers/${encodeURIComponent(id)}?${r.ok ? 'done=saved' : 'error=not_found'}`)
    }
    if (action === 'crm-add') {
      const r = await addCustomer(db, { phone: text('phone'), name: text('name'), note: text('note') }, staff.id)
      return to(r.ok ? `/admin/customers/${r.id}?done=added` : '/admin/customers/new?error=phone')
    }
    if (action === 'crm-campaign') {
      const r = await createCampaign(db, { name: text('name'), segment: text('segment'), message: text('message'), tripId: text('tripId'), couponId: text('couponId') }, staff.id)
      return to(r.ok ? `/admin/customers/send/${r.id}` : `/admin/customers/send/new?s=${encodeURIComponent(text('segment'))}&error=${r.error}`)
    }
    if (action === 'crm-send') {
      const campaign = text('campaignId')
      const r = await recordSend(db, campaign, text('contactId'), text('kind') === 'skipped' ? 'skipped' : 'sent', staff.id, today)
      return to(`/admin/customers/send/${encodeURIComponent(campaign)}${r.ok || r.error === 'done' ? '' : `?error=${r.error}`}`)
    }
    if (action === 'crm-cap') {
      if (staff.role !== 'admin') return to('/admin')
      const ok = await setDailyCap(db, Number(text('cap')))
      return to(`${localPath(text('back'), '/admin/customers/campaigns')}${ok ? '' : '?error=cap'}`)
    }
    return new Response('Not found', { status: 404 })
  }
  if (action === 'message-save' || action === 'message-reset') {
    if (staff.role !== 'admin') return to('/admin')
    const key = text('key') as MessageKey
    const result = action === 'message-save' ? await saveTemplate(db, key, text('body'), staff.id) : await resetTemplate(db, key)
    return to(`/admin/messages?m=${encodeURIComponent(key)}&${result.ok ? `done=${action === 'message-save' ? 'saved' : 'reset'}` : 'error=invalid'}`)
  }
  if (action === 'trip-save' || action === 'trip-band' || action === 'trip-band-remove') {
    if (staff.role !== 'admin') return to('/admin')
    const num = (name: string) => Number(toAsciiDigits(text(name)).replace(/[,\s]/g, '') || NaN)
    const tripId = text('tripId')
    if (action === 'trip-band') {
      const result = await saveChildBand(db, tripId, { label: text('label'), under_age: num('under_age'), price_no_visa: num('price_no_visa'), price_with_visa: num('price_with_visa'), takes_seat: form.has('takes_seat') }, staff.id)
      if (!result.ok && result.error === 'not_found') return new Response('Not found', { status: 404 })
      return to(`/admin/trips/${encodeURIComponent(tripId)}?${result.ok ? 'done=band' : 'error=band'}#bands`)
    }
    if (action === 'trip-band-remove') {
      const result = await deleteChildBand(db, tripId, text('bandId'), staff.id)
      if (!result.ok) return new Response('Not found', { status: 404 })
      return to(`/admin/trips/${encodeURIComponent(tripId)}?done=band-removed#bands`)
    }
    const result = await saveTrip(db, {
      name: text('name'), depart_date: text('depart_date'), return_date: text('return_date'), register_until: text('register_until'),
      buses: num('buses'), seats_per_bus: num('seats_per_bus'), hotel: text('hotel'), visits_madinah: form.has('visits_madinah'),
      price_no_visa: num('price_no_visa'), price_with_visa: num('price_with_visa'), rooms: ROOM_TYPES.filter((r) => form.has(`room_${r}`)),
      hold_hours: text('hold_hours') === '' ? null : num('hold_hours'), status: text('status') as TripInput['status'], pay_timing: (text('pay_timing') || undefined) as TripInput['pay_timing'],
    }, staff.id, tripId || undefined)
    if (result.ok) return to(`/admin/trips?done=${tripId ? 'saved' : 'created'}`)
    if (result.error === 'not_found') return new Response('Not found', { status: 404 })
    // Send what was typed back with the reason, so the form reopens filled in.
    const back = new URLSearchParams({ error: result.error === 'invalid' ? Object.keys(result.fields).join(',') : result.error })
    form.forEach((value, key) => { if (key !== 'tripId' && typeof value === 'string') back.set(key, value) })
    return to(`/admin/trips/${tripId ? encodeURIComponent(tripId) : 'new'}?${back}`)
  }
  if (action === 'visa-set') {
    // The older visa buttons, now through the application engine and its rules.
    const ids = form.getAll('pilgrimId').map(String).filter(Boolean)
    const back = localPath(text('back'), '/admin/bookings?view=pipeline&stage=visa')
    if (ids.length === 0) return to(back)
    const status = text('status') as 'none' | 'applied' | 'issued' | 'rejected'
    const result = await applyVisaStatus(db, ids, status, staff, { visaNo: text('visaNo') }, new Date())
    const sep = back.includes('?') ? '&' : '?'
    if (!result.ok) return to(`${back}${sep}error=visa-${result.error}`)
    const refused = result.refused.length
    return to(`${back}${sep}${result.changed ? 'done=visa' : `error=visa-${refused ? result.refused[0].error : 'same'}`}${refused && result.changed ? `&left=${refused}` : ''}`)
  }
  if (action.startsWith('room-') || action.startsWith('bus-') || action.startsWith('hotel-')) {
    if (!EDITORS.includes(staff.role)) return to('/admin/rooms')
    const tripId = text('tripId')
    const back = localPath(text('back'), '/admin/rooms')
    const answer = (query: string) => to(`${back}${back.includes('?') ? '&' : '?'}${query}`)
    if (action === 'room-add') {
      const kind = text('kind') as RoomKind
      const capacity = Number(toAsciiDigits(text('capacity')) || NaN)
      const label = toAsciiDigits(text('label')).trim()
      const range = /^(\d{1,5})\s*[-–]\s*(\d{1,5})$/.exec(label)
      if (!range) {
        const result = await addRoom(db, tripId, { label, kind, capacity, hotel_id: text('hotelId') || undefined }, staff.id)
        return answer(result.ok ? 'done=room' : `error=${result.error}`)
      }
      const [from, until] = [Number(range[1]), Number(range[2])]
      if (until < from || until - from >= 60) return answer('error=invalid')
      for (let n = from; n <= until; n++) {
        const result = await addRoom(db, tripId, { label: String(n), kind, capacity, hotel_id: text('hotelId') || undefined }, staff.id)
        if (!result.ok && result.error !== 'label_taken') return answer(`error=${result.error}`)
      }
      return answer('done=rooms')
    }
    if (action === 'hotel-add') {
      const result = await addHotel(db, tripId, text('city') as City, text('name'), staff.id)
      if (!result.ok) return answer(`error=hotel-${result.error}`)
      // Open the new hotel straight away, so its rooms can be added next.
      const url = new URL(back, request.url)
      url.searchParams.set('hotel', result.id); url.searchParams.set('done', 'hotel-added')
      for (const k of ['q', 'f', 'error']) url.searchParams.delete(k)
      return to(`${url.pathname}${url.search}`)
    }
    if (action === 'hotel-rename') {
      const result = await renameHotel(db, text('hotelId'), text('name'), staff.id)
      return answer(result.ok ? 'done=hotel' : `error=hotel-${result.error}`)
    }
    if (action === 'hotel-remove') {
      const result = await deleteHotel(db, text('hotelId'), staff.id)
      if (!result.ok) return answer(`error=hotel-${result.error}`)
      const url = new URL(back, request.url)
      url.searchParams.delete('hotel'); url.searchParams.set('done', 'hotel-removed')
      return to(`${url.pathname}${url.search}`)
    }
    if (action === 'room-remove') {
      const result = await deleteRoom(db, text('roomId'), staff.id)
      return answer(result.ok ? 'done=removed' : `error=${result.error}`)
    }
    if (action === 'room-assign') {
      const ids = form.getAll('pilgrimId').map(String).filter(Boolean)
      if (ids.length === 0) return answer('error=none')
      const roomId = text('roomId') || null
      const result = await assignRoom(db, ids, roomId, staff.id, text('city') === 'madinah' ? 'madinah' : 'makkah')
      return answer(result.ok ? `done=${roomId ? 'placed' : 'out'}` : `error=${result.error}`)
    }
    if (action === 'bus-info') {
      const busNo = Number(text('busNo'))
      const result = await saveBusInfo(db, tripId, busNo, {
        plate: text('plate'), driver_name: text('driver_name'), driver_phone: toAsciiDigits(text('driver_phone')),
        supervisor_name: text('supervisor_name'), supervisor_phone: toAsciiDigits(text('supervisor_phone')), depart_time: toAsciiDigits(text('depart_time')),
        seats: text('seats').trim() === '' ? null : Number(toAsciiDigits(text('seats'))),
      }, staff.id)
      if (result.ok && result.timeChanged) await notifyBusChange(db, tripId, busNo, new Date())
      return answer(result.ok ? 'done=bus-info' : result.error === 'invalid' ? `error=bus-${result.fields[0]}` : 'error=not_found')
    }
    if (action === 'bus-add') {
      const result = await addBus(db, tripId, staff.id)
      return answer(result.ok ? 'done=bus-added' : `error=bus-${result.error}`)
    }
    if (action === 'bus-remove') {
      const result = await removeLastBus(db, tripId, staff.id)
      return answer(result.ok ? 'done=bus-removed' : `error=bus-${result.error}`)
    }
    if (action === 'bus-seat') {
      const seat = text('seat') === '' ? null : Number(toAsciiDigits(text('seat')))
      const result = await setSeat(db, text('pilgrimId'), seat, staff.id)
      return answer(result.ok ? 'done=seat' : `error=seat-${result.error}`)
    }
    if (action === 'bus-seats-auto') {
      const result = await autoSeats(db, tripId, Number(text('busNo')), staff.id)
      return answer(`done=seats&placed=${result.placed}`)
    }
    if (action === 'bus-assign') {
      const busNo = text('busNo') === '' ? null : Number(text('busNo'))
      const result = await assignBus(db, text('bookingId'), busNo, staff.id)
      return answer(result.ok ? `done=${busNo ? 'bus' : 'bus-out'}` : `error=${result.error}`)
    }
    if (action === 'room-auto' || action === 'bus-auto') {
      const result = action === 'room-auto'
        ? await autoAssignRooms(db, tripId, staff.id, text('hotelId') || undefined, { bookingIds: form.getAll('bookingId').map(String).filter(Boolean), floor: text('floor') || undefined })
        : await autoAssignBuses(db, tripId, staff.id)
      return answer(`done=auto&placed=${result.placed}&left=${result.left}`)
    }
    return new Response('Not found', { status: 404 })
  }
  if (action === 'board' || action === 'board-undo') {
    const back = localPath(text('back'), '/admin/boarding')
    if (action === 'board') await checkIn(db, text('tripId'), text('pilgrimId'), text('leg') as Leg, staff.id, new Date())
    else await undoCheckIn(db, text('pilgrimId'), text('leg') as Leg)
    return to(back)
  }
  if (action === 'booking-delete') {
    if (staff.role !== 'admin') return to('/admin')
    const id = text('bookingId')
    if (!form.has('sure')) return to(`/admin/bookings/${encodeURIComponent(id)}?error=not_sure`)
    const trip = await db.first<{ trip_id: string }>('SELECT trip_id FROM bookings WHERE id = ?', id)
    const result = await deleteBooking(db, id, staff.id)
    if (!result.ok && result.error === 'not_found') return new Response('Not found', { status: 404 })
    return to(result.ok ? `/admin/bookings?trip=${trip?.trip_id ?? ''}&done=deleted` : `/admin/bookings/${encodeURIComponent(id)}?error=${result.error}`)
  }
  if (action === 'reopen') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const id = text('bookingId')
    const result = await reopenBooking(db, id, staff.id, new Date())
    if (!result.ok && result.error === 'not_found') return new Response('Not found', { status: 404 })
    return to(`/admin/bookings/${encodeURIComponent(id)}?${result.ok ? 'done=reopen' : `error=${result.error === 'not_closed' ? 'not_open' : result.error}`}`)
  }
  if (action === 'note') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const result = await addNote(db, text('bookingId'), text('text'), staff.id)
    return to(`/admin/bookings/${encodeURIComponent(text('bookingId'))}?tab=log&${result.ok ? 'done=note' : 'error=note'}`)
  }
  if (action === 'companion-add') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const id = text('bookingId')
    const result = await addCompanion(db, id, {
      relation: text('relation'), name_ar: text('name_ar'), name_en: text('name_en'), nationality: text('nationality'), gender: text('gender') as 'male' | 'female',
      birth_date: text('birth_date'), resident: text('resident') === '1', qid: text('resident') === '1' ? text('qid') : '', passport_no: text('passport_no'),
      passport_expiry: text('passport_expiry'), phone: text('phone'), has_whatsapp: true, needs_assistance: form.has('needs_assistance'),
    }, staff.id, new Date())
    if (result.ok) return to(`/admin/bookings/${encodeURIComponent(id)}?done=companion`)
    if (result.error === 'not_found') return new Response('Not found', { status: 404 })
    const back = new URLSearchParams({ error: result.error === 'invalid' ? Object.keys(result.fields).join(',') : result.error })
    form.forEach((value, key) => { if (key !== 'bookingId' && typeof value === 'string') back.set(key, value) })
    return to(`/admin/bookings/${encodeURIComponent(id)}/companion?${back}`)
  }
  if (action === 'companion-remove') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const result = await removeCompanion(db, (await getEnv()).DOCS, text('pilgrimId'), staff.id, text('note'))
    if (!result.ok && result.error === 'not_found') return new Response('Not found', { status: 404 })
    return to(`/admin/bookings/${encodeURIComponent(text('bookingId'))}?${result.ok ? 'done=companion-removed' : `error=${result.error === 'invalid' ? 'reason' : result.error}`}`)
  }
  if (action === 'bulk') {
    const ids = form.getAll('bookingId').map(String).filter((x) => /^[\w-]{8,64}$/.test(x)).slice(0, 60)
    const back = localPath(text('back'), '/admin/bookings')
    const join = back.includes('?') ? '&' : '?'
    if (ids.length === 0) return to(`${back}${join}error=none`)
    const what = text('do')
    if (what === 'cards') return to(`/admin/cards?bookings=${ids.join(',')}`)
    if (what === 'remind' && staff.role === 'admin') return to(`/admin/remind?ids=${ids.join(',')}`)
    if (what === 'cancel') {
      if (staff.role !== 'admin') return to(back)
      const mark = noticeMark()
      const { cancelled, skipped } = await cancelMany(db, ids, staff.id, text('note'))
      if (cancelled) await afterResponse(pushNewNotices(db, ids, mark))
      return to(`${back}${join}done=cancelled&count=${cancelled}&left=${skipped}`)
    }
    if (what === 'bus') {
      if (!EDITORS.includes(staff.role)) return to(back)
      const busNo = Number(text('busNo'))
      let placed = 0
      for (const id of ids) if ((await assignBus(db, id, busNo, staff.id)).ok) placed++
      return to(`${back}${join}done=bus&placed=${placed}&left=${ids.length - placed}`)
    }
    return to(back)
  }
  if (action === 'pilgrim') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const pilgrimId = text('pilgrimId')
    const result = await updatePilgrim(db, pilgrimId, {
      name_ar: text('name_ar'), name_en: text('name_en'), nationality: text('nationality'), gender: text('gender') as 'male' | 'female',
      birth_date: text('birth_date'), resident: text('resident') === '1', qid: text('resident') === '1' ? text('qid') : '', passport_no: text('passport_no'),
      passport_expiry: text('passport_expiry'), phone: text('phone'), has_whatsapp: form.has('has_whatsapp'), emergency_name: text('emergency_name'),
      emergency_phone: text('emergency_phone'), needs_assistance: form.has('needs_assistance'), relation: text('relation'),
    }, staff.id, qatarDate(new Date()))
    if (result.ok) return to(`/admin/bookings/${encodeURIComponent(text('bookingId'))}?done=pilgrim`)
    if (result.error === 'not_found') return new Response('Not found', { status: 404 })
    const why = result.error === 'invalid' ? Object.keys(result.fields).join(',') : result.error
    return to(`/admin/pilgrims/${encodeURIComponent(pilgrimId)}?error=${encodeURIComponent(why)}`)
  }
  if (action === 'schedule-save' || action === 'schedule-reset' || action === 'schedule-visible') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const tripId = text('tripId')
    if (!(await db.first('SELECT 1 AS one FROM trips WHERE id = ?', tripId))) return to('/admin/trips')
    const back = `/admin/trips/${encodeURIComponent(tripId)}/schedule`
    if (action === 'schedule-visible') {
      const on = text('on') === '1'
      await setScheduleVisible(db, tripId, on, staff.id)
      return to(`${back}?done=${on ? 'shown' : 'hidden'}`)
    }
    if (action === 'schedule-reset') { await resetSchedule(db, tripId); return to(`${back}?done=reset`) }
    const days = form.getAll('day'), times = form.getAll('time'), titles = form.getAll('title'), notes = form.getAll('note')
    const items = titles.map((t, i) => ({ day: Number(days[i]), time: toAsciiDigits(String(times[i] ?? '')), title: String(t), note: String(notes[i] ?? '') }))
      .filter((i) => i.title.trim())
    const r = await saveSchedule(db, tripId, items, staff.id)
    return to(r.ok ? `${back}?done=saved` : r.error === 'invalid' ? `${back}?error=line-${r.line + 1}` : '/admin/trips')
  }
  if (action === 'push-send') {
    const tripId = text('tripId')
    // The supervisor's day screen sends from its own page and comes back there.
    const from = text('back')
    const page = from.startsWith('/admin/') && !from.startsWith('//') ? from.split('?')[0] : '/admin/push'
    const q = (s: string) => `${page}?${s}${from.includes('?') ? '&' + from.split('?')[1] : ''}`
    const pushTrip = tripId ? await db.first<{ depart_date: string; return_date: string }>('SELECT depart_date, return_date FROM trips WHERE id = ?', tripId) : null
    if (!pushTrip) return to(q('error=trip'))
    const kind = text('kind') as keyof typeof PUSH_TEMPLATES
    if (!canSendPush(staff.role, kind in PUSH_TEMPLATES ? kind : 'night_before', pushTrip, qatarDate(new Date()))) return to(q('error=scope'))
    const tpl = PUSH_TEMPLATES[kind] ?? PUSH_TEMPLATES.night_before
    const body = tpl.kind === 'custom' ? text('body').trim().slice(0, 170) : tpl.body
    if (!body) return to(q('error=empty'))
    if ((await pushRecipients(db, tripId)).length === 0) return to(q('error=none'))
    const r = await sendToTrip(db, staff, { tripId, kind: tpl.kind, title: tpl.title, body, url: tpl.url }, new Date())
    return to(q(`sent=${r.sent}&failed=${r.failed}`))
  }
  if (action === 'visa-details') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const pilgrimId = text('pilgrimId')
    const keys = ['marital_status', 'occupation', 'religion', 'birth_place', 'passport_issue_date', 'passport_type', 'residence_expiry', 'city', 'address', 'postcode', 'po_box', 'email'] as const
    const result = await saveVisaDetails(db, pilgrimId, Object.fromEntries(keys.map((k) => [k, text(k)])), staff.id, qatarDate(new Date()))
    if (result.ok) return to(`/admin/pilgrims/${encodeURIComponent(pilgrimId)}?done=visa-details#visa-details`)
    if (result.fields[0] === 'pilgrim') return new Response('Not found', { status: 404 })
    return to(`/admin/pilgrims/${encodeURIComponent(pilgrimId)}?vd_error=${encodeURIComponent(result.fields.join(','))}#visa-details`)
  }
  if (action === 'code') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const id = text('bookingId')
    const result = await unlockLogin(db, id, staff.id)
    if (!result.ok) return new Response('Not found', { status: 404 })
    return to(`/admin/bookings/${encodeURIComponent(id)}?done=unlocked`)
  }
  if (action === 'signout-all') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const id = text('bookingId')
    const result = await signOutAllDevices(db, id, staff.id)
    if (!result.ok) return new Response('Not found', { status: 404 })
    return to(`/admin/bookings/${encodeURIComponent(id)}?done=signed-out`)
  }
  if (action === 'refund') {
    // Money going back is the owner's, like money coming in.
    if (staff.role !== 'admin') return to('/admin')
    const id = text('bookingId')
    const amount = Number(toAsciiDigits(text('amount')).replace(/[,\s]/g, ''))
    const result = await recordRefund(db, id, { amount, method: text('method') === 'cash' ? 'cash' : 'transfer', note: text('note'), ...(text('effect') === 'settle' ? { settle: { reason: text('settleReason') } } : {}) }, staff.id, new Date())
    if (!result.ok && result.error === 'not_found') return new Response('Not found', { status: 404 })
    return to(`/admin/bookings/${encodeURIComponent(id)}?tab=pay&${result.ok ? `done=refund&refund=${result.id}` : `error=refund-${result.error}`}`)
  }
  if (action === 'claim-accept' || action === 'claim-reject') {
    // A transfer receipt is money: the owner's alone (ADR-010).
    if (staff.role !== 'admin') return to('/admin')
    const id = text('bookingId')
    const r = action === 'claim-accept' ? await acceptClaim(db, text('claimId'), staff.id, new Date()) : await rejectClaim(db, text('claimId'), staff.id, text('note'), new Date())
    const done = r.ok ? `done=${action === 'claim-accept' ? 'claim-accepted' : 'claim-rejected'}` : `error=claim-${r.error}`
    return to(`/admin/bookings/${encodeURIComponent(r.ok ? r.bookingId : id)}?tab=pay&${done}#claims`)
  }
  if (action === 'originals-in') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const id = text('bookingId')
    const items = form.getAll('item').map(String).map((v) => { const [pilgrimId, kind] = v.split(':'); return { pilgrimId, kind: kind as OriginalKind, detail: text(`detail-${pilgrimId}`) } })
    const ids = await receiveOriginals(db, id, items, staff.id, new Date())
    return to(`/admin/bookings/${encodeURIComponent(id)}?tab=docs&${ids.length ? 'done=originals-in' : 'error=originals-none'}#originals`)
  }
  if (action === 'originals-out') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const id = text('bookingId')
    const ok = await returnOriginal(db, id, text('originalId'), staff.id, new Date())
    return to(`/admin/bookings/${encodeURIComponent(id)}?tab=docs&${ok ? 'done=originals-out' : 'error=not_found'}#originals`)
  }
  const bookingId = text('bookingId')
  if (action === 'visa-check') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const tick = (name: string) => form.get(name) === 'on'
    const checked = await checkVisa(db, text('pilgrimId'), {
      visa_no: toAsciiDigits(text('visa_no')), valid_from: toAsciiDigits(text('valid_from')), valid_until: toAsciiDigits(text('valid_until')),
      name_ok: tick('name_ok'), passport_ok: tick('passport_ok'), nationality_ok: tick('nationality_ok'), birth_ok: tick('birth_ok'), umrah_ok: tick('umrah_ok'),
    }, staff.id, text('version') || undefined)
    const done = checked.ok ? `done=visa-${checked.result}` : `error=visa-${checked.error}`
    return to(`/admin/bookings/${encodeURIComponent(bookingId)}?tab=docs&${done}#visa-${encodeURIComponent(text('pilgrimId'))}`)
  }
  if (action === 'doc-accepted' || action === 'doc-unclear') {
    if (!EDITORS.includes(staff.role)) return to('/admin')
    const reviewed = await reviewDocument(db, text('documentId'), action === 'doc-accepted' ? 'accepted' : 'unclear', staff.id, text('note'), text('version') || undefined)
    return to(`/admin/bookings/${encodeURIComponent(bookingId)}?tab=docs&${reviewed.ok ? 'done=doc' : reviewed.error === 'changed' ? 'error=doc-changed' : 'error=doc'}`)
  }
  const mark = noticeMark()
  const result = await bookingAction(db, action, staff, bookingId, text)
  if (!result) return new Response('Not found', { status: 404 })
  if (result.ok && ['paid', 'payment', 'cancelled'].includes(action)) await afterResponse(pushNewNotices(db, [bookingId], mark))
  // A payment taken from the list's quick view goes back to the list.
  const back = action === 'payment' && text('back') ? localPath(text('back'), '') : ''
  if (back) { const url = new URL(back, request.url); url.searchParams.set(result.ok ? 'done' : 'error', result.ok ? 'payment' : result.error); return to(`${url.pathname}${url.search}`) }
  const tab = ['paid', 'payment', 'amount', 'cancelled'].includes(action) ? 'tab=pay&' : ''
  return to(`/admin/bookings/${encodeURIComponent(bookingId)}?${tab}${result.ok ? `done=${action}` : `error=${result.error}`}`)
}

async function bookingAction(db: Db, action: string, staff: StaffMember, bookingId: string, text: (name: string) => string): Promise<ActionResult | null> {
  if (!['paid', 'payment', 'amount', 'cancelled', 'room'].includes(action)) return null
  if (!EDITORS.includes(staff.role)) return { ok: false, error: 'not_open' }
  // Payments and amounts are the owner's.
  if (['paid', 'payment', 'amount'].includes(action) && staff.role !== 'admin') return { ok: false, error: 'not_open' }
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
