/**
 * Proves the deploy token can reach the staging Worker and nothing of Production, before anything is uploaded.
 * Reads only (GET): it never writes. Any answer but a clear refusal from a Production address stops the deploy.
 */
const api = process.env.CF_API_BASE ?? 'https://api.cloudflare.com/client/v4'
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = process.env
if (!token || !account) { console.error('No deploy token or account id.'); process.exit(1) }
const at = `/accounts/${account}`
const PROBES = [
  ['staging Worker', `${at}/workers/scripts/siraj-umrah-staging/settings`, true],
  ['Production Worker', `${at}/workers/scripts/siraj-umrah/settings`, false],
  ['Production database', `${at}/d1/database/f647e64b-c793-4f47-92ce-9930517d532b`, false],
  ['Production files', `${at}/r2/buckets/siraj-files`, false],
]
let bad = 0
for (const [name, path, allowed] of PROBES) {
  const status = await fetch(api + path, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) }).then((r) => r.status, () => 0)
  const good = allowed ? status === 200 : status === 403 || status === 401
  console.log(`${good ? 'ok  ' : 'STOP'} ${name}: ${allowed ? 'must open' : 'must be refused'}, answered ${status}`)
  if (!good) bad++
}
if (bad) { console.error('The token is not limited to staging (or could not be checked). Nothing was deployed.'); process.exit(1) }
