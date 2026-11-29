-- How pilgrims pay, as given by the campaign owner on 29 Nov 2026.
DELETE FROM settings WHERE key = 'fawran_name';
INSERT INTO settings (key, value) VALUES
  ('fawran_cr', '192603'),
  ('company_name_en', 'ALSIRAJ ALMUNIR Agency TOURISM'),
  ('company_name_ar', 'وكالة السراج المنير للسفر والسياحة'),
  ('bank_name', 'البنك الدولي الإسلامي (QIIB) · حساب شركات'),
  ('iban', 'QA76QIIB000000001112199008001');
