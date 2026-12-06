# Staging (بيئة الاختبار)

| | Production | Staging |
|---|---|---|
| Worker | `siraj-umrah` | `siraj-umrah-staging` |
| Domain | sirajumrah.com | staging.sirajumrah.com (behind Cloudflare Access) |
| D1 | `siraj` (f647e64b…) | `siraj-staging` (dfeed3c4…) |
| R2 | `siraj-files` | `siraj-files-staging` |
| Session key | own `session_key` / `SESSION_SECRET` | its own, generated in its own D1 |
| Connector key | own | its own, generated in its own D1 |
| Build | `npx opennextjs-cloudflare build` | `NEXT_PUBLIC_APP_ENV=staging npx opennextjs-cloudflare build` |
| Deploy | `npx opennextjs-cloudflare deploy` | `npx opennextjs-cloudflare deploy -- --env staging` |
| Branch | `main` | `visa-centre` |

On staging every page shows a band («بيئة اختبار · بيانات اصطناعية فقط»), search engines are told not to index,
and every link that would reach a real person or site (WhatsApp, calls, e-mail, maps, other sites) is stopped.
The platform sends no e-mail or SMS of its own; WhatsApp messages are links staff open, and those are stopped.

Data: synthetic only. Real pilgrim lists must never be imported here.

Schema: all 24 migrations applied to `siraj-staging` (recorded in its `d1_migrations`).
