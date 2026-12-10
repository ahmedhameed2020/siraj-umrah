-- Phase 2 languages (ADR-011): each booking remembers its pilgrim's language (Arabic, English or Urdu), which picks
-- push texts and WhatsApp wording; the campaign may keep its own wording of a message per language.
ALTER TABLE bookings ADD COLUMN lang TEXT NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar', 'en', 'ur'));

-- message_templates: the key alone was the primary key; now (key, lang). Nothing references this table, so it is
-- rebuilt in place. Every wording saved so far was Arabic.
CREATE TABLE message_templates_new (
  key TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar', 'en', 'ur')),
  body TEXT NOT NULL,
  updated_by TEXT REFERENCES staff(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (key, lang)
);
INSERT INTO message_templates_new (key, lang, body, updated_by, updated_at)
  SELECT key, 'ar', body, updated_by, updated_at FROM message_templates;
DROP TABLE message_templates;
ALTER TABLE message_templates_new RENAME TO message_templates;
