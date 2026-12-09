# ADR-002: Staff management as list + per-colleague page; temporary password shown once via the browser

**Status:** Accepted
**Date:** 2026-12-09
**Feature:** staff-pages
**Author:** 10x-Team (Architect + Staff Engineer)

## Context
The single staff page rendered every action for every colleague. The owner wants it organised and asked for a generated temporary password that can be sent on WhatsApp. The panel works with plain form posts and redirects (no page script needed), and a password must not end up in a URL, log or cookie.

## Decision
Split into `/admin/staff`, `/admin/staff/new` and `/admin/staff/[id]`, all server components posting to `/admin/do/staff-*`. The temporary password is generated in the browser (`crypto.getRandomValues`) by a small client component, kept in `sessionStorage` under the colleague's id when the form is submitted, and shown once by the same component on the page the redirect lands on, then removed. The server only ever stores its hash. Two columns are added: `staff.phone`, `staff.last_login_at`.

## Alternatives Considered
| Alternative | Pros | Cons | Why Not |
|---|---|---|---|
| Expand/collapse cards on one page | No navigation | Heavy page as staff grows; forms still all in the DOM | Owner chose list + page |
| Server generates password, flash cookie | Works without script | Secret in a cookie / response headers; more moving parts | Browser-side generation keeps the secret on the admin's device |
| Password in the redirect URL | Simplest | Lands in history, logs, Referer | Unacceptable |

## Consequences
Positive: short list, focused pages, unlock and activity visible. Negative: the one-time display needs script; without it the admin still sees the password in the field before saving. Risks: sessionStorage is per-tab — if the admin saves in one tab and loses it, he issues a new temporary password (cheap).

## Dependencies
Relies on existing session salt-binding and `revokeTokensFor` to end sessions on disable/role change.
