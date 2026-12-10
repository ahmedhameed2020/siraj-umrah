# ADR-010: Pilgrim portal becomes a tabbed app shell with a stage-driven home

**Status:** Accepted · **Date:** 2026-12-10 · **Feature:** portal-app

## Context
Review found the portal is one 4,700px web page with no navigation in the browser, a marketing tab bar when installed, competing hero cards, no dark mode, weak offline behaviour exactly where pilgrims need it (the Haram), no notion of which traveller holds the phone, no visa status, and a dead-end pay page.

## Decision
A pilgrim shell (app bar + 4 bottom tabs) wraps every signed-in pilgrim screen in all modes; the home shows one hero card computed by a pure `stageOf()`; wallet and help get their own cached routes; the session carries the pilgrim id; receipts are uploaded as `payment_claims` and reviewed by admin through the inbox; dark mode and a single component system via tokens; logical CSS only so Phase 2 (en/ur, LTR) drops in.

## Alternatives Considered
| Alternative | Why not |
|---|---|
| Restyle the single long page | Keeps the navigation and offline problems |
| Native app (React Native) | Store review, install friction; most pilgrims arrive via WhatsApp links |
| Client-side SPA router | Loses no-JS robustness and server rendering; View Transitions give the app feel cross-document |

## Consequences
More routes to cache and keep in sync; the old `nextStep` stays for staff texts until replaced. Receipt claims add an admin step but remove WhatsApp-only receipts.
