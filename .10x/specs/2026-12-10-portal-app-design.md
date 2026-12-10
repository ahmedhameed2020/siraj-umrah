# Pilgrim portal as a native-feeling app — Phase 1 design

**Date:** 2026-12-10 · **Slug:** `portal-app` · **ADR:** 010 · **Migration:** `0037_payment_claims.sql`
Approved by the owner after a 3-agent review (functional, visual, i18n). Phase 2 (English/Urdu incl. /register) and Phase 3 (translation review) follow in separate PRs — **Phase 1 must not hard-code new layout assumptions that break LTR**: use logical CSS properties only (margin-inline, inset-inline, text-align:start), mirror arrows with CSS, keep new strings in one place per component.

## Information architecture (signed-in pilgrim)
Bottom tab bar on every pilgrim screen, in the browser too (not only installed): 
| Tab | Route | Content |
|---|---|---|
| حجزي | `/portal` | greeting with the signed-in pilgrim's name; ONE stage hero card (below); compact status list (payment, documents per person, visa per person); companions; push opt-in (once, dismissible); review/quote/invite only after return (one at a time) |
| حافظتي | `/portal/wallet` | pass + QR (QR full-screen on tap), visa files, documents (upload/re-upload), trip sheet (bus, room, hotel, supervisor, meeting point), receipts & papers, guard card. Works offline. |
| الدليل | `/guide` | as today (keep its app bar/carousel style) |
| مساعدة | `/portal/help` | «تُهت؟» (only during trip, else hidden) → /portal/lost, call supervisor/office, WhatsApp office, guard card, FAQ links, logout, (language placeholder row for Phase 2) — red dot on tab when an alert is open |
Not signed in: /guide keeps the public tab set; marketing pages keep the marketing TabBar.

## Stage hero (`src/lib/portalStage.ts`, pure, tested)
`stageOf(input): Stage` where Stage.kind ∈ `cancelled | review | pay | docs | visa | travel_week | during | after | ready` with title/subtitle/cta {label, href}/tone ('action'|'ok'|'info'). Rules: cancelled/expired → cancelled; review → «نراجع إيصالك»; during trip → during (today's city/day N, hotel+room, supervisor call, map); travel week (≤7 days before depart) → travel_week (countdown, bus, meeting point); missing/unclear docs → docs FIRST when paid>0 (deposit made) even if remaining>0; remaining>0 → pay (amount + deadline); any pilgrim visa not issued → visa timeline; after return → after (one ask); else ready. Replaces `nextStep` usage on the home.

## Who is holding the phone
`startPilgrimSession(db, bookingId, pilgrimId)` stores `pid`; `getPilgrimSession(db)` → `{ bookingId, pilgrimId|null }` (old tokens without pid still valid → null → lead). Login stores the pilgrim matched by ID number. Greeting, `/api/my-trip`, lost default traveller, wallet pass order use it.

## Visa per person
Timeline chips per pilgrim from `pilgrims.visa_status` (none → «لم تُقدَّم», applied → «قُدّمت», issued → «صدرت» + file link, rejected → «رُفضت — تواصل معنا»). No visa-only trips flag issues.

## Pay (`/pay`)
Signed in: amount due, booking number as the transfer reference (copy button), deadline, Fawran + bank details, WhatsApp prefilled («دفعت <amount> لحجز <number>»), and **«ارفع إيصال التحويل»** (image/PDF ≤5 MB) → `POST /api/receipt` → `payment_claims` row + booking status → `review` (only from pending) + inbox task. Not signed in: as today.
Staff: inbox task kind `receipt` (admin only — money) «إيصال تحويل: <name> · <number>» → booking page `?tab=pay` shows the claim (view file, «اعتمدتُ الدفعة» → records nothing automatically; staff records payment as usual then marks claim accepted; «رفض» with note → booking back to pending). Endpoint file served via staff-only route.

## Offline / PWA
`start_url: '/portal'`; SW caches `/portal`, `/portal/wallet`, `/portal/help`, `/portal/lost`, `/portal/trip`, `/api/my-trip`, guide pages; navigation to `/` offline falls back to cached `/portal` then `/guide`; offline page links to wallet/guide/help and reads the campaign phone from cache (no hard-coding); «آخر تحديث: …» stamp on cached wallet. Install prompt only inside the portal with reason «يعمل في الحرم بلا إنترنت».

## Visual system
Tokens in `tokens.css` + dark mode via `prefers-color-scheme` (background #0E1F18, surface #15291F, text #ECEFEA, gold #D8B871, maroon #9B2C4E; QR/papers stay white). One card (white, 20px radius, 1px #E3E8E3, soft shadow, 16px pad), one hero per screen, three buttons (primary maroon, secondary green tonal, tertiary text), min 48px, secondary text ≥15px, one radius scale. App bar component (56px + safe area, green, gold hairline, back chevron mirrored by dir, centred title, one trailing action) on all pilgrim screens incl. papers and /i/[code]. Bottom tabs: 64px + safe area, full width, frosted, active = maroon icon + green-50 pill. Motion: cross-document View Transitions (`@view-transition { navigation: auto }`), 200–280ms, pressed scale .97, reduced-motion respected. Hide `.site-footer` and marketing TabBar on pilgrim screens. Papers: sticky app bar with back + print; narrow screens show passengers as stacked rows.

## Merged «تُهت»
Guide's «أنا تهت» (GuideTrip.tsx) → if signed in and trip in progress, link to `/portal/lost`; else call/WhatsApp office as today.

## Quick fixes included
DocumentUploads → `router.refresh()` after success; documents open in same tab with app bar + friendly not-found; portal queries in `Promise.all`; one checklist (keep GuideChecklist, remove the wallet duplicate or point to it); fix duplicate h1 and rating aria; 48px targets.

## Agents & file ownership
- **A — shell & design system:** tokens.css, site.css/account.css/guide.css visual parts, new `src/components/pilgrim/AppBar.tsx`, `PilgrimTabs.tsx`, `src/app/portal/layout.tsx` (shell), guide/pay/i layouts or page wrappers for the app bar, TabBar.tsx/SiteFooter visibility, papers toolbar/table, Pwa.tsx install prompt placement.
- **B — portal content & identity:** src/lib/portalStage.ts (+tests), session.ts pilgrimId, login + src/app/portal/do/[action]/route.ts, /api/my-trip, src/app/portal/page.tsx (home), new /portal/wallet and /portal/help pages, PortalWallet/WalletClient/TripDayCard/DocumentUploads/QuoteCard tweaks, lost default traveller, GuideTrip merge.
- **C — pay, receipts, offline:** migration 0037 (written), src/lib/claims.ts (+tests), `src/app/api/receipt/route.ts`, staff file route `src/app/admin/claims/[id]/route.ts`, /pay page, inbox.ts `receipt` kind + TaskCard/words look, booking page pay tab claim block + actions `claim-accept`/`claim-reject` in admin/do route, public/sw.js, public/offline.html, src/app/manifest.ts start_url.
