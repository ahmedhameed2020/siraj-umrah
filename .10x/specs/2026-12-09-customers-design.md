# Customers (CRM phase 1) — design (approved 2026-12-09)
Slug `customers`. Owner approved direction, the organised list mockup, and the technical part (in Arabic).
Scope: what «واصل» cannot do because it does not know bookings. (1) one row per number, linked to bookings by phone; (2) audience lists by status and one-tap sending of a trip ad; phase 2 (coupons, group discounts) deferred — must follow the money rules (original value, owner-approved settlement).
Status is computed, never stored: upcoming (seat-holding booking, trip not back) > past (paid, trip back) > asked (WhatsApp conversation or any other booking) > new.
Import: any file; phone required; name/label/note/last message optional; merge by last-8-digit key; staff note and typed name never overwritten; dry-run preview; chunks of 250; max 5000 rows.
Sending: wa.me link + record per tap; daily cap (setting crm_daily_cap, default 50, admin edits); «لا تراسلني» excluded; never twice per campaign; resumes.
Access: admin + booking; no amounts anywhere.
