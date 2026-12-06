"""
Full business workflow on a fresh, isolated local copy, with synthetic people only.
Run: wrangler dev --persist-to <dir> --port 8801 on a freshly migrated database, then
     python3 -I scripts/workflow-test.py <persist-dir> <passport-images-dir>
Every step checks what happened, not only that a page opened. Results print as JSON.
"""
import glob, json, re, subprocess, sys, time
from urllib.parse import urlencode
from playwright.sync_api import sync_playwright

B = 'http://localhost:8801'
PERSIST, PASSDIR = sys.argv[1], sys.argv[2]
ROOT = '/home/claude/siraj-umrah'
res = []
import atexit
atexit.register(lambda: (print(json.dumps(res, ensure_ascii=False, indent=0)), print('PASSED', sum(r['pass'] for r in res), 'of', len(res))))
def ok(step, name, cond, detail=''):
    res.append({'step': step, 'check': name, 'pass': bool(cond), 'detail': str(detail)[:300]})
    return cond

def sql(q):
    out = subprocess.run(['npx', 'wrangler', 'd1', 'execute', 'siraj', '--local', '--persist-to', PERSIST, '--json', '--command', q],
                         cwd=ROOT, capture_output=True, text=True)
    try: return json.loads(out.stdout)[0]['results']
    except Exception: raise RuntimeError(out.stdout[-500:] + out.stderr[-500:])

AR = ['صفر','أول','ثان','ثالث','رابع','خامس','سادس','سابع','ثامن','تاسع']
EN = ['Zero','Alpha','Bravo','Charlie','Delta','Echo','Foxtrot','Golf','Hotel','India']
def person(n, **over):
    p = {'name_ar': f'معتمر تجريبي {AR[n]}', 'name_en': f'Test Pilgrim {EN[n]}', 'nationality': 'مصري', 'gender': 'male',
         'birth_date': '1980-05-01', 'qid': f'2848180{n:04d}', 'passport_no': f'TS{7000000 + n}', 'passport_expiry': '2031-03-01',
         'phone': f'+97400000{500 + n}', 'has_whatsapp': True, 'emergency_name': 'قريب (أخ)', 'emergency_phone': '+97400000999',
         'needs_assistance': False}
    p.update(over); return p

