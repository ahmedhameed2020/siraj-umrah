-- The campaign's fourth number, printed on the new receipt and payment vouchers (Dec 2026).
-- Added only if the owner has not set it already from the settings page.
INSERT OR IGNORE INTO settings (key, value) VALUES ('phone_4', '+974 7797 7624');

-- The campaign's email as printed on the new vouchers, chosen by the owner on 11 Dec 2026.
UPDATE settings SET value = 'sirajalharamayn@gmail.com' WHERE key = 'email';
