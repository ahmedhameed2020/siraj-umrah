# Security — settings-center
All writes admin-only; same-origin enforced by route. Values validated per kind (https-only URLs, so no javascript: links into WhatsApp texts/pages). IBAN not written to audit detail. Logo: PNG magic + IHDR size check, 2 MB cap, served from R2 with fixed content-type; route is public by design (it's the brand logo).
