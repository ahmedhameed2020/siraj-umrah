# CTO — strategy and stack

- [DISCOVERED] Product: Umrah booking and operations platform for «حملة سراج الحرمين للعمرة» (Qatar), sirajumrah.com. One campaign only; no B2B, multi-tenancy or subscriptions (owner's standing decision).
- [DISCOVERED] Stack: Next.js 16 + React 19 on Cloudflare Workers via @opennextjs/cloudflare; D1 database `siraj`; R2 bucket `siraj-files`. TypeScript, Vitest.
- [DISCOVERED] Build-vs-buy so far: payment is manual (Fawran / bank transfer / cash, staff verify); visa applications are filed by staff on ksavisa.sa with a Chrome extension that fills forms but never submits or pays; web push via @block65/webcrypto-web-push; OCR in the browser (tesseract.js, pdfjs).
- [DISCOVERED] The external connector stays off in production.

Features: pilgrim-site, admin-ops, visa-centre, push-reminders
