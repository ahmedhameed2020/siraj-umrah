import type { Db } from './db'
import type { DocumentKind, DocumentStatus } from './documents'
import { receipt, type Receipt } from './receipts'

export interface WalletPerson {
  id: string; name_ar: string
  bus: { no: number; seat: number | null; depart_time: string; supervisor_name: string; supervisor_phone: string } | null
  makkah: { hotel: string; room: string } | null
  madinah: { hotel: string; room: string } | null
  documents: { id: string; kind: DocumentKind; status: DocumentStatus }[]
  /** What the supervisor scans at the bus door: the same code as the printed card. */
  card: string
}
export interface Wallet { pilgrims: WalletPerson[]; receipts: { id: string; number: string; amount: number; date: string }[] }

/**
 * Everything a booking carries on the trip, for the pilgrim's own phone: the bus and seat, the rooms,
 * their own uploaded documents and the receipts. The driver's details stay with the office.
 */
export async function getWallet(db: Db, bookingId: string): Promise<Wallet> {
  const [people, docs, payments] = await Promise.all([
    db.all<{
      id: string; name_ar: string; bus_no: number | null; seat_no: number | null; depart_time: string | null; supervisor_name: string | null; supervisor_phone: string | null
      mk_hotel: string | null; mk_room: string | null; md_hotel: string | null; md_room: string | null
    }>(
      `SELECT p.id, p.name_ar, p.bus_no, p.seat_no, bu.depart_time, bu.supervisor_name, bu.supervisor_phone,
              mh.name AS mk_hotel, mr.label AS mk_room, dh.name AS md_hotel, dr.label AS md_room
       FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
       LEFT JOIN buses bu ON bu.trip_id = b.trip_id AND bu.no = p.bus_no
       LEFT JOIN rooms mr ON mr.id = p.room_id LEFT JOIN hotels mh ON mh.id = mr.hotel_id
       LEFT JOIN rooms dr ON dr.id = p.madinah_room_id LEFT JOIN hotels dh ON dh.id = dr.hotel_id
       WHERE p.booking_id = ? ORDER BY p.is_lead DESC, p.created_at, p.name_ar`, bookingId),
    db.all<{ id: string; pilgrim_id: string; kind: DocumentKind; status: DocumentStatus }>(
      `SELECT d.id, d.pilgrim_id, d.kind, d.status FROM documents d JOIN pilgrims p ON p.id = d.pilgrim_id
       WHERE p.booking_id = ? ORDER BY CASE d.kind WHEN 'visa' THEN 0 WHEN 'passport' THEN 1 WHEN 'residence' THEN 2 ELSE 3 END`, bookingId),
    db.all<{ id: string }>(`SELECT id FROM payments WHERE booking_id = ? AND status = 'confirmed' ORDER BY decided_at, rowid`, bookingId),
  ])
  const receipts = (await Promise.all(payments.map((p) => receipt(db, p.id)))).filter((r): r is Receipt => !!r)
  return {
    pilgrims: people.map((p) => ({
      id: p.id, name_ar: p.name_ar,
      bus: p.bus_no ? { no: p.bus_no, seat: p.seat_no, depart_time: p.depart_time ?? '', supervisor_name: p.supervisor_name ?? '', supervisor_phone: p.supervisor_phone ?? '' } : null,
      makkah: p.mk_room ? { hotel: p.mk_hotel ?? '', room: p.mk_room } : null,
      madinah: p.md_room ? { hotel: p.md_hotel ?? '', room: p.md_room } : null,
      documents: docs.filter((d) => d.pilgrim_id === p.id).map(({ id, kind, status }) => ({ id, kind, status })),
      card: `https://sirajumrah.com/admin/b/${p.id}`,
    })),
    receipts: receipts.map((r) => ({ id: r.payment_id, number: r.number, amount: r.amount, date: r.decided_at })),
  }
}

/** Whether a document belongs to someone on this booking. */
export async function walletDocument(db: Db, bookingId: string, documentId: string): Promise<boolean> {
  return !!(await db.first('SELECT 1 FROM documents d JOIN pilgrims p ON p.id = d.pilgrim_id WHERE d.id = ? AND p.booking_id = ?', documentId, bookingId))
}

/** A receipt, only if it was paid on this booking. */
export async function walletReceipt(db: Db, bookingId: string, paymentId: string): Promise<Receipt | null> {
  const r = await receipt(db, paymentId)
  return r && r.booking_id === bookingId ? r : null
}

/** The visas the office has matched, to put at the top of the wallet for the border. */
export function readyVisas(wallet: Wallet): { pilgrimId: string; name_ar: string; documentId: string }[] {
  return wallet.pilgrims.flatMap((p) => p.documents.filter((d) => d.kind === 'visa' && d.status === 'accepted').map((d) => ({ pilgrimId: p.id, name_ar: p.name_ar, documentId: d.id })))
}

const ENDINGS: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
/** A plain file name for a saved document, ending as its type does. */
export function downloadName(kind: DocumentKind, contentType: string): string {
  return `${kind}.${ENDINGS[contentType] ?? 'bin'}`
}

/** The meeting point as words: the settings text carries the map link, which the page shows as a button. */
export function meetingText(setting: string | undefined, fallback = 'مقر الحملة'): string {
  const text = (setting ?? '').replace(/\s*(الموقع:)?\s*https?:\/\/\S+/g, '').trim()
  return text || fallback
}
