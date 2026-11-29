# Siraj Al-Haramain Platform — Phase 1 (Registration & Tracking) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A pilgrim can register for a trip from a phone, upload documents, pay by Fawran or cash, and track the booking; staff can see registrants, confirm payments, manage trips and export to Excel.

**Architecture:** One Next.js app on Cloudflare Workers. All business rules live in framework-free TypeScript modules under `src/lib/` and are unit-tested with Vitest; route handlers and pages are thin wrappers over them. Data in D1 (SQL), document images in a private R2 bucket reached only through authenticated routes.

**Tech Stack:** TypeScript, Next.js (App Router) on Cloudflare Workers, D1, R2, Vitest, SheetJS (`xlsx`) for Excel export. Arabic only, RTL.

**Spec:**
- Design doc: https://claude.ai/artifact/XieRshAJFwBVwV8E3vw4a9
- Screens (source of truth for layout, copy and tokens): https://claude.ai/artifact/D3HrpuDgNgMRMaHXCySBi4 — artboards `Main`, `Register`, `Login`, `Portal`, `Admin`, `Terms`
- Feasibility study: https://claude.ai/artifact/1EppdLKjMxQkATnop1T99w

**Out of this plan (Phase 2+):** visas board, bus seats, rooms, printed cards and rosters, waitlist, reports, passport OCR, WhatsApp templates, PWA, card payments.

## Global Constraints

- Hosting is Cloudflare only: Workers + D1 + R2. No Firebase, no Supabase, no paid SMS.
- Before scaffolding, read the current official guide at https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/ and follow the path it recommends for new apps (at planning time: `vinext`; OpenNext only if a compatibility gap blocks it). Bindings: `DB` (D1), `DOCS` (R2), secret `SESSION_SECRET`.
- UI language Arabic, `dir="rtl"`, mobile-first. Touch targets ≥ 44px. Animations light and disabled under `prefers-reduced-motion`.
- Design tokens, copied from the canvas: green `#14402F`, maroon `#6E1433`, gold `#C9B37A` / `#A8842C`, text `#1E2622`, muted `#55605A`, surface `#F3F6F2`, border `#D5DDD6`. Fonts: `El Messiri` (headings), `IBM Plex Sans Arabic` (body).
- Visible copy is taken verbatim from the canvas artboards. Bracketed placeholders (`[رقم الترخيص]`, `[عنوان المكتب]`, `[اسم حساب فورًا]`, `[مكان التجمع]`) are read from a `settings` table, never hard-coded.
- Services and prices are per trip. Seed trip: 18–28 Dec 2026, trip without visa `575` QAR, trip with visa `1025` QAR, 2 buses × 49 seats, hotel "الأرض المتميزة". "تأشيرة فقط" has no fixed price, no seat, no room.
- Money is stored as integer QAR. Dates are stored as `YYYY-MM-DD`, timestamps as UTC ISO strings; display in `Asia/Qatar`.
- Pilgrim login is ID-or-passport number + 6-digit access code. No OTP.
- Document images are never served by a public URL and never shown in the pilgrim portal; the portal shows status only.
- Every state-changing staff action writes an `audit_log` row.
- Required documents per person: passport, residence permit (QID), personal photo with white background.

## Review Focus

1. **Two people take the last seat at the same moment.** Expected: exactly one booking succeeds, the other gets "اكتملت مقاعد هذه الرحلة". → Task 6.
2. **Arabic-Indic digits (٠١٢٣…) typed into ID, passport, phone or access-code fields.** Expected: treated the same as 0123. → Task 3, used in Tasks 6 and 8.
3. **The same passport registered twice on one trip.** Expected: second attempt is refused and pointed to login. → Task 6.
4. **A 12 MB or HEIC photo from an iPhone camera.** Expected: compressed in the browser and accepted, or a clear Arabic error; never a silent failure. → Task 7.
5. **Receipt uploaded after the 48-hour hold expired.** Expected: booking shows as expired, the receipt is kept for staff, and staff can reinstate if a seat is free. → Tasks 9 and 13.

