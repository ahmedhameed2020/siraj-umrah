# Connector API (portal-independent)

The browser connector never signs in and never stores pilgrim data. It works one application at a time.

## Start (in the visa centre, same origin)

`POST /admin/visa/connector` with `{ "appId": "…" }`, staff cookie, same-site `Origin`.
Requires `visa.submit`. Claims the application for 10 minutes and returns:

```json
{ "ok": true, "fill": "<token>", "result": "<token>", "expiresAt": "ISO time, 5 minutes" }
```

The page posts `{ type: "siraj-connector:start", appId, fill, result, expiresAt }` with
`window.postMessage(…, location.origin)`. The extension's content script on the admin page listens for it.

## Fill: `POST /api/connector/payload`

`Authorization: Bearer <fill token>`. One use. Returns only:

```json
{ "ok": true,
  "application": { "id", "idempotency_key", "portal", "reference" },
  "person": { "name_en", "passport_no", "passport_expiry", "birth_date", "gender", "nationality", "nationality_iso3" } }
```

No phone, no Qatari ID, no documents.

## Result: `POST /api/connector/result`

`Authorization: Bearer <result token>`. One use. Body:

```json
{ "outcome": "submitted" | "failed" | "uncertain", "reference": "optional", "category": "data|document|portal|otp|payment|duplicate|other", "note": "optional, no passport numbers" }
```

`issued` is not accepted here. A visa is recorded as issued only in the visa centre, with its number.

## Rules enforced on every call

- Tokens are signed with `CONNECTOR_SECRET` (or a generated `connector_key`), never the session key.
- One application, one operation, 5 minutes, single use (`connector_tokens.used_at`, atomic).
- The staff member must still be active, still hold `visa.submit`, and still hold the claim.
- Signing out, deactivation, a role or rights change revokes unused tokens.
- Cross-origin calls are accepted only from origins listed in the `connector_origins` setting
  (`chrome-extension://<32 letters a–p>`; Edge uses the same form).
- Responses are `no-store`. Nothing in these routes logs request or response bodies.
- An application whose claim runs out while submitting becomes «غير مؤكد» and is never re-sent automatically.

## Errors

`401 invalid|expired|revoked`, `403 forbidden|origin`, `409 used|state|locked|uncertain`, `404 not_found`.

## Still to be decided with the real portal

Portal adapters (field selectors), the verification read-back, how the result page exposes a reference,
OTP and identity steps (always done by the staff member), and whether a Saudi phone number may be reused.
