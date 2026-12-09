# SDE — settings-center (2026-12-10)
Two sub-agents + lead integration (merge of main after #47; kept inbox badge + logo in layout and sidebar).
- A: src/lib/settingsAdmin.ts (registry, validation incl. IBAN mod-97, phone normalise, saveSection with audit of key names only, lastChange, licenseWarning, PNG logo square ≥512), /brand/logo public route (ETag, immutable with ?v), dynamic manifests with logo icons, tests (19).
- B: /admin/settings (6 sections, ?s=), components/settings/*, actions settings-save / logo-upload / logo-remove, password + feature-visa return to settings, /admin/office → redirect, seal route back to identity, sidebar footer one row (who → account, bell, gear, logout), logo in sidebar head and pilgrim cards, «الإعدادات» row in المزيد, license banner on /admin, shake fix (scrollbar-gutter stable ≥900px via :has, no :active transform).
Known: on a validation error the page shows the stored value, not the typed one (no-JS form).
