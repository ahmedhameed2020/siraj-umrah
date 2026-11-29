# siraj-umrah

منصة حملة سراج الحرمين للعمرة: تسجيل المعتمرين ومتابعة الحجوزات.

- Design doc: https://claude.ai/artifact/XieRshAJFwBVwV8E3vw4a9
- Screens: https://claude.ai/artifact/D3HrpuDgNgMRMaHXCySBi4
- Phase 1 plan: `docs/superpowers/plans/2026-11-29-phase1-registration-and-tracking.md`

## Develop

```
npm install
npm test
```

## Run locally

```
cp .dev.vars.example .dev.vars
npm run db:local      # create the local database and seed trip
npm run dev           # Next.js dev server
npm run preview       # build and run in the Workers runtime
```

## Deploy

Hosted on Cloudflare Workers through the OpenNext adapter, with a D1 database (`siraj`) and a private R2 bucket (`siraj-docs`).

1. Create the D1 database `siraj` and put its id in `wrangler.jsonc`.
2. Create the R2 bucket `siraj-docs`.
3. Set the secret `SESSION_SECRET` (a long random string).
4. `npm run db:remote`, then `npm run deploy`.