---

### Task 1: Scaffold, tokens, deploy pipeline

**Files:**
- Create: project root via the official scaffold; `wrangler.jsonc`; `src/app/layout.tsx`; `src/styles/tokens.css`; `vitest.config.ts`; `tests/smoke.test.ts`; `README.md`

**Interfaces:**
- Produces: bindings `DB`, `DOCS`; `getEnv(): { DB: D1Database; DOCS: R2Bucket; SESSION_SECRET: string }` in `src/lib/env.ts`; CSS variables `--green`, `--maroon`, `--gold`, `--text`, `--muted`, `--surface`, `--border`; classes `.btn`, `.ghost`, `.h`.

- [ ] **Step 1:** Scaffold per the Cloudflare guide named in Global Constraints; add D1 database `siraj` and R2 bucket `siraj-docs` to `wrangler.jsonc`.
- [ ] **Step 2:** Write `tests/smoke.test.ts` asserting `1 + 1 === 2`; run `npx vitest run`; expect 1 passed.
- [ ] **Step 3:** Implement `src/styles/tokens.css` with the tokens above and `src/app/layout.tsx` with `<html lang="ar" dir="rtl">` and both Google fonts.
- [ ] **Step 4:** Implement `getEnv()` using the binding access the chosen adapter documents.
- [ ] **Step 5:** Deploy a placeholder page to a `*.workers.dev` URL; record the URL and deploy command in `README.md`.
- [ ] **Step 6:** Commit: `chore: scaffold app on Cloudflare Workers with D1 and R2`.

### Task 2: Database schema

**Files:**
- Create: `migrations/0001_init.sql`, `migrations/0002_seed.sql`, `src/lib/db.ts`, `tests/db.test.ts`

**Interfaces:**
- Produces: tables and columns below; `db.first<T>(sql, ...params)`, `db.all<T>(sql, ...params)`, `db.run(sql, ...params)`, `db.batch(statements)` wrapping `DB`.

Tables (all have `id TEXT PRIMARY KEY` as UUID and `created_at`):
- `trips(name, depart_date, return_date, register_until, buses, seats_per_bus DEFAULT 49, hotel, price_no_visa, price_with_visa, visits_madinah, status)` — status ∈ `draft|open|full|closed`
- `bookings(number UNIQUE, trip_id, service, room_type, people_count, amount, pay_method, status, hold_until, code_hash, code_salt, failed_logins, locked_until)` — service ∈ `trip|trip_visa|visa_only`; room_type ∈ `quad|quint|NULL`; pay_method ∈ `fawran|cash`; status ∈ `pending|review|paid|expired|cancelled`; `amount` NULL for `visa_only` until staff sets it
- `pilgrims(booking_id, is_lead, relation, name_ar, name_en, nationality, gender, birth_date, qid, passport_no, passport_expiry, phone, has_whatsapp, emergency_name, emergency_phone, needs_assistance, passport_warning)`
- `documents(pilgrim_id, kind, r2_key, status, note)` — kind ∈ `passport|residence|photo`; status ∈ `uploaded|accepted|unclear`
- `payments(booking_id, amount, method, receipt_key, status, decided_by, decided_at, note)` — status ∈ `review|confirmed|rejected`
- `staff(email UNIQUE, name, role, pass_hash, pass_salt, active)` — role ∈ `admin|booking|supervisor`
- `audit_log(staff_id, action, entity, entity_id, detail)`
- `settings(key PRIMARY KEY, value)`
- Indexes: `pilgrims(passport_no)`, `pilgrims(qid)`, `bookings(trip_id, status)`, `UNIQUE(pilgrims.passport_no, trip)` enforced in Task 6 by query, not constraint.

