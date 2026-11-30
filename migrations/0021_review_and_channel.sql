-- From the owner, 30 Nov 2026: the campaign's Google Maps review page and its WhatsApp channel.
INSERT INTO settings (key, value) VALUES
  ('review_url', 'https://maps.app.goo.gl/GvzyMy4LhEe6SJwK9'),
  ('whatsapp_channel', 'https://whatsapp.com/channel/0029Va9xfyzKwqSRFXRl4K41')
ON CONFLICT (key) DO UPDATE SET value = excluded.value;
