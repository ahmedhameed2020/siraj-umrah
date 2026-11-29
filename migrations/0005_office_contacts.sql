-- Office address and extra contacts, from the agency's flyer sent by the owner on 29 Nov 2026.
UPDATE settings SET value = 'أبو هامور، بجوار مركز مسيمير الصحي' WHERE key = 'office_address';
INSERT INTO settings (key, value) VALUES
  ('phone_2', '+974 3029 8715'),
  ('phone_3', '+974 3010 2828'),
  ('email', 'alsrajalmnyr610@gmail.com');
