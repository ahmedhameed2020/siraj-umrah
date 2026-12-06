# Reusable parts (for a later multi-office version)

Nothing here is multi-tenant yet. These pieces are written so they could serve another office without rewriting.

| Piece | File | Depends on the campaign? |
|---|---|---|
| Visa permissions over roles | `src/lib/permissions.ts` | No |
| Visa application state machine (claims, versions, unclear results, attempts) | `src/lib/visaApps.ts` | No; `portal` is a free identifier |
| Visa centre sorting (from the pipeline, by bus) | `src/lib/visaCentre.ts` | No |
| Connector tokens and payload | `src/lib/connector.ts`, `src/lib/connectorHttp.ts` | No; allowed extension origins come from the `connector_origins` setting |
| Passport reading (Tesseract + MRZ, images and PDF) | `src/lib/passportOcr.ts`, `src/lib/mrz.ts` | No |
| Batch review (duplicates by passport + nationality, validity, unsure fields) | `src/lib/passportBatch.ts` | No |
| Pilot measures (counts and durations only) | `src/lib/pilot.ts` | No |
| Campaign identity on papers | `src/lib/brand.ts` (`brand_name_ar`, `brand_name_en` settings) | Defaults to this campaign |
| Office signature and stamp | `src/lib/seal.ts` | No |

## Settings introduced

- `brand_name_ar`, `brand_name_en`: the name on receipts, papers and the verify page.
- `connector_enabled` = `1`: shows «قدّم بالموصّل» in the visa centre.
- `connector_origins`: allowed extension origins, comma separated.
- `CONNECTOR_SECRET` (environment, optional): the connector's signing key.

## Still hard-coded

The campaign name appears in about 25 older screens (site pages, metadata, messages). They move to `brand()` when multi-office work starts.

## Portal adapters

Each portal will be one adapter in the extension: its URL patterns, a field map from the payload keys
(`name_en`, `passport_no`, `passport_expiry`, `birth_date`, `gender`, `nationality_iso3`), how to read the
reference on its result page, and its verification read-back. The platform only knows the adapter by its
`portal` identifier.
