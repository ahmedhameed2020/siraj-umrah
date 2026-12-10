# device-setup-gate: built
- migrations/0039_app_seen.sql, src/lib/device.ts, src/app/api/app-seen/route.ts
- src/components/pilgrim/SetupGate.tsx (+ PilgrimShell wiring), shell.setup.* in ar/en/ur, CSS in account.css
- PushOptIn and the Pwa install banner step aside on phones (the gate replaces them); desktop unchanged.
- src/components/DeviceMarks.tsx on admin booking page and /admin/boarding.
- tests/device.test.ts (timing, cancelled/visa-only, status, hourly throttle).
- Tech debt: three copies of the push subscribe helper (PushOptIn, NotifySettings, SetupGate).
