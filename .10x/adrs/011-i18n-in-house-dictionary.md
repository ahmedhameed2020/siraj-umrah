# ADR-011: In-house typed dictionaries, cookie locale, route-group root layouts

**Status:** Accepted · **Date:** 2026-12-10 · **Feature:** i18n

## Context
Pilgrims are often non-Arabic speakers (South Asian, English-speaking expats). Owner approved English and Urdu for the pilgrim/visitor side incl. registration; staff panel stays Arabic. Next 16 App Router on Workers; about 850 UI strings + guide content.

## Decision
Small in-house `t()` over typed TS dictionaries (`en`/`ur` `satisfies Dict` derived from `ar` so tsc fails on missing keys); locale from cookie → booking.lang → Accept-Language; no URL prefixes; two root layouts via route groups so `<html lang dir>` is right per request while /admin stays ar/rtl; Intl for numbers/dates/plurals; religious text stays Arabic with transliteration and meaning.

## Alternatives Considered
| Alternative | Why not |
|---|---|
| next-intl | Works, but its typing checks only used keys — a missing Urdu key wouldn't fail the build; extra dependency/runtime in the Worker |
| `/en/...` URL prefixes | Shared WhatsApp links and the PWA start_url would split by language; pilgrims switch language on one device |
| Translating the whole admin too | Not requested; staff are Arabic speakers |

## Consequences
One-time move of app folders into route groups (URLs unchanged). Every new pilgrim string must go through the dictionaries (guard test). Translations need human review before being called final.
