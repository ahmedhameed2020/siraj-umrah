# Staff accounts pages — design (approved 2026-12-09)

Feature slug: `staff-pages`. Owner approved both the visual mockup (v2, 9/10) and the technical part in chat.

## Problem
`/admin/staff` showed every colleague with four open forms plus the visa-permission grid; long and cluttered.
Its header claimed booking staff can «تأكيد الدفع وتعديل المبلغ», which contradicts the code and the owner's rule (money is admin-only).
Missing: edit name/email, phone, last sign-in, lock status + unlock, per-colleague activity, generated temporary password with a WhatsApp hand-off, confirmation before disabling or demoting.

## Pages (all admin-only)
- `/admin/staff` — list grouped: «يحتاج انتباهك» (locked, or never changed the temporary password), «فعّالون», «معطَّلون» (collapsed). Each card: name, one status badge only when it needs attention, grey line «الدور · آخر دخول». The signed-in admin is one line at the bottom with a link to «كلمة مروري». Correct roles line at the top. Button «+ إضافة موظف».
- `/admin/staff/new` — name, email, phone (optional), role. Temporary password generated in the browser into an editable field (min 10). After save: green box showing the password once, copy button, «أرسل له بيانات الدخول على واتساب» (wa.me link, only if a phone exists).
- `/admin/staff/[id]` — sections: البيانات (inline edit + one save) · الدور والصلاحيات (role select + visa permission chips; role defaults locked, extras marked «إضافية»; one save) · الدخول (last sign-in; red strip with «فك القفل» only while locked; «كلمة مرور مؤقتة جديدة» → same one-time box + WhatsApp) · سجل النشاط (last 30, no money) · منطقة الخطر (disable/enable with a confirm dialog). Demoting an admin also confirms. Own account → redirect to the list.

## Data
Migration 0030: `staff.phone TEXT`, `staff.last_login_at TEXT`. Login success sets `last_login_at`.

## Rules
- Activity text never shows amounts: payments/refunds/amount changes read «سجّل دفعة على الحجز SR-…» etc.
- The temporary password is never stored in plain text and is shown once: it travels back to the browser through the browser itself (sessionStorage, keyed by staff id, cleared on read), never through the URL or a cookie.
- Existing guards stay: not on yourself, last active admin, sessions end on disable/role change (salt-bound session + connector token revocation).
- No inline styles; new classes in `admin-theme.css` under `.adm`.

## Tests
Edit details (+ duplicate email, invalid phone), unlock, last login recorded, non-admin blocked, activity has no money, migration applies.
