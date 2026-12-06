import os, pty, subprocess, sys, json, hashlib, glob, shutil, sqlite3
ROOT='/home/claude/siraj-umrah'; PASS='synthetic-test-passphrase-only'
def run_tty(cmd, env=None):
    pid, fd = pty.fork()
    if pid == 0:
        os.chdir(ROOT); os.execvpe(cmd[0], cmd, {**os.environ, **(env or {})})
    out=b''
    while True:
        try: data=os.read(fd, 1024)
        except OSError: break
        if not data: break
        out+=data
        if b'passphrase' in data.lower() or b'confirm' in data.lower(): os.write(fd, (PASS+'\n').encode())
    _, st = os.waitpid(pid, 0); return os.waitstatus_to_exitcode(st), out.decode(errors='replace')
res=[]
def ok(n,c,d=''): res.append((n,bool(c),str(d)[-300:]))
shutil.rmtree('/tmp/offsrc',ignore_errors=True); shutil.rmtree('/tmp/offout',ignore_errors=True); shutil.rmtree('/tmp/offrestore',ignore_errors=True)
os.makedirs('/tmp/offsrc'); os.makedirs('/tmp/offout')
open('/tmp/offsrc/database.sql','w').write(open('/tmp/bk/schema.sql').read()+'\n'+open('/tmp/bk/data.sql').read())
shutil.copytree('/tmp/bk/files','/tmp/offsrc/files')
code,out=run_tty(['bash','scripts/backup-offsite.sh','/tmp/offout'],{'TARGET':'staging','FROM_DIR':'/tmp/offsrc'})
arch=glob.glob('/tmp/offout/*.age')
ok('archive made, dated, one file', code==0 and len(arch)==1 and 'siraj-staging-' in arch[0], out)
raw=open(arch[0],'rb').read()
ok('archive is encrypted (no readable SQL or JPEG inside)', raw.startswith(b'age-encryption.org') and b'INSERT INTO' not in raw and b'\xff\xd8\xff' not in raw)
# wrong passphrase must fail
pid_ok=None
code2,out2=run_tty(['bash','-c',f'age --decrypt {arch[0]} > /dev/null'])
ok('decryption with the passphrase works', code2==0, out2)
PASS_SAVED=PASS; PASS='wrong-passphrase'
code3,out3=run_tty(['bash','-c',f'age --decrypt {arch[0]} > /dev/null'])
ok('wrong passphrase refused', code3!=0, out3); PASS=PASS_SAVED
code4,out4=run_tty(['bash','scripts/restore-offsite.sh',arch[0],'/tmp/offrestore'])
ok('restore: archive checksum, decryption and every file checksum pass', code4==0 and 'OK:' in out4, out4)
# load into a fresh local database and compare every row with the source copy
d=glob.glob('/tmp/offrestore/siraj-*')[0]
shutil.rmtree('/tmp/e2e-offsite',ignore_errors=True)
data=open(d+'/database.sql').read()
open('/tmp/off-load.sql','w').write('PRAGMA defer_foreign_keys = on;\n'+data)
r=subprocess.run(['npx','wrangler','d1','execute','siraj','--local','--persist-to','/tmp/e2e-offsite','--file','/tmp/off-load.sql','--yes'],cwd=ROOT,capture_output=True,text=True)
ok('restored database loads into an empty database', r.returncode==0, r.stderr[-200:])
def fp(path):
    f=[x for x in glob.glob(path+'/v3/d1/**/*.sqlite',recursive=True) if 'metadata' not in x][0]
    c=sqlite3.connect(f); out={}
    for (t,) in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name"):
        rows=sorted(json.dumps(r,ensure_ascii=False,default=str) for r in c.execute(f'SELECT * FROM "{t}"'))
        out[t]=(len(rows),hashlib.sha256('\n'.join(rows).encode()).hexdigest())
    return out
a,b=fp('/tmp/e2e'),fp('/tmp/e2e-offsite')
diff=[t for t in a if a[t]!=b.get(t)]
ok('every row of every table identical to the source', not diff, diff or f'{len(a)} tables, {sum(v[0] for v in a.values())} rows')
money=lambda p: sqlite3.connect([x for x in glob.glob(p+'/v3/d1/**/*.sqlite',recursive=True) if 'metadata' not in x][0]).execute("SELECT (SELECT SUM(amount) FROM payments WHERE status='confirmed'),(SELECT SUM(amount) FROM refunds),(SELECT SUM(amount) FROM booking_adjustments)").fetchone()
ok('money totals identical (paid, refunded, adjustments)', money('/tmp/e2e')==money('/tmp/e2e-offsite'), money('/tmp/e2e-offsite'))
src={os.path.relpath(p,'/tmp/offsrc/files'):hashlib.sha256(open(p,'rb').read()).hexdigest() for p in glob.glob('/tmp/offsrc/files/**/*',recursive=True) if os.path.isfile(p)}
dst={os.path.relpath(p,d+'/files'):hashlib.sha256(open(p,'rb').read()).hexdigest() for p in glob.glob(d+'/files/**/*',recursive=True) if os.path.isfile(p)}
ok('every file identical to the source, including the visa image, stamp and signature', src==dst and any('visa-' in k for k in dst) and any('stamp-' in k for k in dst) and any('signature-' in k for k in dst), f'{len(dst)} files')
leftover=[p for p in glob.glob('/tmp/tmp*/siraj-*')]
ok('no unencrypted copy left behind by the backup', not leftover, leftover)
for n,p,dd in res: print(('PASS ' if p else 'FAIL ')+n+(' — '+dd if not p or dd else ''))
print('PASSED',sum(p for _,p,_ in res),'of',len(res))
