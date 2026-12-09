# staff-pages — dba
Migration 0030: `staff.phone TEXT`, `staff.last_login_at TEXT` (nullable, additive, safe on live data). Activity query joins audit_log → bookings/pilgrims/documents for the booking number, LIMIT 30/200; audit_log is small, no index added.