- [ ] **Step 1:** Write `tests/db.test.ts`: apply both migrations to a local D1 and assert the seed trip row has `price_no_visa = 575`, `price_with_visa = 1025`, `buses = 2`, `status = 'open'`, and `settings` contains keys `license_no`, `office_address`, `fawran_name`, `meeting_point`, `phone` (`+974 7035 0263`).
- [ ] **Step 2:** Run; expect FAIL (no such table).
- [ ] **Step 3:** Write both migrations and `src/lib/db.ts`.
- [ ] **Step 4:** Run; expect PASS. Apply migrations to the remote D1.
- [ ] **Step 5:** Commit: `feat: database schema and seed trip`.

### Task 3: Domain rules (pure functions)

**Files:**
- Create: `src/lib/rules.ts`, `tests/rules.test.ts`

**Interfaces:**
- Produces:
  - `normalizeDigits(s: string): string` — Arabic-Indic and Persian digits → ASCII, trims, removes spaces and dashes
  - `priceFor(trip: Trip, service: Service, people: number): number | null` — `null` for `visa_only`
  - `capacity(trip: Trip): number` — `buses * seats_per_bus`
  - `seatsNeeded(service: Service, people: number): number` — `0` for `visa_only`
  - `passportOk(expiry: string, departDate: string): boolean` — true when expiry ≥ depart + 6 months
  - `bookingNumber(service: Service, departDate: string, seq: number): string` — `SH-1218-047` for trip services, `VS-1218-006` for `visa_only`
  - `holdUntil(now: Date): string` — now + 48 hours, UTC ISO

- [ ] **Step 1:** Write tests:

```ts
expect(normalizeDigits(' ٢٨٤-٠١٢ ')).toBe('284012')
expect(priceFor(trip, 'trip', 3)).toBe(1725)
expect(priceFor(trip, 'trip_visa', 2)).toBe(2050)
expect(priceFor(trip, 'visa_only', 2)).toBeNull()
expect(capacity(trip)).toBe(98)
expect(seatsNeeded('visa_only', 4)).toBe(0)
expect(passportOk('2027-06-18', '2026-12-18')).toBe(true)
expect(passportOk('2027-06-17', '2026-12-18')).toBe(false)
expect(bookingNumber('trip_visa', '2026-12-18', 47)).toBe('SH-1218-047')
expect(bookingNumber('visa_only', '2026-12-18', 6)).toBe('VS-1218-006')
expect(holdUntil(new Date('2026-12-01T10:00:00Z'))).toBe('2026-12-03T10:00:00.000Z')
```

- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement `src/lib/rules.ts`. **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Commit: `feat: pricing, capacity, passport and numbering rules`.

### Task 4: Access codes, password hashing, sessions

**Files:**
- Create: `src/lib/auth.ts`, `tests/auth.test.ts`

**Interfaces:**
- Produces:
  - `newAccessCode(): string` — 6 ASCII digits from `crypto.getRandomValues`
  - `hashSecret(secret: string, salt?: string): Promise<{ hash: string; salt: string }>` — PBKDF2-SHA256, 100 000 iterations, WebCrypto
  - `verifySecret(secret: string, hash: string, salt: string): Promise<boolean>`
  - `signSession(payload: { kind: 'pilgrim' | 'staff'; id: string; role?: Role; exp: number }, key: string): Promise<string>` and `readSession(token: string, key: string, now?: number): Promise<Payload | null>` — HMAC-SHA256, returns `null` when tampered or expired
  - Constants: `PILGRIM_SESSION_DAYS = 90`, `STAFF_SESSION_HOURS = 12`, `MAX_FAILED_LOGINS = 5`, `LOCK_MINUTES = 15`

- [ ] **Step 1:** Write tests: code matches `/^\d{6}$/`; `verifySecret` true for the right secret and false for a wrong one; a token with one changed character reads as `null`; a token past `exp` reads as `null`.
- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement. **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Commit: `feat: access codes, hashing and signed sessions`.

