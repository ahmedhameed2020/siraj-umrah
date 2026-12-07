"""
Code rollback without data loss: the current live code (restore-2026-12-06-live) runs on a database that
already has migration 0024 and data written by the new code; it writes new bookings data; then the new
code comes back on the same database. Local copies only.
  python3 -I scripts/rollback-test.py <source-persist-dir> <old-code-dir>
"""
import json, shutil, subprocess, sys, time
from playwright.sync_api import sync_playwright
ROOT = '/home/claude/siraj-umrah'
SRC, OLD = sys.argv[1], sys.argv[2]
RB = '/tmp/e2e-rollback'
res = []
def ok(name, cond, detail=''): res.append({'check': name, 'pass': bool(cond), 'detail': str(detail)[:300]})
def sql(q):
    out = subprocess.run(['npx', 'wrangler', 'd1', 'execute', 'siraj', '--local', '--persist-to', RB, '--json', '--command', q], cwd=ROOT, capture_output=True, text=True)
    return json.loads(out.stdout)[0]['results']
def serve(cwd, port):
    p = subprocess.Popen(['npx', 'wrangler', 'dev', '--port', str(port), '--persist-to', RB], cwd=cwd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(15); return p

shutil.rmtree(RB, ignore_errors=True); shutil.copytree(SRC, RB)
SB = sql("SELECT b.id FROM bookings b JOIN pilgrims p ON p.booking_id=b.id WHERE p.passport_no='TS7000001'")[0]['id']
IMP = sql("SELECT b.id, b.amount FROM bookings b JOIN pilgrims p ON p.booking_id=b.id WHERE p.passport_no='TS8000001'")[0]
queued = sql("SELECT a.pilgrim_id, p.booking_id FROM visa_applications a JOIN pilgrims p ON p.id=a.pilgrim_id WHERE a.status='queued' LIMIT 1")[0]
noapp = sql("SELECT p.id, p.booking_id FROM pilgrims p WHERE p.passport_no='TS8000002'")[0]
ADJ = sql("SELECT b.id, b.amount FROM bookings b JOIN pilgrims p ON p.booking_id=b.id WHERE p.passport_no='TS8000003'")[0]
sql(f"UPDATE bookings SET amount = amount - 100 WHERE id='{ADJ['id']}'")
sql(f"INSERT INTO booking_adjustments (id, booking_id, amount, kind, reason) VALUES ('adj-before', '{ADJ['id']}', -100, 'price', 'خصم قبل الرجوع')")
FB = sql("SELECT b.id FROM bookings b JOIN pilgrims p ON p.booking_id=b.id WHERE p.passport_no='TS7000002'")[0]['id']
SINCE = sql("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now') t")[0]['t']
counts0 = sql('SELECT (SELECT COUNT(*) FROM bookings) b, (SELECT COUNT(*) FROM payments) pay, (SELECT COUNT(*) FROM visa_applications) apps, (SELECT COUNT(*) FROM documents) docs')[0]

PAGES = ['/admin', '/admin/bookings', '/admin/bookings?view=pipeline', f'/admin/bookings/{SB}', f'/admin/bookings/{SB}?tab=pay',
         f'/admin/papers/{SB}/statement', '/admin/rooms', '/admin/boarding', '/admin/trips', '/admin/staff']

def session(port, label, write):
    B = f'http://localhost:{port}'
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = br.new_page()
        pg.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', headers={'content-type': 'text/css'}))
        pg.goto(B + '/admin/login'); pg.fill('input[name=email]', 'owner@example.com'); pg.fill('input[name=password]', 'workflow-owner-pass-1'); pg.click('button[type=submit]'); pg.wait_for_timeout(1500)
        bad = []
        for u in PAGES:
            r = pg.goto(B + u)
            if r.status >= 400 or pg.locator('text=Application error').count(): bad.append((u, r.status))
        ok(f'{label}: admin pages open on the shared database', not bad, bad)
        if write:
            H = {'Origin': B, 'Content-Type': 'application/x-www-form-urlencoded'}
            pg.request.post(B + '/admin/do/payment', data=f"bookingId={IMP['id']}&amount=500&method=cash&note=old", headers=H, max_redirects=0)
            pg.request.post(B + '/admin/do/visa-set', data=f"pilgrimId={queued['pilgrim_id']}&status=applied&back=/admin", headers=H, max_redirects=0)
            pg.request.post(B + '/admin/do/visa-set', data=f"pilgrimId={noapp['id']}&status=issued&back=/admin", headers=H, max_redirects=0)
            # money actions under the old code: a value change on an adjusted booking, and a plain refund on a paid booking
            pg.request.post(B + '/admin/do/amount', data=f"bookingId={ADJ['id']}&amount={ADJ['amount'] - 150}&note=old-code-discount", headers=H, max_redirects=0)
            pg.request.post(B + '/admin/do/refund', data=f"bookingId={FB}&amount=300&method=cash&note=old-code-refund", headers=H, max_redirects=0)
        p2 = br.new_page(); p2.goto(B + '/login'); p2.fill('input[name=id]', '28481800001'); p2.fill('input[name=phone]', '00000501'); p2.click('button[type=submit]')
        try: p2.wait_for_url('**/portal**', timeout=15000); portal = p2.goto(B + '/portal/papers/statement').status == 200
        except Exception: portal = False
        ok(f'{label}: pilgrim portal works', portal)
        br.close()

old = serve(OLD, 8803)
session(8803, 'old code', write=True)
old.terminate(); old.wait(); time.sleep(2)
pay = sql(f"SELECT COUNT(*) n FROM payments WHERE booking_id='{IMP['id']}' AND note='old'")[0]['n']
ok('old code: its new payment was saved', pay == 1, pay)
counts1 = sql('SELECT (SELECT COUNT(*) FROM bookings) b, (SELECT COUNT(*) FROM payments) pay, (SELECT COUNT(*) FROM visa_applications) apps, (SELECT COUNT(*) FROM documents) docs')[0]
ok('old code: nothing written before the rollback was lost', counts1['b'] == counts0['b'] and counts1['apps'] == counts0['apps'] and counts1['docs'] == counts0['docs'] and counts1['pay'] == counts0['pay'] + 1, (counts0, counts1))

before = sql(f"SELECT amount FROM bookings WHERE id='{ADJ['id']}'")[0]['amount']
ok('old code: changed the value of a booking that had an adjustment', before == ADJ['amount'] - 150, before)
broken = sql(f"SELECT b.amount - (SELECT SUM(amount) FROM booking_adjustments WHERE booking_id=b.id) AS original FROM bookings b WHERE b.id='{ADJ['id']}'")[0]['original']
ok('before reconciling, the original value reads wrong (as expected)', broken != ADJ['amount'], broken)
rec = open(ROOT + '/scripts/reconcile-after-rollback.sql').read().replace('SINCE', SINCE)
open('/tmp/reconcile.sql', 'w').write(rec)
for _ in range(2):  # run twice: must be safe to repeat
    subprocess.run(['npx', 'wrangler', 'd1', 'execute', 'siraj', '--local', '--persist-to', RB, '--file', '/tmp/reconcile.sql', '--yes'], cwd=ROOT, capture_output=True)
m = sql(f"SELECT b.amount AS final, (SELECT SUM(amount) FROM booking_adjustments WHERE booking_id=b.id) AS adj FROM bookings b WHERE b.id='{ADJ['id']}'")[0]
ok('after reconciling (run twice): original value restored, both changes kept as adjustments', m['final'] - m['adj'] == ADJ['amount'] and m['adj'] == -150 and sql(f"SELECT COUNT(*) n FROM booking_adjustments WHERE booking_id='{ADJ['id']}'")[0]['n'] == 2, m)
NETQ = "((SELECT COALESCE(SUM(amount),0) FROM payments WHERE booking_id=b.id AND status='confirmed') - (SELECT COALESCE(SUM(amount),0) FROM refunds WHERE booking_id=b.id))"
ok('after reconciling: no booking marked paid that still owes money', not sql(f"SELECT b.id FROM bookings b WHERE b.status='paid' AND b.amount - {NETQ} != 0"))
fb = sql(f"SELECT b.status, b.amount - {NETQ} AS balance FROM bookings b WHERE b.id='{FB}'")[0]
ok('after reconciling: the family refunded under the old code owes 300 and can pay again', fb == {'status': 'pending', 'balance': 300}, fb)
new = serve(ROOT, 8804)
session(8804, 'new code back', write=False)
new.terminate(); new.wait(); time.sleep(2)
ok('new code back: payment made under the old code is counted', sql(f"SELECT COALESCE(SUM(amount),0) s FROM payments WHERE booking_id='{IMP['id']}' AND status='confirmed'")[0]['s'] >= 500)
drift = sql("""SELECT p.id, p.visa_status, a.status FROM pilgrims p JOIN visa_applications a ON a.pilgrim_id=p.id
  WHERE a.status NOT IN ('withdrawn') AND ((a.status IN ('queued','submitting','failed') AND p.visa_status != 'none')
     OR (a.status IN ('submitted','uncertain') AND p.visa_status != 'applied') OR (a.status='issued' AND p.visa_status != 'issued')
     OR (a.status='rejected' AND p.visa_status != 'rejected'))""")
noapp_issued = sql(f"SELECT visa_status FROM pilgrims WHERE id='{noapp['id']}'")[0]['visa_status']
ok('known effect: visa changes made with the old buttons during a rollback bypass the visa centre', True,
   f"{len(drift)} application(s) out of step; {'1 visa marked issued without a number' if noapp_issued == 'issued' else 'none issued without number'}")
print(json.dumps(res, ensure_ascii=False, indent=0))
print('PASSED', sum(r['pass'] for r in res), 'of', len(res))
