/**
 * What a trip supervisor needs on the road, in one read: the bus, its riders with a phone to call,
 * who needs help, where each one sleeps, and how many have boarded on today's leg.
 * No identity numbers, birth dates or money: supervisors don't see them.
 */
import { TRAVELLER, type Leg } from './boarding'
import type { Db } from './db'

export interface SupervisorRider {
  pilgrim_id: string; name_ar: string; gender: 'male' | 'female'; number: string
  phone: string | null; emergency_name: string | null; emergency_phone: string | null
  needs_assistance: number; bus_no: number | null; seat_no: number | null
  makkah_room: string | null; makkah_hotel: string | null; madinah_room: string | null; madinah_hotel: string | null
  boarded: number
}
export interface BusDetails {
  no: number; plate: string; driver_name: string; driver_phone: string
  supervisor_name: string; supervisor_phone: string; depart_time: string
}
export interface SupervisorDay { leg: Leg; bus: BusDetails | null; riders: SupervisorRider[]; needHelp: SupervisorRider[]; boarded: number }

/** The way home starts the day before the trip's return date. */
export function legFor(returnDate: string, today: string): Leg {
  const eve = new Date(Date.parse(`${returnDate}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
  return today >= eve ? 'back' : 'go'
}

export async function supervisorDay(db: Db, tripId: string, busNo: number | null, today: string): Promise<SupervisorDay> {
  const trip = await db.first<{ return_date: string }>('SELECT return_date FROM trips WHERE id = ?', tripId)
  const leg = legFor(trip?.return_date ?? today, today)
  const riders = await db.all<SupervisorRider>(
    `SELECT p.id AS pilgrim_id, p.name_ar, p.gender, b.number, p.phone, p.emergency_name, p.emergency_phone,
       p.needs_assistance, p.bus_no, p.seat_no,
       mr.label AS makkah_room, mh.name AS makkah_hotel, dr.label AS madinah_room, dh.name AS madinah_hotel,
       CASE WHEN x.at IS NULL THEN 0 ELSE 1 END AS boarded
     FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
     LEFT JOIN rooms mr ON mr.id = p.room_id LEFT JOIN hotels mh ON mh.id = mr.hotel_id
     LEFT JOIN rooms dr ON dr.id = p.madinah_room_id LEFT JOIN hotels dh ON dh.id = dr.hotel_id
     LEFT JOIN boarding x ON x.pilgrim_id = p.id AND x.leg = ?
     WHERE b.trip_id = ? AND ${TRAVELLER} AND (? IS NULL OR p.bus_no = ?)
     ORDER BY p.bus_no IS NULL, p.bus_no, p.seat_no IS NULL, p.seat_no, p.name_ar`,
    leg, tripId, busNo, busNo)
  const bus = busNo === null ? null : await db.first<BusDetails>(
    'SELECT no, plate, driver_name, driver_phone, supervisor_name, supervisor_phone, depart_time FROM buses WHERE trip_id = ? AND no = ?', tripId, busNo)
    ?? { no: busNo, plate: '', driver_name: '', driver_phone: '', supervisor_name: '', supervisor_phone: '', depart_time: '' }
  return { leg, bus, riders, needHelp: riders.filter((r) => r.needs_assistance), boarded: riders.filter((r) => r.boarded).length }
}