### Task 5: Public home page

**Files:**
- Create: `src/lib/trips.ts`, `src/app/page.tsx`, `src/app/terms/page.tsx`, `public/media/*` (the five clips and hotel photos from the canvas assets), `tests/trips.test.ts`

**Interfaces:**
- Consumes: `db`, `capacity`.
- Produces: `getOpenTrip(): Promise<Trip | null>`; `seatsTaken(tripId: string): Promise<number>` — sum of `seatsNeeded` over bookings in `pending|review|paid`; `getSettings(): Promise<Record<string, string>>`.

- [ ] **Step 1:** Write tests: with bookings of 2 (paid), 3 (pending), 1 (expired), 4 (visa_only paid), `seatsTaken` is `5`.
- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement `src/lib/trips.ts`. **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Build `page.tsx` from the `Main` artboard: mobile full-bleed video hero, three arches on desktop, facts strip, programme, hotel, three service cards, three steps, closing section, footer from settings. Videos use `preload="none"` with posters and start after first paint. When the trip is full the CTA reads "انضم لقائمة الانتظار" and is disabled with a phone link (waitlist is Phase 2).
- [ ] **Step 6:** Build `terms/page.tsx` from the `Terms` artboard, bracketed values from settings.
- [ ] **Step 7:** Commit: `feat: public home and terms pages`.

### Task 6: Registration

**Files:**
- Create: `src/lib/registration.ts`, `src/app/api/register/route.ts`, `src/app/register/page.tsx`, `src/app/register/steps/*.tsx`, `tests/registration.test.ts`

**Interfaces:**
- Consumes: Tasks 2–5.
- Produces:
  - `type RegistrationInput = { tripId; service; roomType?; payMethod; lead: PersonInput; companions: PersonInput[]; acceptedTerms: boolean }`
  - `createBooking(input: RegistrationInput, now: Date): Promise<{ ok: true; bookingId: string; number: string; accessCode: string; amount: number | null } | { ok: false; error: 'trip_closed' | 'trip_full' | 'duplicate_passport' | 'invalid'; fields?: Record<string, string> }>`
  - `POST /api/register` → same shape as JSON; sets the pilgrim session cookie on success.

Rules: all identifier fields pass through `normalizeDigits`. Required for every person: `name_ar`, `name_en`, `nationality`, `gender`, `birth_date`, `passport_no`, `passport_expiry`; lead also `phone`, `emergency_name`, `emergency_phone`. `acceptedTerms` must be true. Seat check, sequence allocation and inserts run in one `db.batch` guarded by a conditional insert so that an over-capacity booking inserts nothing. `passport_warning` is set per person from `passportOk`; it does not block. The access code is returned once and only its hash is stored.

- [ ] **Step 1:** Write tests:
  - happy path: lead + 1 companion, `trip_visa` → `amount === 2050`, `number` matches `/^SH-1218-\d{3}$/`, two pilgrim rows, `hold_until` 48 h ahead
  - `visa_only` → `amount === null`, number starts `VS-`, `seatsTaken` unchanged
  - 97 seats taken, booking for 2 → `trip_full`, no rows inserted
  - two concurrent bookings for the last seat → exactly one `ok: true`
  - passport already on this trip → `duplicate_passport`
  - Arabic-Indic digits in `passport_no` are stored as ASCII
  - missing `emergency_phone` → `invalid` with `fields.emergency_phone`
  - passport expiring 2027-06-17 → booking succeeds with `passport_warning = 1`
- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement `createBooking` and the route. **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Build the five-step form from the `Register` artboard (service, personal data, documents, companions, payment) and the success screen showing booking number, access code and Fawran instructions, or the "we will contact you" note for `visa_only`. Draft autosaves to `localStorage` key `siraj:reg:<tripId>` on every change, excluding files, and is cleared on success. Step 3 uploads are wired in Task 7.
- [ ] **Step 6:** Commit: `feat: registration with companions and seat hold`.

