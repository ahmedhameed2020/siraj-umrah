// Synthetic data for the staging database only. Every name, passport and phone here is invented:
// passports start with «TS», phones are +974 00000xxx (no real Qatari number starts with 0).
// Usage: node scripts/staging-seed.mjs > /tmp/seed.sql, then run it against siraj-staging only.
const GIVEN = ['أحمد', 'سارة', 'عمر', 'فاطمة', 'يوسف', 'منى', 'خالد', 'هدى', 'علي', 'نور', 'حسن', 'أمل']
const GIVEN_EN = ['AHMED', 'SARA', 'OMAR', 'FATIMA', 'YOUSEF', 'MONA', 'KHALED', 'HUDA', 'ALI', 'NOOR', 'HASSAN', 'AMAL']
const SUR = ['تجربة', 'اختبار', 'نموذج']
const SUR_EN = ['TAJRIBA', 'IKHTIBAR', 'NAMOOTHAJ']
const NAT = ['مصري', 'سوداني', 'أردني', 'باكستاني', 'هندي', 'سوري']
const q = (s) => (s === null ? 'NULL' : `'${String(s).replace(/'/g, "''")}'`)
const hex = (n) => Array.from({ length: n }, (_, i) => ((i * 7 + 3) % 16).toString(16)).join('')
const trip = 'trip-staging-2027-02'
const out = [
  `INSERT OR IGNORE INTO trips (id, name, depart_date, return_date, register_until, buses, seats_per_bus, hotel, price_no_visa, price_with_visa, visits_madinah, status, hold_hours, pay_timing)
   VALUES (${q(trip)}, 'رحلة تجريبية (بيانات اصطناعية)', '2027-02-11', '2027-02-20', '2027-02-04', 2, 49, 'فندق تجريبي', 600, 1050, 1, 'open', NULL, 'after');`,
  `INSERT OR IGNORE INTO trip_prices (trip_id, room_type, price_no_visa, price_with_visa) VALUES (${q(trip)}, 'quad', 600, 1050), (${q(trip)}, 'quint', 600, 1050);`,
  `INSERT OR IGNORE INTO hotels (id, trip_id, city, name) VALUES ('hotel-${trip}-makkah', ${q(trip)}, 'makkah', 'فندق تجريبي');`,
]
for (let i = 1; i <= 30; i++) {
  const g = (i - 1) % GIVEN.length, s = i % SUR.length
  const female = [1, 3, 5, 7, 9, 11].includes(g)
  const booking = `bk-staging-${String(i).padStart(3, '0')}`
  const pilgrim = `pg-staging-${String(i).padStart(3, '0')}`
  const service = i % 5 === 0 ? 'trip' : 'trip_visa'
  out.push(`INSERT OR IGNORE INTO bookings (id, number, trip_id, service, room_type, people_count, seats, amount, pay_method, status, hold_until, code_hash, code_salt, seen_at)
   VALUES (${q(booking)}, 'ST-0211-${String(i).padStart(3, '0')}', ${q(trip)}, ${q(service)}, 'quad', 1, 1, ${service === 'trip' ? 600 : 1050}, 'cash', 'pending', NULL, ${q(hex(64))}, ${q(hex(32))}, '2026-12-06T00:00:00Z');`)
  out.push(`INSERT OR IGNORE INTO pilgrims (id, booking_id, is_lead, name_ar, name_en, nationality, gender, birth_date, qid, passport_no, passport_expiry, phone, has_whatsapp, price, takes_seat, resident)
   VALUES (${q(pilgrim)}, ${q(booking)}, 1, ${q(`${GIVEN[g]} ${SUR[s]}`)}, ${q(`${GIVEN_EN[g]} ${SUR_EN[s]}`)}, ${q(NAT[i % NAT.length])}, ${q(female ? 'female' : 'male')},
           '${1960 + (i % 40)}-0${1 + (i % 9)}-1${i % 9}', NULL, 'TS${String(1000000 + i * 137)}', '${i % 7 === 0 ? '2027-05-01' : '2031-06-30'}', '+97400000${String(100 + i)}', 1, ${service === 'trip' ? 600 : 1050}, 1, 0);`)
}
// The visa centre is on in staging; the connector stays off until the official portal is known.
out.push(`INSERT OR REPLACE INTO settings (key, value) VALUES ('visa_centre_enabled', '1'), ('connector_enabled', '0');`)
console.log(out.join('\n'))