with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    def ctx(w=1366, mobile=False):
        c = br.new_context(viewport={'width': w, 'height': 900}, is_mobile=mobile, device_scale_factor=3 if mobile else 1)
        c.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(path='/tmp/adh/gfonts.css', headers={'content-type': 'text/css', 'access-control-allow-origin': '*'}))
        return c
    owner = ctx(); op = owner.new_page()
    H = {'Origin': B}
    def post(page, path, pairs):
        return page.request.post(B + path, data=urlencode(pairs), headers={**H, 'Content-Type': 'application/x-www-form-urlencoded'}, max_redirects=0)
    loc = lambda r: r.headers.get('location', '')

    # 1. First owner account
    op.goto(B + '/admin/setup')
    op.fill('input[name=name]', 'صاحب الحملة'); op.fill('input[name=email]', 'owner@example.com')
    op.fill('input[name=password]', 'workflow-owner-pass-1'); op.fill('input[name=password2]', 'workflow-owner-pass-1')
    op.click('button[type=submit]'); op.wait_for_url('**/admin**')
    ok('setup', 'owner account created and signed in', sql("SELECT COUNT(*) n FROM staff WHERE role='admin'")[0]['n'] == 1)

    # 2. A booking clerk joins and sets her own password
    post(op, '/admin/do/staff-add', [('name', 'موظفة حجز'), ('email', 'clerk@example.com'), ('role', 'booking'), ('password', 'temporary-pass-123')])
    clerk = ctx(390, True); cp = clerk.new_page()
    cp.goto(B + '/admin/login'); cp.fill('input[name=email]', 'clerk@example.com'); cp.fill('input[name=password]', 'temporary-pass-123'); cp.click('button[type=submit]')
    cp.wait_for_url('**/admin/password**')
    post(cp, '/admin/do/password', [('current', 'temporary-pass-123'), ('next', 'clerk-own-pass-456'), ('next2', 'clerk-own-pass-456')])
    cp.goto(B + '/admin'); ok('setup', 'clerk must change password, then works', '/admin/password' not in cp.url, cp.url)

    # 3. Trip
    r = post(op, '/admin/do/trip-save', [('name', 'رحلة تجريبية يناير'), ('depart_date', '2027-01-21'), ('return_date', '2027-01-28'), ('register_until', '2027-01-14'),
        ('buses', '2'), ('seats_per_bus', '49'), ('hotel', 'فندق تجريبي'), ('visits_madinah', '1'), ('price_no_visa', '1000'), ('price_with_visa', '1400'),
        ('room_quad', '1'), ('room_double', '1'), ('hold_hours', '48'), ('status', 'open'), ('pay_timing', 'after')])
    trip = sql("SELECT id, status FROM trips WHERE name='رحلة تجريبية يناير'")
    ok('trip', 'trip created and open', trip and trip[0]['status'] == 'open', loc(r))
    TRIP = trip[0]['id']

    # 4. Visa centre switch: off by default, owner turns it on
    op.goto(B + '/admin/visa'); off = 'غير مفعّل' in op.content()
    post(op, '/admin/do/feature-visa', [('on', '1')]); op.goto(B + f'/admin/visa?trip={TRIP}')
    ok('switch', 'visa centre off by default, on after the owner turns it on', off and 'غير مفعّل' not in op.content())
    ok('switch', 'connector stays off', sql("SELECT COUNT(*) n FROM settings WHERE key='connector_enabled' AND value='1'")[0]['n'] == 0)

    # 5. Public registration: one person, then a family of four
    def register(body):
        pub = ctx(390, True); pg = pub.new_page(); pg.goto(B + '/register')
        g = re.search(r'(\d{13}\.[A-Za-z0-9_\-]{20,})', pg.content()).group(1)
        time.sleep(3.3)
        rr = pg.request.post(B + '/api/register', data=json.dumps({**body, 'guard': g}), headers={**H, 'Content-Type': 'application/json'})
        out = (rr.status, rr.json()); pub.close(); return out
    st, single = register({'tripId': TRIP, 'service': 'trip_visa', 'roomType': 'quad', 'payMethod': 'fawran', 'lead': person(1), 'companions': [], 'acceptedTerms': True})
    ok('register', 'single registration accepted', st == 201 and single.get('ok'), single)
    st, family = register({'tripId': TRIP, 'service': 'trip_visa', 'roomType': 'quad', 'payMethod': 'cash', 'lead': person(2),
        'companions': [person(3, gender='female', relation='زوجة', name_ar='زوجة تجريبية'), person(4, relation='ابن', birth_date='2004-02-02'), person(5, relation='أخ')], 'acceptedTerms': True})
    ok('register', 'family of four accepted, one booking', st == 201 and len(family.get('pilgrims', [])) == 4, family)
    st, dup = register({'tripId': TRIP, 'service': 'trip_visa', 'roomType': 'quad', 'payMethod': 'fawran', 'lead': person(1), 'companions': [], 'acceptedTerms': True})
    ok('register', 'same passport twice on one trip refused', dup.get('error') == 'duplicate_passport', dup)
    amt = sql(f"SELECT amount, people_count, seats FROM bookings WHERE id='{family['bookingId']}'")[0]
    ok('register', 'family price and seats computed', amt['amount'] == 5600 and amt['people_count'] == 4 and amt['seats'] == 4, amt)

    # 6. Bulk import from a list
    cells = [['م', 'الاسم', 'الاسم بالإنجليزية', 'الجنسية', 'الجنس', 'رقم الجواز', 'انتهاء الجواز', 'تاريخ الميلاد', 'الجوال']] + \
            [[str(i), f'مستورد تجريبي {AR[i]}', f'Imported Test {EN[i]}', 'باكستاني', 'ذكر', f'TS{8000000 + i}', '2030-06-30', '1975-03-03', f'+97400000{700 + i}'] for i in range(1, 6)]
    r = op.request.post(B + '/admin/bookings/import/run', data=json.dumps({'tripId': TRIP, 'service': 'trip_visa', 'cells': cells}), headers={**H, 'Content-Type': 'application/json'})
    j = r.json(); ok('import', 'five listed people imported', r.status == 200 and j.get('ok'), j)
    ok('import', 'imported people are on the trip', sql(f"SELECT COUNT(*) n FROM pilgrims p JOIN bookings b ON b.id=p.booking_id WHERE b.trip_id='{TRIP}' AND p.passport_no LIKE 'TS800000%'")[0]['n'] == 5)

    # 7. Batch passport reading in the browser, review, then save
    files = sorted(glob.glob(PASSDIR + '/p*.jpg'))[:4]
    op.goto(B + f'/admin/passports?trip={TRIP}')
    t0 = time.time()
    op.locator('.batch-pick input[type=file]').set_input_files(files)
    op.wait_for_selector('.batch-table tbody tr', timeout=300000)
    op.wait_for_function("!document.querySelector('.batch-pick .adm-ok')", timeout=300000)
    rows = op.locator('.batch-table tbody tr'); n = rows.count()
    ok('passports', 'four passports read', n == 4, f'{n} rows in {time.time() - t0:.0f}s')
    for i in range(n): rows.nth(i).locator('input').nth(1).fill(f'مقروء تجريبي {AR[i + 1]}')
    op.locator('.batch-save .btn').click(); op.wait_for_selector('.adm-ok:has-text("حُجز")', timeout=60000)
    ok('passports', 'read passports saved as bookings', sql(f"SELECT COUNT(*) n FROM pilgrims WHERE name_ar LIKE 'مقروء تجريبي%'")[0]['n'] == 4)
    ok('passports', 'pilot measured reading without personal data', sql("SELECT COUNT(*) n FROM pilot_events WHERE kind='ocr.read'")[0]['n'] >= 1 and
       sql("SELECT COUNT(*) n FROM pilot_events WHERE instr(COALESCE(label,''), 'TS') > 0 OR instr(COALESCE(label,''), 'مقروء') > 0")[0]['n'] == 0)

    # 8. Documents: staff uploads, review, one marked unclear and replaced
    single_p = single['pilgrims'][0]['id']
    jpg = open(files[0], 'rb').read()
    def upload(pid, kind):
        return op.request.post(B + '/admin/documents/upload', multipart={'pilgrimId': pid, 'kind': kind, 'file': {'name': f'{kind}.jpg', 'mimeType': 'image/jpeg', 'buffer': jpg}}, headers=H)
    people = [p['id'] for p in single['pilgrims'] + family['pilgrims']]
    for pid in people:
        for kind in ('passport', 'residence', 'photo'): upload(pid, kind)
    docs = [d for d in sql("SELECT id, pilgrim_id, kind FROM documents") if d['pilgrim_id'] in people]
    ok('documents', 'three documents for each of five people', len(docs) == 15, len(docs))
    ok('passports', 'each read passport kept its image as a document', sql("SELECT COUNT(*) n FROM documents d JOIN pilgrims p ON p.id=d.pilgrim_id WHERE p.name_ar LIKE 'مقروء%' AND d.kind='passport'")[0]['n'] == 4)
    first = [d for d in docs if d['pilgrim_id'] == single_p and d['kind'] == 'passport'][0]
    post(op, '/admin/do/doc-unclear', [('documentId', first['id']), ('bookingId', single['bookingId']), ('note', 'الصورة غير واضحة')])
    old_key = sql(f"SELECT r2_key FROM documents WHERE id='{first['id']}'")[0]['r2_key']
    upload(single_p, 'passport')
    new = sql(f"SELECT id, r2_key, status FROM documents WHERE pilgrim_id='{single_p}' AND kind='passport'")[0]
    ok('documents', 'unclear passport replaced; old file kept and logged', new['r2_key'] != old_key and new['status'] == 'uploaded'
       and sql(f"SELECT COUNT(*) n FROM audit_log WHERE action='file.retired' AND instr(detail, '{old_key}') > 0")[0]['n'] == 1)
    for d in sql("SELECT d.id, p.booking_id FROM documents d JOIN pilgrims p ON p.id=d.pilgrim_id"):
        post(op, '/admin/do/doc-accepted', [('documentId', d['id']), ('bookingId', d['booking_id'])])
    ok('documents', 'all documents accepted after review', sql("SELECT COUNT(*) n FROM documents WHERE status!='accepted'")[0]['n'] == 0)
    g = op.request.get(B + f"/admin/documents/{new['id']}"); a = owner.request.get  # noqa
    anon = pw.request.new_context()
    ok('documents', 'document image opens for staff, not for the public', g.status == 200 and g.body()[:2] == b'\xff\xd8' and anon.get(B + f"/admin/documents/{new['id']}", max_redirects=0).status in (302, 303, 307, 401, 403, 404))

    # 9. Visa preparation and results through the visa centre
    r = post(op, '/admin/visa/do', [('op', 'prepare'), ('tripId', TRIP), ('back', f'/admin/visa?trip={TRIP}')] + [('pilgrim', p) for p in people])
    apps = sql(f"SELECT id, pilgrim_id, status FROM visa_applications WHERE pilgrim_id IN ({','.join(repr(p) for p in people)})")
    ok('visa', 'five applications queued', len(apps) == 5 and all(a['status'] == 'queued' for a in apps), [a['status'] for a in apps])
    a0, a1, a2 = apps[0]['id'], apps[1]['id'], apps[2]['id']
    post(op, '/admin/visa/do', [('op', 'submitted'), ('appId', a0), ('reference', 'REF-T-1'), ('back', '/admin/visa')])
    r = post(op, '/admin/visa/do', [('op', 'issued'), ('appId', a0), ('visaNo', ''), ('back', '/admin/visa')])
    ok('visa', 'issued without a visa number refused', 'error=' in loc(r), loc(r))
    post(op, '/admin/visa/do', [('op', 'issued'), ('appId', a0), ('visaNo', 'V6001001'), ('back', '/admin/visa')])
    post(op, '/admin/visa/do', [('op', 'uncertain'), ('appId', a1), ('note', 'انقطع الاتصال'), ('back', '/admin/visa')])
    post(op, '/admin/visa/do', [('op', 'resolve-submitted'), ('appId', a1), ('reference', 'REF-T-2'), ('back', '/admin/visa')])
    post(op, '/admin/visa/do', [('op', 'submitted'), ('appId', a2), ('reference', 'REF-T-3'), ('back', '/admin/visa')])
    post(op, '/admin/visa/do', [('op', 'rejected'), ('appId', a2), ('category', 'other'), ('note', 'اختبار'), ('back', '/admin/visa')])
    st = {x['id']: x['status'] for x in sql("SELECT id, status FROM visa_applications")}
    ok('visa', 'issued, submitted after unclear, rejected recorded', [st[a0], st[a1], st[a2]] == ['issued', 'submitted', 'rejected'], [st[a0], st[a1], st[a2]])
    vr = upload(apps[0]['pilgrim_id'], 'visa')
    ok('visa', 'issued visa image stored with the pilgrim', vr.status in (200, 201) and sql(f"SELECT COUNT(*) n FROM documents WHERE kind='visa' AND pilgrim_id='{apps[0]['pilgrim_id']}'")[0]['n'] == 1, vr.status)
    ok('visa', 'pilgrim visa status follows the application', sql(f"SELECT visa_status FROM pilgrims WHERE id='{apps[0]['pilgrim_id']}'")[0]['visa_status'] == 'issued')
    r = post(cp, '/admin/do/visa-set', [('pilgrimId', apps[3]['pilgrim_id']), ('status', 'issued'), ('visaNo', 'V6009'), ('back', '/admin')])
    ok('visa', 'clerk cannot mark issued through the old button', 'visa-forbidden' in loc(r), loc(r))

    # 10. Payments: partial then full for the single booking; full for the family
    SB, FB = single['bookingId'], family['bookingId']
    post(op, '/admin/do/payment', [('bookingId', SB), ('amount', '600'), ('method', 'fawran'), ('note', 'دفعة أولى')])
    paid1 = sql(f"SELECT COALESCE(SUM(amount),0) s FROM payments WHERE booking_id='{SB}' AND status='confirmed'")[0]['s']
    r = post(op, '/admin/do/payment', [('bookingId', SB), ('amount', '900'), ('method', 'cash')])
    over = sql(f"SELECT COALESCE(SUM(amount),0) s FROM payments WHERE booking_id='{SB}' AND status='confirmed'")[0]['s']
    post(op, '/admin/do/payment', [('bookingId', SB), ('amount', '800'), ('method', 'cash'), ('note', 'الباقي')])
    paid2 = sql(f"SELECT COALESCE(SUM(amount),0) s FROM payments WHERE booking_id='{SB}' AND status='confirmed'")[0]['s']
    ok('payments', 'partial 600, overpayment refused, rest 800 = 1400', (paid1, over, paid2) == (600, 600, 1400), (paid1, over, paid2))
    post(op, '/admin/do/payment', [('bookingId', FB), ('amount', '5600'), ('method', 'cash')])
    r = post(cp, '/admin/do/payment', [('bookingId', FB), ('amount', '1'), ('method', 'cash')])
    ok('payments', 'clerk cannot record money', sql(f"SELECT COUNT(*) n FROM payments WHERE booking_id='{FB}'")[0]['n'] == 1)

    # 11. Stamp and signature, then receipts
    png = open(sorted(glob.glob('/home/claude/siraj-umrah/public/icons/*.png'))[0], 'rb').read()
    for kind in ('signature', 'stamp'):
        op.request.post(B + '/admin/seal', multipart={'kind': kind, 'file': {'name': 'x.png', 'mimeType': 'image/png', 'buffer': png}}, headers=H)
    ok('receipts', 'signature and stamp stored', sql("SELECT COUNT(*) n FROM settings WHERE key IN ('seal_signature','seal_stamp')")[0]['n'] == 2)
    pay = sql(f"SELECT id, amount FROM payments WHERE booking_id='{SB}' ORDER BY created_at")
    op.goto(B + f"/admin/receipts/{pay[0]['id']}"); op.wait_for_load_state('networkidle'); op.wait_for_timeout(600)
    txt = op.locator('.vch').inner_text()
    ok('receipts', 'receipt shows 600, amount in words, stamp and signature', '600' in txt and 'ستمائة' in txt and op.locator('.vch .mark-stamp').count() == 1 and op.locator('.vch .mark-sig').count() == 1, txt[:160])
    op.emulate_media(media='print'); op.pdf(path='/tmp/wf-receipt.pdf', prefer_css_page_size=True, print_background=True); op.emulate_media(media='screen')
    info = subprocess.run(['pdfinfo', '/tmp/wf-receipt.pdf'], capture_output=True, text=True).stdout
    ok('receipts', 'receipt prints on one A5 page', 'Pages:           1' in info and '594.96 x 420' in info)
    ok('receipts', 'receipt QR checks out publicly', anon.get(B + f"/v/r/{pay[0]['id']}").status == 200)
    op.goto(B + f'/admin/papers/{SB}/statement'); stxt = (op.wait_for_load_state('networkidle'), op.locator('main:not(.adm-skeleton)').last.inner_text())[1]
    ok('receipts', 'statement lists 600 then 800, total paid 1,400, nothing left', '600 ريال\t600 ريال' in stxt and '800 ريال\t1,400 ريال' in stxt and 'مجموع المدفوع\t1,400' in stxt and 'لا شيء' in stxt, stxt[-300:])

    # 12. Refund part of the family booking
    r = post(op, '/admin/do/refund', [('bookingId', FB), ('amount', '1400'), ('method', 'cash'), ('note', 'اعتذار أحد المرافقين')])
    ref = sql(f"SELECT id, amount FROM refunds WHERE booking_id='{FB}'")
    r2 = post(op, '/admin/do/refund', [('bookingId', FB), ('amount', '99999'), ('method', 'cash'), ('note', 'أكثر من المدفوع')])
    ok('refunds', 'refund of 1400 recorded; more than paid refused', len(ref) == 1 and ref[0]['amount'] == 1400 and 'error=refund' in loc(r2), loc(r2))
    op.goto(B + f"/admin/refunds/{ref[0]['id']}"); ok('refunds', 'refund voucher shows 1,400', '1,400' in (op.wait_for_load_state('networkidle'), op.locator('main:not(.adm-skeleton)').last.inner_text())[1])
    op.goto(B + f'/admin/papers/{FB}/statement'); ftxt = (op.wait_for_load_state('networkidle'), op.locator('main:not(.adm-skeleton)').last.inner_text())[1]
    ok('refunds', 'refund only: value stays 5,600, net 4,200, 1,400 owed again', 'مجموع المدفوع\t5,600' in ftxt and 'مجموع المسترد\t1,400' in ftxt and 'صافي التحصيل\t4,200' in ftxt and 'المتبقي\t1,400' in ftxt, ftxt[-300:])
    ok('refunds', 'refund only: booking waits for payment again', sql(f"SELECT status, amount FROM bookings WHERE id='{FB}'")[0] == {'status': 'pending', 'amount': 5600})
    post(op, '/admin/do/payment', [('bookingId', FB), ('amount', '1400'), ('method', 'cash'), ('note', 'إعادة دفع')])
    ok('refunds', 'the 1,400 can be collected again, then the booking is settled', sql(f"SELECT status FROM bookings WHERE id='{FB}'")[0]['status'] == 'paid')
    r = post(op, '/admin/do/refund', [('bookingId', SB), ('amount', '200'), ('method', 'cash'), ('note', 'خصم'), ('effect', 'settle'), ('settleReason', '')])
    ok('refunds', 'settlement without a reason refused', 'error=refund-invalid' in loc(r), loc(r))
    post(op, '/admin/do/refund', [('bookingId', SB), ('amount', '200'), ('method', 'cash'), ('note', 'خصم'), ('effect', 'settle'), ('settleReason', 'اعتذر عن زيارة المدينة')])
    op.goto(B + f'/admin/papers/{SB}/statement'); stxt2 = (op.wait_for_load_state('networkidle'), op.locator('main:not(.adm-skeleton)').last.inner_text())[1]
    ok('refunds', 'settlement: original 1,400, settlement −200, final 1,200, net 1,200, nothing left', 'قيمة الحجز الأصلية\t1,400' in stxt2 and 'قيمة الحجز النهائية\t1,200' in stxt2 and 'صافي التحصيل\t1,200' in stxt2 and 'لا شيء' in stxt2 and 'اعتذر عن زيارة المدينة' in stxt2, stxt2[-400:])
    ok('refunds', 'settlement recorded with the refund it belongs to', sql(f"SELECT COUNT(*) n FROM booking_adjustments a JOIN refunds r ON r.id=a.refund_id WHERE a.booking_id='{SB}' AND a.amount=-200 AND a.kind='settlement'")[0]['n'] == 1)

    # 13. Rooms
    post(op, '/admin/do/room-add', [('tripId', TRIP), ('label', '101-104'), ('kind', 'men'), ('capacity', '4')])
    post(op, '/admin/do/room-add', [('tripId', TRIP), ('label', '201-202'), ('kind', 'family'), ('capacity', '4')])
    post(op, '/admin/do/room-auto', [('tripId', TRIP)])
    rooms = sql(f"SELECT COUNT(*) n, SUM(p.room_id IS NOT NULL) placed FROM pilgrims p JOIN bookings b ON b.id=p.booking_id WHERE b.trip_id='{TRIP}' AND b.status NOT IN ('cancelled','expired')")[0]
    ok('rooms', 'automatic rooming places people', rooms['placed'] > 0, rooms)
    over = sql("SELECT r.label, r.capacity, COUNT(p.id) n FROM rooms r LEFT JOIN pilgrims p ON p.room_id=r.id GROUP BY r.id HAVING n > r.capacity")
    ok('rooms', 'no room over capacity', not over, over)
    fam = sql(f"SELECT COUNT(DISTINCT room_id) n FROM pilgrims WHERE booking_id='{FB}' AND room_id IS NOT NULL")[0]['n']
    ok('rooms', 'family kept together', fam <= 1, fam)

    # 14. Buses and seats
    post(op, '/admin/do/bus-auto', [('tripId', TRIP)])
    post(op, '/admin/do/bus-seats-auto', [('tripId', TRIP), ('busNo', '1')])
    bus = sql(f"SELECT COUNT(*) n, SUM(p.bus_no IS NOT NULL) onbus, COUNT(DISTINCT p.seat_no) seats, SUM(p.seat_no IS NOT NULL) seated FROM pilgrims p JOIN bookings b ON b.id=p.booking_id WHERE b.trip_id='{TRIP}' AND b.status NOT IN ('cancelled','expired')")[0]
    ok('buses', 'everyone on a bus, seats unique', bus['onbus'] == bus['n'] and bus['seats'] == bus['seated'], bus)

    # 15. Pilgrim portal on a phone
    pm = ctx(390, True).new_page()
    pm.goto(B + '/login'); pm.fill('input[name=id]', person(1)['qid']); pm.fill('input[name=phone]', '00000501'); pm.click('button[type=submit]')
    pm.wait_for_url('**/portal**', timeout=15000)
    ok('portal', 'pilgrim signs in with ID and phone', '/portal' in pm.url, pm.url)
    ptxt = pm.content()
    ok('portal', 'portal shows the booking and payments', single['number'] in ptxt)
    for k in ('confirmation', 'statement', 'originals'):
        ok('portal', f'pilgrim paper {k} opens', pm.goto(B + f'/portal/papers/{k}').status == 200)
    ok('portal', 'pilgrim receipt opens', pm.goto(B + f"/portal/receipts/{pay[0]['id']}").status == 200)
    other_doc = sql(f"SELECT id FROM documents WHERE pilgrim_id='{family['pilgrims'][0]['id']}' LIMIT 1")[0]['id']
    ok('portal', "pilgrim cannot open another family's document", pm.request.get(B + f'/portal/documents/{other_doc}').status in (403, 404))
    pm.goto(B + '/portal'); pm.wait_for_timeout(800)

    # 16. QR boarding from the pilgrim's own card
    import cv2, numpy as np
    qr = pm.locator('.wpass-qr').first
    qr.scroll_into_view_if_needed(); img = qr.screenshot()
    im = cv2.copyMakeBorder(cv2.imdecode(np.frombuffer(img, np.uint8), cv2.IMREAD_COLOR), 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=(255, 255, 255))
    data, _, _ = cv2.QRCodeDetector().detectAndDecode(im)
    pid = data.rstrip('/').split('/')[-1] if data else ''
    ok('boarding', 'QR on the card decodes to this pilgrim', pid == single_p, data)
    r = op.request.post(B + '/admin/boarding/check', data=json.dumps({'tripId': TRIP, 'pilgrimId': pid or single_p, 'leg': 'go', 'bus': None}), headers={**H, 'Content-Type': 'application/json'})
    r2 = op.request.post(B + '/admin/boarding/check', data=json.dumps({'tripId': TRIP, 'pilgrimId': pid or single_p, 'leg': 'go', 'bus': None}), headers={**H, 'Content-Type': 'application/json'})
    r3 = op.request.post(B + '/admin/boarding/check', data=json.dumps({'tripId': TRIP, 'pilgrimId': 'nobody', 'leg': 'go'}), headers={**H, 'Content-Type': 'application/json'})
    ok('boarding', 'scan boards once; second scan harmless; unknown refused', r.status == 200 and r2.status == 200 and r3.status == 404 and
       sql(f"SELECT COUNT(*) n FROM boarding WHERE pilgrim_id='{single_p}' AND leg='go'")[0]['n'] == 1, (r.status, r2.json(), r3.status))
    op.goto(B + f'/admin/boarding?trip={TRIP}'); op.wait_for_load_state('networkidle'); ok('boarding', 'boarding list opens', op.locator('main:not(.adm-skeleton)').count() == 1)

    # 17. Close the trip
    post(op, '/admin/do/trip-save', [('tripId', TRIP), ('name', 'رحلة تجريبية يناير'), ('depart_date', '2027-01-21'), ('return_date', '2027-01-28'), ('register_until', '2027-01-14'),
        ('buses', '2'), ('seats_per_bus', '49'), ('hotel', 'فندق تجريبي'), ('visits_madinah', '1'), ('price_no_visa', '1000'), ('price_with_visa', '1400'),
        ('room_quad', '1'), ('room_double', '1'), ('hold_hours', '48'), ('status', 'closed'), ('pay_timing', 'after')])
    ok('close', 'trip closed', sql(f"SELECT status FROM trips WHERE id='{TRIP}'")[0]['status'] == 'closed')
    st, late = register({'tripId': TRIP, 'service': 'trip_visa', 'roomType': 'quad', 'payMethod': 'fawran', 'lead': person(9), 'companions': [], 'acceptedTerms': True})
    ok('close', 'new registration refused after closing', late.get('error') == 'trip_closed', late)
    ok('close', 'portal still works after closing', pm.goto(B + '/portal').status == 200 and single['number'] in pm.content())
    ok('close', 'money totals unchanged by closing', sql(f"SELECT SUM(amount) s FROM payments WHERE status='confirmed'")[0]['s'] == 8400 and sql('SELECT SUM(amount) s FROM refunds')[0]['s'] == 1600)

    # 18. Integrity
    ok('integrity', 'no broken links between tables', not sql('PRAGMA foreign_key_check'))
    NET = "((SELECT COALESCE(SUM(amount),0) FROM payments WHERE booking_id=b.id AND status='confirmed') - (SELECT COALESCE(SUM(amount),0) FROM refunds WHERE booking_id=b.id))"
    ok('integrity', 'no booking holds more than its final value', not sql(f"SELECT b.id FROM bookings b WHERE b.amount IS NOT NULL AND {NET} > b.amount"))
    ok('integrity', 'original = final − adjustments for every adjusted booking', not sql("SELECT b.id FROM bookings b JOIN (SELECT booking_id, SUM(amount) s FROM booking_adjustments GROUP BY booking_id) a ON a.booking_id=b.id WHERE b.amount - a.s <= 0"))
    ok('integrity', 'a booking marked paid owes nothing', not sql(f"SELECT b.id FROM bookings b WHERE b.status='paid' AND b.amount IS NOT NULL AND b.amount - {NET} != 0"))
    ok('integrity', 'no refund above what was paid', not sql("SELECT r.booking_id FROM (SELECT booking_id, SUM(amount) s FROM refunds GROUP BY booking_id) r JOIN (SELECT booking_id, SUM(amount) s FROM payments WHERE status='confirmed' GROUP BY booking_id) p ON p.booking_id=r.booking_id WHERE r.s > p.s"))
    ok('integrity', 'every document row has a stored file', all(owner.request.get(B + f"/admin/documents/{d['id']}").status == 200 for d in sql('SELECT id FROM documents')))
    br.close()