### Task 7: Document upload

**Files:**
- Create: `src/lib/documents.ts`, `src/lib/image-client.ts`, `src/app/api/documents/route.ts`, `tests/documents.test.ts`

**Interfaces:**
- Consumes: pilgrim session (Task 4), `DOCS`.
- Produces:
  - `compressImage(file: File): Promise<Blob>` (browser) — longest side ≤ 1600 px, JPEG quality 0.8; throws `Error('unsupported')` if the browser cannot decode the file
  - `saveDocument(args: { pilgrimId: string; kind: DocKind; bytes: ArrayBuffer; contentType: string }): Promise<{ ok: true; id: string } | { ok: false; error: 'too_large' | 'bad_type' }>` — max 5 MB after compression; types `image/jpeg|image/png|image/webp`; key `trips/<tripId>/pilgrims/<pilgrimId>/<kind>-<uuid>.jpg`; replaces an earlier document of the same kind
  - `POST /api/documents` (multipart: `pilgrimId`, `kind`, `file`) — the session's booking must own `pilgrimId`

- [ ] **Step 1:** Write tests: 6 MB → `too_large`; `application/pdf` → `bad_type`; second upload of `passport` leaves one row with the new key and status `uploaded`; a session from another booking gets HTTP 403.
- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement. **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Wire the three upload tiles in step 3 and in the companion form; show per-tile states "جارٍ الرفع", "تم", and the error "تعذّر قراءة الصورة، التقطها مرة أخرى بكاميرا الجوال" for `unsupported`.
- [ ] **Step 6:** Commit: `feat: private document upload to R2`.

### Task 8: Pilgrim login and portal

**Files:**
- Create: `src/lib/pilgrim-auth.ts`, `src/app/api/login/route.ts`, `src/app/login/page.tsx`, `src/lib/portal.ts`, `src/app/portal/page.tsx`, `tests/pilgrim-auth.test.ts`, `tests/portal.test.ts`

**Interfaces:**
- Produces:
  - `loginPilgrim(idOrPassport: string, code: string, now: Date): Promise<{ ok: true; bookingId: string } | { ok: false; error: 'invalid' | 'locked'; until?: string }>` — matches the lead pilgrim's `qid` or `passport_no` on the most recent booking, increments `failed_logins`, locks for `LOCK_MINUTES` after `MAX_FAILED_LOGINS`, resets on success; the same `invalid` error whether the number or the code is wrong
  - `getPortal(bookingId: string, now: Date): Promise<PortalView>` — `{ lead, number, trip, daysLeft, steps[], payment: { due, amount, method, fawranName }, details, documents[{ kind, status }], companions[] }`; never includes `r2_key`

- [ ] **Step 1:** Write tests: correct pair logs in; wrong code five times → sixth attempt with the right code returns `locked`; after 15 minutes the right code works; Arabic-Indic digits in both fields work; `getPortal` output contains no `r2_key` property at any depth; `daysLeft` is `19` on 2026-11-29 for the seed trip.
- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement. **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Build the pages from the `Login` and `Portal` artboards. "تذكّرني على هذا الجوال" checked → 90-day cookie, unchecked → session cookie. `/portal` without a session redirects to `/login`.
- [ ] **Step 6:** Commit: `feat: pilgrim login and portal`.

### Task 9: Receipts and payments

**Files:**
- Create: `src/lib/payments.ts`, `src/app/api/receipt/route.ts`, `tests/payments.test.ts`

