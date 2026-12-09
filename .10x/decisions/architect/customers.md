# customers — architect
lib `src/lib/customers.ts` (import/merge, status, campaigns, cap); API `POST /admin/api/customers` (JSON chunks, same-origin, admin/booking); actions crm-update/add/campaign/send/cap; pages /admin/customers{,/[id],/new,/import,/campaigns,/send/new,/send/[id]}; client ImportContacts (read-excel-file/browser, CSV parser, header detection) and SendNext. ADR-003.
