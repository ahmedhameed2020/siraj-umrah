# staff-pages — architect
- List + per-colleague page + new page; all mutations stay on `/admin/do/staff-*` (admin-only branch). ADR-002.
- New lib functions in `src/lib/staff.ts`: `getStaffMember`, `updateStaffDetails`, `unlockStaff`, `staffActivity`; `listStaff` returns phone, last_login_at, locked_until.
- One client component `StaffPassword` (generate + one-time reveal + WhatsApp) and `ConfirmSubmit` (dialog before a dangerous form submit).
- Failure modes: duplicate email → error; demoting/disabling last admin → existing guard; missing phone → WhatsApp button hidden.
