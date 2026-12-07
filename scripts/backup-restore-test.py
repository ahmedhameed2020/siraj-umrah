"""
Backup and restore check for the database and the stored files, on local copies only.
  python3 -I scripts/backup-restore-test.py <source-persist-dir>
Takes the source (after scripts/workflow-test.py), backs it up, restores into a new copy, and compares
content, links, money and every stored file byte for byte. Then it checks the point-in-time case:
files changed after the backup must still be there when the database goes back.
"""
import hashlib, json, os, shutil, subprocess, sys, time
ROOT = '/home/claude/siraj-umrah'
SRC = sys.argv[1]
BK = '/tmp/bk'; DST = '/tmp/e2e-restored'; PIT = '/tmp/e2e-pit'
res = []
def ok(name, cond, detail=''):
    res.append({'check': name, 'pass': bool(cond), 'detail': str(detail)[:300]})

def run(*args):
    return subprocess.run(['npx', 'wrangler', *args], cwd=ROOT, capture_output=True, text=True)

def sql(persist, q):
    out = run('d1', 'execute', 'siraj', '--local', '--persist-to', persist, '--json', '--command', q)
    return json.loads(out.stdout)[0]['results']

def r2_get(persist, key, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    return run('r2', 'object', 'get', f'siraj-files/{key}', '--local', '--persist-to', persist, '--file', path).returncode == 0 and os.path.exists(path)

def r2_put(persist, key, path):
    return run('r2', 'object', 'put', f'siraj-files/{key}', '--local', '--persist-to', persist, '--file', path).returncode == 0

def sha(path): return hashlib.sha256(open(path, 'rb').read()).hexdigest()

TABLES = [r['name'] for r in sql(SRC, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name")]

def fingerprint(persist):
    """Every row of every table, hashed per table, so any changed value shows."""
    out = {}
    for t in TABLES:
        cols = [c['name'] for c in sql(persist, f'PRAGMA table_info("{t}")')]
        rows = sql(persist, f'SELECT * FROM "{t}" ORDER BY {", ".join(chr(34) + c + chr(34) for c in cols)}')
        out[t] = (len(rows), hashlib.sha256(json.dumps(rows, ensure_ascii=False, sort_keys=True).encode()).hexdigest())
    return out

def money(persist):
    return sql(persist, """SELECT b.number, b.amount,
      (SELECT COALESCE(SUM(amount),0) FROM payments WHERE booking_id=b.id AND status='confirmed') AS paid,
      (SELECT COALESCE(SUM(amount),0) FROM refunds WHERE booking_id=b.id) AS refunded,
      (SELECT COUNT(*) FROM pilgrims WHERE booking_id=b.id) AS people
      FROM bookings b ORDER BY b.number""")

def links(persist):
    return {
        'fk': sql(persist, 'PRAGMA foreign_key_check'),
        'docs_without_pilgrim': sql(persist, 'SELECT d.id FROM documents d LEFT JOIN pilgrims p ON p.id=d.pilgrim_id WHERE p.id IS NULL'),
        'pilgrims_without_booking': sql(persist, 'SELECT p.id FROM pilgrims p LEFT JOIN bookings b ON b.id=p.booking_id WHERE b.id IS NULL'),
        'apps_without_pilgrim': sql(persist, 'SELECT a.id FROM visa_applications a LEFT JOIN pilgrims p ON p.id=a.pilgrim_id WHERE p.id IS NULL'),
    }

def file_keys(persist):
    keys = {r['r2_key']: 'document:' + r['kind'] for r in sql(persist, 'SELECT r2_key, kind FROM documents')}
    for r in sql(persist, "SELECT key, value FROM settings WHERE key IN ('seal_signature','seal_stamp')"): keys[r['value']] = r['key']
    for r in sql(persist, "SELECT detail FROM audit_log WHERE action='file.retired'"): keys.setdefault(json.loads(r['detail'])['key'], 'retired')
    return keys

# 1. Back up: schema and data apart, then every stored file with its checksum
shutil.rmtree(BK, ignore_errors=True); os.makedirs(BK + '/files')
# Production uses `wrangler d1 export siraj --remote` (see docs/visa-centre/backup.md). Locally that command
# cannot read another copy, so the same SQL dump is taken straight from the copy's database file.
import glob, sqlite3
dbfile = [f for f in glob.glob(SRC + '/v3/d1/**/*.sqlite', recursive=True) if 'metadata' not in f][0]
con = sqlite3.connect(dbfile); schema, rows = [], []
for line in con.iterdump():
    if line.startswith(('BEGIN', 'COMMIT')) or '_cf_' in line or 'sqlite_sequence' in line: continue
    (rows if line.startswith('INSERT') else schema).append(line)
con.close()
open(BK + '/schema.sql', 'w').write('\n'.join(schema)); open(BK + '/data.sql', 'w').write('\n'.join(rows))
keys = file_keys(SRC); manifest = {}
for k in keys:
    p = f'{BK}/files/{k}'
    if r2_get(SRC, k, p): manifest[k] = sha(p)
json.dump(manifest, open(BK + '/files.json', 'w'), indent=1)
kinds = {}
for k, kind in keys.items(): kinds[kind] = kinds.get(kind, 0) + 1
ok('backup: every referenced file copied', len(manifest) == len(keys), f'{len(manifest)} of {len(keys)} · {kinds}')
before = {'tables': fingerprint(SRC), 'money': money(SRC)}

# 2. Restore into an empty copy
shutil.rmtree(DST, ignore_errors=True)
data = open(BK + '/data.sql').read()
open(BK + '/data-deferred.sql', 'w').write('PRAGMA defer_foreign_keys = on;\n' + data)
r1 = run('d1', 'execute', 'siraj', '--local', '--persist-to', DST, '--file', BK + '/schema.sql', '--yes')
r2 = run('d1', 'execute', 'siraj', '--local', '--persist-to', DST, '--file', BK + '/data-deferred.sql', '--yes')
ok('restore: schema and data applied', r1.returncode == 0 and r2.returncode == 0, (r1.stderr + r2.stderr)[-300:])
put = sum(r2_put(DST, k, f'{BK}/files/{k}') for k in manifest)
ok('restore: files put back', put == len(manifest), put)

# 3. Compare: content, links, money, files
after = {'tables': fingerprint(DST), 'money': money(DST)}
diff = [t for t in TABLES if before['tables'][t] != after['tables'].get(t)]
ok('content: every row of every table identical', not diff, diff or f'{len(TABLES)} tables, {sum(v[0] for v in before["tables"].values())} rows')
ok('money: per-booking amount, paid, refunded, people identical', before['money'] == after['money'], f"{len(after['money'])} bookings, paid {sum(m['paid'] for m in after['money'])}, refunded {sum(m['refunded'] for m in after['money'])}")
lk = links(DST)
ok('links: no broken references after restore', not any(lk.values()), {k: len(v) for k, v in lk.items()})
bad = []
for k, h in manifest.items():
    p = f'{BK}/check/{k}'
    if not r2_get(DST, k, p) or sha(p) != h: bad.append(k)
ok('files: every restored file byte-identical (sha256)', not bad, bad[:3] or f'{len(manifest)} files')
for kind in ('document:passport', 'document:residence', 'document:photo', 'document:visa', 'seal_signature', 'seal_stamp'):
    ok(f'files: {kind} present and identical', any(v == kind for v in keys.values()) and not [k for k in bad if keys[k] == kind])

# 4. Point in time: after the backup, staff replace a passport and the stamp through the app;
#    then only the database goes back (as D1 Time Travel would). Every file it names must still be there.
shutil.rmtree(PIT, ignore_errors=True); shutil.copytree(SRC, PIT)
dev = subprocess.Popen(['npx', 'wrangler', 'dev', '--port', '8802', '--persist-to', PIT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(14)
from playwright.sync_api import sync_playwright
doc = sql(PIT, "SELECT pilgrim_id, r2_key FROM documents WHERE kind='passport' LIMIT 1")[0]
with sync_playwright() as pw:
    rq = pw.request.new_context(base_url='http://localhost:8802', extra_http_headers={'Origin': 'http://localhost:8802'})
    rq.post('/admin/do/login', form={'email': 'owner@example.com', 'password': 'workflow-owner-pass-1'}, max_redirects=0)
    jpg = open(BK + '/files/' + doc['r2_key'], 'rb').read()
    a = rq.post('/admin/documents/upload', multipart={'pilgrimId': doc['pilgrim_id'], 'kind': 'passport', 'file': {'name': 'p.jpg', 'mimeType': 'image/jpeg', 'buffer': jpg}})
    stamp = [k for k, v in keys.items() if v == 'seal_stamp'][0]
    b = rq.post('/admin/seal', multipart={'kind': 'stamp', 'file': {'name': 's.png', 'mimeType': 'image/png', 'buffer': open(BK + '/files/' + stamp, 'rb').read()}})
dev.terminate(); dev.wait(); time.sleep(2)
changed = sql(PIT, f"SELECT r2_key FROM documents WHERE pilgrim_id='{doc['pilgrim_id']}' AND kind='passport'")[0]['r2_key'] != doc['r2_key']
ok('point in time: passport and stamp replaced after the backup', a.ok and b.ok and changed, (a.status, b.status))
wipe = 'PRAGMA defer_foreign_keys = on;\n' + ''.join(f'DELETE FROM "{t}";\n' for t in TABLES) + data
open(BK + '/rollback.sql', 'w').write(wipe)
r3 = run('d1', 'execute', 'siraj', '--local', '--persist-to', PIT, '--file', BK + '/rollback.sql', '--yes')
missing = [k for k in file_keys(PIT) if not r2_get(PIT, k, f'{BK}/pit/{k}')]
ok('point in time: database rolled back to the backup', r3.returncode == 0 and fingerprint(PIT) == before['tables'], r3.stderr[-200:])
ok('point in time: every file the rolled-back database names is still in storage', not missing, missing[:3])

print(json.dumps(res, ensure_ascii=False, indent=0))
print('PASSED', sum(r['pass'] for r in res), 'of', len(res))