**Interfaces:**
- Produces:
  - `submitReceipt(bookingId: string, bytes: ArrayBuffer, contentType: string, now: Date): Promise<{ ok: true }>` — stores under `receipts/<bookingId>/<uuid>.jpg`, inserts a `payments` row with status `review`; booking `pending → review`; an `expired` booking stays `expired` but the row is still inserted
  - `decidePayment(paymentId: string, decision: 'confirm' | 'reject', staffId: string, note?: string): Promise<{ ok: true } | { ok: false; error: 'no_seat' | 'not_found' }>` — confirm sets booking `paid`; confirming for an `expired` booking re-checks seats and returns `no_seat` when the trip is full; reject returns a `review` booking to `pending`; both write `audit_log`
  - `recordCash(bookingId: string, amount: number, staffId: string): Promise<{ ok: true }>`
  - `setVisaOnlyAmount(bookingId: string, amount: number, staffId: string): Promise<{ ok: true }>`

- [ ] **Step 1:** Write tests for each transition above, including: confirm on an expired booking with a free seat → `paid`; with none → `no_seat` and the booking stays `expired`; every decision adds one `audit_log` row.
- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement. **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Wire "رفع صورة الإيصال" in the portal using `compressImage`.
- [ ] **Step 6:** Commit: `feat: receipt upload and payment decisions`.

### Task 10: Staff login, roles, trips

**Files:**
- Create: `src/lib/staff.ts`, `src/app/admin/login/page.tsx`, `src/app/admin/layout.tsx`, `src/app/admin/trips/page.tsx`, `src/app/api/admin/trips/route.ts`, `scripts/create-staff.ts`, `tests/staff.test.ts`

**Interfaces:**
- Produces:
  - `loginStaff(email: string, password: string): Promise<{ ok: true; staff: Staff } | { ok: false }>`
  - `can(role: Role, action: Action): boolean` — `admin`: everything; `booking`: registrants, documents, payments, export; `supervisor`: registrants read-only, no payments, no export
  - `requireStaff(action: Action): Promise<Staff>` — throws a 401/403 response
  - `saveTrip(input: TripInput, staffId: string): Promise<{ ok: true; id: string } | { ok: false; fields: Record<string, string> }>` — `return_date > depart_date`, `register_until ≤ depart_date`, `buses ≥ 1`, prices > 0; new trips start as `draft`
  - `scripts/create-staff.ts <email> <name> <role>` prints a generated password once

- [ ] **Step 1:** Write tests: `can('supervisor', 'payments.decide')` is false; `can('booking', 'export')` is true; inactive staff cannot log in; `saveTrip` with `return_date` before `depart_date` fails with `fields.return_date`.
- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement. **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Build the admin shell (sidebar from the `Admin` artboard; Phase 2 sections shown disabled with "قريبًا") and the trips screen with the new-trip form.
- [ ] **Step 6:** Commit: `feat: staff login, roles and trip management`.

### Task 11: Registrants and document review

**Files:**
- Create: `src/lib/registrants.ts`, `src/app/admin/registrants/page.tsx`, `src/app/admin/registrants/[id]/page.tsx`, `src/app/api/admin/documents/[id]/route.ts`, `tests/registrants.test.ts`

**Interfaces:**
- Produces:
  - `listRegistrants(tripId: string, opts: { q?: string; filter?: 'all' | 'unpaid' | 'docs' | 'passport' }): Promise<RegistrantRow[]>` — `q` matches name, phone or booking number after `normalizeDigits`
  - `tripStats(tripId: string): Promise<{ registered: number; capacity: number; paid: number; unpaid: number }>`
  - `reviewDocument(docId: string, status: 'accepted' | 'unclear', staffId: string, note?: string): Promise<{ ok: true }>`
  - `resetAccessCode(bookingId: string, staffId: string): Promise<{ code: string }>` — new 6-digit code, clears `failed_logins` and `locked_until`, writes `audit_log`; shown once to staff with a prefilled `https://wa.me/<phone>` link to send it
  - `GET /api/admin/documents/[id]` streams the image from R2 after `requireStaff('documents.view')`, with `Cache-Control: private, no-store`

