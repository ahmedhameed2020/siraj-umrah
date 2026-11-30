-- From the ministry licence the owner sent on 30 Nov 2026 and the ministry's list of approved Umrah offices (season 1448 AH).
-- The licence holder's ID number and personal mobile are on the licence too; they are not published.
INSERT INTO settings (key, value) VALUES
  ('license_no', '35'),
  ('license_until', '2029-11-15'),
  ('address_national', 'مبنى 128 · شارع 995 · منطقة 56'),
  ('map_url', 'https://maps.app.goo.gl/sBpqFXo1erRHUWHt7'),
  ('verify_url', 'https://www.hajj.gov.qa/HajRegistration/Arabic/AllowedUmraTrips.aspx'),
  -- Trips gather at the campaign's office (owner, 30 Nov 2026). This text goes into the WhatsApp messages as written.
  ('meeting_point', 'مقر الحملة في أبو هامور، بجوار مركز مسيمير الصحي (مبنى 128، شارع 995، منطقة 56). الموقع: https://maps.app.goo.gl/sBpqFXo1erRHUWHt7')
ON CONFLICT (key) DO UPDATE SET value = excluded.value;
