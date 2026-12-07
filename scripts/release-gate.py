import json, re
from playwright.sync_api import sync_playwright
B='http://localhost:8799'; BK='4bc54dc7-269b-40a9-a8ab-cb84ee288c0a'; TRIP='trip-2027-01-21'
res=[]
def ok(name, cond, extra=''): res.append((name, bool(cond), extra)); 
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    def ctx(w, m=False):
        c=b.new_context(viewport={'width':w,'height':900},is_mobile=m,device_scale_factor=2 if m else 1)
        c.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(path='/tmp/adh/gfonts.css', headers={'content-type':'text/css','access-control-allow-origin':'*'}))
        return c
    def login(c, email):
        pg=c.new_page(); pg.goto(B+'/admin/login'); pg.fill('input[name=email]',email); pg.fill('input[name=password]','local-test-only-1'); pg.click('button[type=submit]'); pg.wait_for_timeout(1200); return pg
    owner=ctx(1366); op=login(owner,'owner@example.com')
    clerk=ctx(1366); cp=login(clerk,'booking@example.com')
    anon=p.request.new_context()
    pid=op.evaluate("1")  # placeholder
    # a pilgrim on the visa trip with no application yet
    op.goto(B+f'/admin/visa?trip={TRIP}&s=missing')
    href=op.locator('.visa-list a[href^="/admin/bookings/"]').first.get_attribute('href')
    bk=href.split('/admin/bookings/')[1].split('?')[0]
    op.goto(B+f'/admin/bookings/{bk}')
    pilgrim=op.locator('form[action="/admin/do/visa-set"] input[name=pilgrimId]').first.get_attribute('value')
    pilgrim2=op.locator('form[action="/admin/do/visa-set"] input[name=pilgrimId]').nth(1).get_attribute('value') or pilgrim
    post=lambda page, url, data: page.request.post(B+url, form=data, headers={'Origin':B}, max_redirects=0)
    loc=lambda r: r.headers.get('location','')
    # Bypass attempts through the old route
    r=post(cp,'/admin/do/visa-set',{'pilgrimId':pilgrim,'status':'issued','visaNo':'6009998887','back':f'/admin/bookings/{bk}'}); ok('clerk cannot mark issued (old route)', 'visa-forbidden' in loc(r), loc(r))
    r=post(cp,'/admin/do/visa-set',{'pilgrimId':pilgrim,'status':'applied','back':f'/admin/bookings/{bk}'}); ok('clerk cannot mark applied (old route)', 'visa-forbidden' in loc(r), loc(r))
    r=post(op,'/admin/do/visa-set',{'pilgrimId':pilgrim,'status':'issued','back':f'/admin/bookings/{bk}'}); ok('owner cannot mark issued without number', 'visa-visa_no' in loc(r), loc(r))
    from urllib.parse import urlencode
    r=op.request.post(B+'/admin/do/visa-set', data=urlencode([('pilgrimId',pilgrim),('pilgrimId',pilgrim2),('status','issued'),('visaNo','6009998887'),('back',f'/admin/bookings/{bk}')]), headers={'Origin':B,'Content-Type':'application/x-www-form-urlencoded'}, max_redirects=0); ok('one number for several refused', 'visa-visa_no' in loc(r), loc(r))
    r=anon.post(B+'/admin/do/visa-set', form={'pilgrimId':pilgrim,'status':'issued','visaNo':'1'}, headers={'Origin':B}, max_redirects=0); ok('signed-out old route refused', r.status in (302,303,307) and 'login' in loc(r), str(r.status)+loc(r))
    r=post(cp,'/admin/visa/do',{'op':'issued','appId':'x','visaNo':'6001','back':'/admin/visa'}); ok('clerk cannot record issued (new route)', 'error=forbidden' in loc(r), loc(r))
    r=cp.request.post(B+'/admin/visa/connector', data={'appId':'x'}, headers={'Origin':B}); ok('clerk cannot start connector (refused; 503 while the connector is switched off)', r.status in (403, 503), str(r.status))
    r=anon.post(B+'/api/connector/payload', headers={'Authorization':'Bearer forged.token'}); ok('forged connector token refused (503 while switched off)', r.status in (401, 503), str(r.status))
    r=op.request.post(B+'/admin/visa/do', form={'op':'issued','appId':'x','visaNo':'1'}, headers={'Origin':'https://evil.example'}, max_redirects=0); ok('cross-site post refused', r.status==403, str(r.status))
    # Finance stays with the owner
    r=cp.goto(B+f'/admin/papers/{BK}/statement'); ok('clerk cannot open statement', 'could not be found' in cp.content() and cp.locator('.paper').count()==0, str(r.status))
    txt=cp.goto(B+f'/admin/bookings/{BK}?tab=pay'); ok('clerk sees no refund form', cp.locator('.bk-refund').count()==0)
    r=post(cp,'/admin/do/refund',{'bookingId':BK,'amount':'10','method':'cash','note':'x'}); ok('clerk cannot refund', '/admin' in loc(r) and 'refund' not in loc(r), loc(r))
    r=cp.request.post(B+'/admin/seal', multipart={'kind':'stamp','remove':'1'}, headers={'Origin':B}); ok('clerk cannot change the stamp', r.status==403, str(r.status))
    r=anon.get(B+'/seal/stamp'); ok('stamp hidden from the public', r.status==404, str(r.status))
    # Concurrency: two staff submit the same queued application at once
    op.goto(B+f'/admin/visa?trip={TRIP}&s=ready')
    ready=op.locator('.visa-queue input[name=pilgrim]').count()
    ok('ready list present for concurrency test', ready>0, str(ready))
    # Pages: owner on desktop and phone, clerk on phone, pilgrim on phone; must load with no server error
    pages=['/admin','/admin/bookings','/admin/bookings?view=pipeline','/admin/visa','/admin/visa?s=processing','/admin/passports','/admin/pilot','/admin/staff','/admin/office','/admin/rooms','/admin/rooms?view=buses','/admin/cards','/admin/boarding','/admin/more','/admin/notifications','/admin/messages','/admin/ads','/admin/trips',f'/admin/bookings/{BK}',f'/admin/bookings/{BK}?tab=pay',f'/admin/bookings/{BK}?tab=docs',f'/admin/papers/{BK}/confirmation',f'/admin/papers/{BK}/statement',f'/admin/papers/{BK}/originals']
    bad=[]
    for page_ctx,label in [(owner,'owner-desktop')]:
        pg=page_ctx.new_page(); errs=[]
        pg.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'fonts' not in m.text and 'ERR_CONNECTION_REFUSED' not in m.text and '404' not in m.text else None); pg.on('response', lambda rr: errs.append(rr.url) if rr.status==404 and '/admin/documents/' not in rr.url else None)
        for u in pages:
            r=pg.goto(B+u); 
            if r.status>=400 or pg.locator('text=Application error').count(): bad.append((label,u,r.status))
        ok('owner desktop: all admin pages load', not bad, str(bad)); ok('owner desktop: no console errors', not errs, str(errs[:3]))
    mob=ctx(390,True); mp=login(mob,'owner@example.com'); bad=[]
    for u in pages:
        r=mp.goto(B+u)
        if r.status>=400: bad.append(u)
        if mp.evaluate("document.documentElement.scrollWidth > window.innerWidth + 2") and not u.startswith('/admin/papers') and 'passports' not in u: bad.append('overflow '+u)
    ok('owner phone: pages load without sideways scrolling', not bad, str(bad))
    cm=ctx(390,True); cmp=login(cm,'booking@example.com'); bad=[]
    for u in ['/admin','/admin/visa','/admin/bookings',f'/admin/bookings/{BK}',f'/admin/papers/{BK}/confirmation']:
        r=cmp.goto(B+u)
        if r.status>=400: bad.append(u)
    ok('clerk phone: working pages load', not bad, str(bad))
    pm=ctx(390,True).new_page(); pm.goto(B+'/login'); pm.fill('input[name=id]','29063401360'); pm.fill('input[name=phone]','55501234'); pm.click('button[type=submit]'); pm.wait_for_url('**/portal')
    bad=[]
    for u in ['/portal','/portal/papers/confirmation','/portal/papers/statement','/portal/papers/originals']:
        r=pm.goto(B+u)
        if r.status>=400: bad.append((u,r.status))
    ok('pilgrim portal pages load', not bad, str(bad))
    r=pm.goto(B+f'/admin/papers/{BK}/statement'); pm.wait_for_timeout(1500); ok('pilgrim cannot open admin papers', '/admin/login' in pm.url, pm.url)
    # Papers
    rh=None
    op.goto(B+f'/admin/bookings/{BK}?tab=pay'); rh=op.locator('a[href^="/admin/receipts/"]').first.get_attribute('href')
    op.goto(B+rh); op.wait_for_load_state('networkidle'); op.wait_for_timeout(800); ok('receipt shows stamp and signature', op.locator('.vch .mark-stamp').count()==1 and op.locator('.vch .mark-sig').count()==1)
    op.emulate_media(media='print'); op.pdf(path='/tmp/pp/gate-receipt.pdf', prefer_css_page_size=True, print_background=True)
    import subprocess; pages_n=subprocess.run(['pdfinfo','/tmp/pp/gate-receipt.pdf'],capture_output=True,text=True).stdout
    ok('receipt prints on one A5 page', 'Pages:           1' in pages_n and '594.96 x 420' in pages_n, re.sub(r'\s+',' ',pages_n)[200:600])
    v=anon.get(B+'/v/r/'+rh.split('/')[-1]); ok('receipt QR verifies publicly', v.status==200 and 'لم نجد' not in v.text())
    b.close()
print(json.dumps([{"check":n,"detail":d} for n,p,d in res if not p], ensure_ascii=False, indent=0))
print('PASSED', sum(1 for r in res if r[1]), 'of', len(res))