- [ ] **Step 1:** Write tests: after `resetAccessCode` the old code fails and the new one logs in; filter `unpaid` excludes `paid`; filter `passport` returns only `passport_warning = 1`; search `٠١٤٧` finds phone `+974 5550 0147`; document route without a staff session returns 401.
- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement. **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Build the list (stats, search, chips, table) and the single-pilgrim page (data, documents with accept/unclear, companions, payments). A passport warning shows as the alert style used in the artboard.
- [ ] **Step 6:** Commit: `feat: registrants list and document review`.

### Task 12: Payments screen and Excel export

**Files:**
- Create: `src/app/admin/payments/page.tsx`, `src/app/api/admin/payments/route.ts`, `src/lib/export.ts`, `src/app/api/admin/export/route.ts`, `tests/export.test.ts`

**Interfaces:**
- Consumes: Task 9 functions, `listRegistrants`.
- Produces: `buildWorkbook(tripId: string): Promise<Uint8Array>` — one sheet "المسجلون", right-to-left, one row per person, columns in this order: رقم الحجز، الاسم بالعربية، الاسم بالإنجليزية، صلة القرابة، الجنسية، الجنس، تاريخ الميلاد، رقم البطاقة، رقم الجواز، انتهاء الجواز، الجوال، الخدمة، نوع الغرفة، المبلغ، طريقة الدفع، حالة الدفع، حالة المستندات، جهة الطوارئ، هاتف الطوارئ، تاريخ التسجيل. Passport, QID and phone cells are text so leading zeros survive.

- [ ] **Step 1:** Write `tests/export.test.ts`: parse the returned bytes with `xlsx`; header row equals the list above; a booking with one companion yields two data rows sharing the booking number; a passport number `0123456` reads back as the string `'0123456'`.
- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement with SheetJS. **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Build the payments screen from the artboard (receipts awaiting review with view / confirm / reject, record cash, set amount for "تأشيرة فقط") and the export button, which downloads `registrants-<depart_date>.xlsx` and requires `can(role, 'export')`.
- [ ] **Step 6:** Commit: `feat: payments screen and Excel export`.

### Task 13: Hold expiry

**Files:**
- Create: `src/lib/holds.ts`, `src/worker-cron.ts` (or the adapter's scheduled-handler location), `tests/holds.test.ts`
- Modify: `wrangler.jsonc` (cron trigger, hourly)

**Interfaces:**
- Produces: `expireHolds(now: Date): Promise<number>` — bookings in `pending` with `hold_until < now` become `expired`; returns the count. `review` and `paid` are never expired.

- [ ] **Step 1:** Write tests: pending past hold → `expired`; pending within hold unchanged; `review` past hold unchanged; an expired booking no longer counts in `seatsTaken`.
- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement and register the hourly trigger. **Step 4:** Run; expect PASS.
- [ ] **Step 5:** The portal shows an expired booking with "انتهت مهلة الدفع. تواصل معنا لإعادة الحجز." and the phone link.
- [ ] **Step 6:** Commit: `feat: expire unpaid holds after 48 hours`.

### Task 14: End-to-end check and launch checklist

**Files:**
- Create: `tests/e2e/register-to-paid.test.ts`, `docs/launch-checklist.md`

- [ ] **Step 1:** Write the e2e test against a local Worker: create a booking with one companion → log in with the returned code → upload three documents for each person → submit a receipt → staff confirms → portal shows the payment step complete → export contains both people.
- [ ] **Step 2:** Run; expect PASS.
- [ ] **Step 3:** Write `docs/launch-checklist.md`: custom domain attached; `SESSION_SECRET` set; first admin created; settings filled (license number, office address, Fawran name, meeting point); terms text approved by the campaign; R2 bucket confirmed private; weekly D1 export scheduled; the six screens checked on a real Android phone and a real iPhone at 360 px and 390 px wide.
- [ ] **Step 4:** Commit: `test: end-to-end registration flow and launch checklist`.
