"""
Connector permissions with the connector SWITCHED ON, on an isolated local copy with synthetic data only.
  python3 -I scripts/connector-check.py <source-persist-dir>
Production keeps connector_enabled = 0. This copy turns it on to prove 401/403 behave when it is live.
"""
import json, shutil, subprocess, sys, time
from playwright.sync_api import sync_playwright
ROOT = '/home/claude/siraj-umrah'; SRC = sys.argv[1]; CP = '/tmp/e2e-connector'
B = 'http://localhost:8805'; EXT = 'chrome-extension://' + 'abcdefghijklmnopabcdefghijklmnop'
res = []
def ok(name, cond, detail=''): res.append({'check': name, 'pass': bool(cond), 'detail': str(detail)[:200]})
def sql(q):
    out = subprocess.run(['npx', 'wrangler', 'd1', 'execute', 'siraj', '--local', '--persist-to', CP, '--json', '--command', q], cwd=ROOT, capture_output=True, text=True)
    return json.loads(out.stdout)[0]['results']

shutil.rmtree(CP, ignore_errors=True); shutil.copytree(SRC, CP)
sql(f"INSERT OR REPLACE INTO settings (key, value) VALUES ('visa_centre_enabled','1'), ('connector_enabled','1'), ('connector_origins','{EXT}')")
# two queued applications to work with
for p in sql("SELECT p.id FROM pilgrims p LEFT JOIN visa_applications a ON a.pilgrim_id=p.id WHERE a.id IS NULL AND p.name_ar LIKE 'مستورد%' LIMIT 2"):
    sql(f"INSERT INTO visa_applications (id, pilgrim_id, booking_id, trip_id, status, idempotency_key, portal) SELECT lower(hex(randomblob(16))), '{p['id']}', b.id, b.trip_id, 'queued', lower(hex(randomblob(16))), 'manual' FROM pilgrims x JOIN bookings b ON b.id=x.booking_id WHERE x.id='{p['id']}'")
apps = [a['id'] for a in sql("SELECT id FROM visa_applications WHERE status='queued' LIMIT 3")]
dev = subprocess.Popen(['npx', 'wrangler', 'dev', '--port', '8805', '--persist-to', CP], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(20)
try:
    with sync_playwright() as pw:
        def session(email, password):
            rq = pw.request.new_context(base_url=B, extra_http_headers={'Origin': B})
            rq.post('/admin/do/login', form={'email': email, 'password': password}, max_redirects=0)
            return rq
        owner = session('owner@example.com', 'workflow-owner-pass-1')
        clerk = session('clerk@example.com', 'clerk-own-pass-456')
        anon = pw.request.new_context(base_url=B)
        start = lambda rq, app, origin=B: rq.post('/admin/visa/connector', data=json.dumps({'appId': app}), headers={'Origin': origin, 'Content-Type': 'application/json'})
        call = lambda path, token, origin=EXT, body=None: anon.post(path, data=json.dumps(body or {}), headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json', **({'Origin': origin} if origin else {})})

        ok('signed out cannot start → 403', start(anon, apps[0]).status == 403)
        ok('booking clerk without the submit right cannot start → 403', start(clerk, apps[0]).status == 403)
        ok('start from another site → 403', start(owner, apps[0], 'https://evil.example').status == 403)
        s = start(owner, apps[0]); t = s.json() if s.status == 200 else {}
        ok('owner with the submit right starts → 200 and two tokens', s.status == 200 and t.get('fill') and t.get('result'), (s.status, s.text()[:120]))
        if not t: raise SystemExit(json.dumps(res, ensure_ascii=False))

        ok('no token → 401', call('/api/connector/payload', '').status == 401)
        ok('forged token → 401', call('/api/connector/payload', 'forged.token').status == 401)
        bad = t['fill'][:-3] + ('AAA' if not t['fill'].endswith('AAA') else 'BBB')
        ok('tampered signature → 401', call('/api/connector/payload', bad).status == 401)
        ok('result token used to read the person → 401', call('/api/connector/payload', t['result']).status == 401)
        ok('another extension → 403', call('/api/connector/payload', t['fill'], 'chrome-extension://' + 'p' * 32).status == 403)
        r = call('/api/connector/payload', t['fill'])
        body = r.json() if r.status == 200 else {}
        ok('allowed extension with the fill token → 200, CORS for that extension only', r.status == 200 and r.headers.get('access-control-allow-origin') == EXT, r.status)
        ok('payload holds the seven passport fields and nothing else about the person', sorted(body.get('person', {})) == ['birth_date', 'gender', 'name_en', 'nationality', 'nationality_iso3', 'passport_expiry', 'passport_no'], sorted(body.get('person', {})))
        ok('fill token works once → second use 409', call('/api/connector/payload', t['fill']).status == 409)
        ok('fill token cannot report a result → 401', call('/api/connector/result', t['fill'], body={'outcome': 'submitted'}).status == 401)
        ok('«issued» is never accepted from the connector → 400', call('/api/connector/result', t['result'], body={'outcome': 'issued'}).status == 400)
        rr = call('/api/connector/result', t['result'], body={'outcome': 'submitted', 'reference': 'CONN-1'})
        ok('result token reports «submitted» → 200, recorded as connector', rr.status == 200 and sql(f"SELECT status FROM visa_applications WHERE id='{apps[0]}'")[0]['status'] == 'submitted', rr.status)
        ok('result token works once → 409', call('/api/connector/result', t['result'], body={'outcome': 'submitted'}).status == 409)

        s2 = start(owner, apps[1]).json()
        lo = owner.post('/admin/do/logout', data='', headers={'Content-Type': 'application/x-www-form-urlencoded'}, max_redirects=0)  # as the sign-out form sends it
        rv = call('/api/connector/payload', s2['fill'])
        ok('signing out revokes open tokens → 401', rv.status == 401, (lo.status, lo.headers.get('location'), rv.status, rv.text()[:80], sql("SELECT COUNT(*) n FROM connector_tokens WHERE revoked_at IS NOT NULL")))

        owner2 = session('owner@example.com', 'workflow-owner-pass-1')
        s3 = start(owner2, apps[2]).json() if len(apps) > 2 else start(owner2, apps[1]).json()
        sql("UPDATE settings SET value='0' WHERE key='connector_enabled'")
        ok('switching the connector off stops a live token → 503', call('/api/connector/payload', s3['fill']).status == 503)
finally:
    dev.terminate(); dev.wait()
print(json.dumps(res, ensure_ascii=False, indent=0))
print('PASSED', sum(r['pass'] for r in res), 'of', len(res))
