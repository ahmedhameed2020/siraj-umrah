# Settings centre — design

**Date:** 2026-12-10 · **Slug:** `settings-center` · **ADR:** 008 · **Migration:** none (key/value `settings` table already exists)
**Owner's ask:** move التوقيع والختم and كلمة المرور out of the sidebar footer into an organised admin settings page, with the platform's valuable settings (address, logo upload, everything a global platform has). Approved plan incl. app icon from the logo (10/10). Fix the sidebar "shake".

## Why
Phones, address, license, IBAN, meeting point, links are today only changeable by migration.

## Page `/admin/settings?s=<section>`
Section list (2-col grid on phone, side list ≥900px) + one open section. Sections:

| s | Title | Who | Fields (settings keys) |
|---|---|---|---|
| `campaign` (default for admin) | الحملة والترخيص | admin | brand_name_ar, brand_name_en, company_name_ar, company_name_en, license_no, license_until (date), verify_url |
| `contact` | التواصل والعنوان | admin | phone, phone_2, phone_3, email, office_address, address_national, map_url, meeting_point (textarea), whatsapp_channel, review_url |
| `identity` | الهوية: الشعار والختم | admin | logo upload/remove + signature/stamp (move the /admin/office UI here; /admin/office redirects to `?s=identity`) |
| `payment` | الدفع والبنك | admin | fawran_cr, bank_name, iban |
| `features` | المزايا والخدمات | admin | visa centre toggle (existing setFeature), connector state, links: /admin/referrals, /admin/messages, /admin/staff |
| `account` (default for non-admin) | حسابي | all staff | link/embedded change-password (existing /admin/password flow), link to «ما يصلني» /admin/notifications/settings |

Non-admins only see `account`. Each section is its own `<form>` posting to `/admin/do/settings-save` with `section`; shows «آخر تعديل: <name> · منذ…» from audit_log; `?done=saved` / `?error=<field>:<code>` banners; uses the form kit (Section, Field, SaveBar).

## Contract — `src/lib/settingsAdmin.ts`
```ts
export type SettingsSection = 'campaign' | 'contact' | 'payment'
export interface FieldDef { key: string; label: string; hint?: string; kind: 'text'|'phone'|'email'|'url'|'date'|'iban'|'textarea'|'number'; required?: boolean; dir?: 'ltr'|'rtl'; max?: number }
export const SECTIONS: Record<SettingsSection, { title: string; fields: FieldDef[] }>
export function validateField(def: FieldDef, raw: string): { ok: true; value: string } | { ok: false; error: 'required'|'invalid'|'too_long' }
  // phone: Qatar/intl, normalised '+974 XXXX XXXX'; email; url must be https://; date YYYY-MM-DD; iban: QA + 2 digits + 4 letters + 21 alnum (spaces stripped, upper); max default 200 (textarea 600)
export function saveSection(db, section, input: Record<string,string>, actor: { id: string; role: Role }): Promise<{ ok: true; changed: string[] } | { ok: false; error: 'forbidden' } | { ok: false; error: 'invalid'; field: string; code: string }>
  // admin only; validates all first, writes only changed keys in one batch + one audit_log row 'settings.save' entity 'settings' entity_id=section detail {changed:[keys]} (never values of iban)
export function lastChange(db, section): Promise<{ name: string; at: string } | null>
export function licenseWarning(settings: Record<string,string>, now: Date): { daysLeft: number } | null   // ≤60 days or past
// Logo
export const MAX_LOGO_BYTES = 2 * 1024 * 1024
export function pngSize(bytes: Uint8Array): { w: number; h: number } | null
export function saveLogo(db, bucket, bytes, staffId): Promise<{ ok: true } | { ok: false; error: 'bad_file'|'too_large'|'not_square'|'too_small' }>   // PNG only, square, ≥512px; R2 key brand/logo-<uuid>.png, settings.logo_key; audit; old key retired (audit file.retired)
export function removeLogo(db, staffId): Promise<void>
export function loadLogo(db, bucket): Promise<{ body: ReadableStream; contentType: string; etag: string } | null>
export function logoUrl(settings): string | null   // '/brand/logo?v=<first 8 chars of key id>' or null
```
Public route `src/app/brand/logo/route.ts`: serves the logo (Cache-Control public, max-age=86400, immutable when ?v given), 404 → redirect to /icons/icon-512.png.
Manifests (`src/app/manifest.ts`, `src/app/admin/app.webmanifest/route.ts`): when a logo is set, icons = logoUrl with sizes "512x512" and "192x192" (browser scales; purpose any) — maskable keeps the static file. Sidebar head, `/admin/cards`, receipts/papers that show the static icon → use logoUrl ?? static.

## Actions (`/admin/do`)
`settings-save` (section, fields) · `logo-upload` (multipart file) · `logo-remove`. Admin only. Same-origin already enforced.

## Sidebar
Footer becomes one row: avatar + name/role (link → `/admin/settings?s=account`), bell, gear (→ `/admin/settings`), logout. Remove `.adm-side-me` row. Remove الإدارة-tab need for office. Shake: `html.adm { scrollbar-gutter: stable }` on ≥900px; remove `.adm-side nav a:active { transform }`; keep main fade but opacity only (already).

## Home warning
`/admin` (today page) shows a banner for admin when `licenseWarning` returns a value: «ترخيص الحملة ينتهي خلال 45 يومًا — حدّث البيانات» linking to `?s=campaign`.

## Tests
`tests/settings-admin.test.ts`: validation per kind (phone normalise, iban, url https only, date), saveSection only admin, only changed keys, audit row without IBAN value, required fields, licenseWarning boundaries, pngSize + saveLogo (non-png, not square, too small, ok), logoUrl.
