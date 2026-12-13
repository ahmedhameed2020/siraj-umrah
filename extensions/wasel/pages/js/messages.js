// البحث في كلام العملاء
(async () => {
  const { s } = await boot('messages');
  const D = await api('/api/data');
  const R = D.records, byD = new Map(R.map((r) => [r.digits, r]));
  const info = await api('/api/messages/info');
  let who = 'any', hits = [], cur = null, q = '';

  if (!info.messages) {
    $('app').innerHTML = `<div class="empty a-up" style="padding:34px"><div class="ic">${icon('search', 20)}</div><b>${L('لا توجد رسائل محفوظة بعد', 'No saved messages yet')}</b>
      <span>${L('لتبحث في كلام عملائك، فعّل «قراءة الرسائل» و«احفظ نصوص المحادثات» عند السحب. تبقى الرسائل مشفّرة على جهازك.', 'To search what customers said, turn on “Read messages” and “Save conversation text” when importing. Messages stay encrypted on your computer.')}</span>
      <a class="btn primary" href="connect.html">${L('اذهب إلى السحب', 'Go to import')}</a></div>`;
    return;
  }
  // كلمات بحث سريعة من الكلمات المفتاحية للتصنيفات
  const quick = [...new Set(s.categories.flatMap((c) => c.keywords || []))].filter((k) => k.length > 2).slice(0, 7);

  $('app').innerHTML = `
  <section class="hero a-up" style="gap:14px">
    <h1 style="margin:0;font-size:26px">${L('ابحث في كلام عملائك', 'Search what your customers said')}</h1>
    <label class="search" style="height:54px;border:0;border-radius:16px;color:var(--ink)">${icon('search', 20)}<input id="q" style="font-size:17px" placeholder="${L('اكتب كلمة… مثل: السعر، الموعد، خصم', 'Type a word… e.g. price, date, discount')}"><span class="sub" id="cnt"></span></label>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:13px"><span style="opacity:.8">${L('بحث سريع:', 'Quick search:')}</span>${quick.map((k) => `<button class="btn sm" data-k="${esc(k)}" style="background:rgba(255,255,255,.14);color:#fff;border-radius:99px">${esc(k)}</button>`).join('')}</div>
  </section>
  <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap" class="a-up">
    <div class="seg" id="who"><button data-w="any" class="on">${L('من أي أحد', 'Anyone')}</button><button data-w="them">${L('قالها العميل', 'The customer said it')}</button><button data-w="me">${L('قلناها نحن', 'We said it')}</button></div>
    <span class="sub" id="sum" style="font-size:13.5px"></span>
    <div style="margin-inline-start:auto;display:flex;gap:8px"><select id="tagAll" style="width:auto;padding:8px 10px;font-size:13px"></select><button class="btn primary" id="msgAll">${L('راسِلهم بقالب', 'Message with a template')}</button></div>
  </div>
  <div class="row">
    <section class="card a-up" style="flex:1 1 440px;min-width:0;overflow:hidden" id="list"></section>
    <section class="card a-up" style="flex:1 1 400px;min-width:0;overflow:hidden;display:flex;flex-direction:column" id="conv"></section>
  </div>`;
  $('tagAll').innerHTML = `<option value="">${L('صنِّف النتائج…', 'Label results…')}</option>` + s.categories.map((c) => `<option>${esc(c.name)}</option>`).join('');

  const mark = (text) => { const e = esc(text); if (!q) return e; const nq = esc(q); const i = WaselMessages.norm(e).indexOf(WaselMessages.norm(nq)); return i < 0 ? e : e.slice(0, i) + '<mark>' + e.slice(i, i + nq.length) + '</mark>' + e.slice(i + nq.length); };

  async function run() {
    q = $('q').value.trim();
    hits = q.length >= 2 ? await api('/api/msgsearch?q=' + encodeURIComponent(q) + '&who=' + who) : [];
    $('cnt').textContent = q.length >= 2 ? N(hits.length) + ' ' + L('محادثة', 'chats') : '';
    $('sum').textContent = q.length >= 2 ? (who === 'them' ? L('قالها العملاء في ', 'Customers said it in ') : who === 'me' ? L('قلناها نحن في ', 'We said it in ') : L('ذُكرت في ', 'Mentioned in ')) + N(hits.length) + ' ' + L('محادثة', 'chats') : L('اكتب كلمتين على الأقل', 'Type at least two letters');
    $('list').innerHTML = hits.slice(0, 200).map((h, i) => { const r = byD.get(h.digits) || { digits: h.digits, phone: '+' + h.digits };
      return `<button data-i="${i}" style="display:flex;gap:12px;width:100%;text-align:start;border:0;border-top:1px solid var(--line-2);padding:14px 18px;background:${cur === h.digits ? 'var(--surface-2)' : 'transparent'};border-inline-start:3px solid ${cur === h.digits ? 'var(--gold)' : 'transparent'};cursor:pointer;color:var(--ink)">
        ${avatar(r)}<div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:6px"><b>${esc(nameOf(r) || r.phone)}</b>${flagImg(r.country)}<span class="sub" style="margin-inline-start:auto;font-size:12px">${rel(h.at)}</span></div>
        <div style="font-size:13px;color:var(--ink-2);margin-top:3px;line-height:1.7"><b style="color:var(--brand-d)">${h.me ? L('نحن', 'Us') : L('العميل', 'Customer')}:</b> ${mark(h.snippet)}</div>
        <div class="sub" style="font-size:11.5px">${h.hits > 1 ? N(h.hits) + ' ' + L('مرات في هذه المحادثة', 'times in this chat') : L('مرة واحدة', 'once')}${r.tag ? ' · ' + esc(r.tag) : ''}</div></div></button>`; }).join('') || `<div class="empty center" style="border:0;margin:20px"><b>${q.length >= 2 ? L('لا توجد نتائج لـ «', 'No results for “') + esc(q) + L('»', '”') : L('ابدأ البحث', 'Start searching')}</b><span>${L('جرّب كلمة أخرى أو اختر من البحث السريع.', 'Try another word or a quick search.')}</span></div>`;
    $('list').querySelectorAll('[data-i]').forEach((b) => b.onclick = () => openConv(hits[+b.dataset.i].digits));
    if (hits.length && !hits.some((h) => h.digits === cur)) openConv(hits[0].digits); else if (!hits.length) $('conv').innerHTML = '';
  }

  async function openConv(d) {
    cur = d;
    $('list').querySelectorAll('[data-i]').forEach((b) => { const on = hits[+b.dataset.i].digits === d; b.style.background = on ? 'var(--surface-2)' : 'transparent'; b.style.borderInlineStartColor = on ? 'var(--gold)' : 'transparent'; });
    const r = byD.get(d) || { digits: d, phone: '+' + d };
    const m = await api('/api/messages?d=' + d + '&limit=60');
    let last = '';
    $('conv').innerHTML = `<div style="display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--line-2)">${avatar(r)}<div style="flex:1"><b>${esc(nameOf(r) || r.phone)}</b><div class="sub" style="font-size:12px">${r.tag ? esc(r.tag) : L('بلا تصنيف', 'No label')}</div></div><a href="customers.html#open=${d}" style="font-size:13px;font-weight:600">${L('فتح الملف', 'Open file')}</a></div>
      <div class="chat" style="border-radius:0;flex:1;max-height:520px;overflow-y:auto" id="cv">${m.messages.map((x) => { const day = dateL(x.t, { weekday: 'long', day: 'numeric', month: 'long' }); const sep = day !== last ? `<span class="day">${day}</span>` : ''; last = day; return sep + `<div class="bb ${x.me ? 'me' : 'them'}">${x.k ? `<span class="k">${esc(x.k)}</span>${x.b ? '\n' : ''}` : ''}${mark(x.b || '')}<time>${new Date(x.t * 1000).toLocaleTimeString(I18N.locale, { hour: 'numeric', minute: '2-digit' })}</time></div>`; }).join('')}
      ${awaiting(r) ? `<span class="day" style="color:var(--warn-ink);font-weight:600">${L('بانتظار ردّك منذ ', 'Waiting since ')}${rel(awaiting(r).since)}</span>` : ''}</div>
      <div style="display:flex;gap:8px;padding:12px 16px;border-top:1px solid var(--line-2)"><button class="btn wa" style="flex:1" id="reply">${L('ردّ في واتساب', 'Reply in WhatsApp')}</button><button class="btn" id="tpl">${L('بقالب', 'Template')}</button></div>`;
    const cv = $('cv'), mk = cv.querySelector('mark'); if (mk) mk.scrollIntoView({ block: 'center' }); else cv.scrollTop = 1e9;
    $('reply').onclick = () => WaselAPI.Sync.openChat(d);
    $('tpl').onclick = () => { sessionStorage.setItem('wasel_pick', JSON.stringify({ digits: [d], title: nameOf(r) || r.phone })); location.href = 'send.html'; };
  }

  let t; $('q').oninput = () => { clearTimeout(t); t = setTimeout(run, 250); };
  document.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => { $('q').value = b.dataset.k; run(); });
  $('who').onclick = (e) => { const b = e.target.closest('[data-w]'); if (!b) return; who = b.dataset.w; [...$('who').children].forEach((x) => x.classList.toggle('on', x === b)); run(); };
  $('tagAll').onchange = async (e) => { const v = e.target.value; e.target.value = ''; if (!v || !hits.length) return; if (!confirm(L('صنِّف ', 'Label ') + N(hits.length) + L(' عميلًا بـ «', ' customers as “') + v + L('»؟', '”?'))) return; await api('/api/records', { digits: hits.map((h) => h.digits), tag: v }); hits.forEach((h) => { const r = byD.get(h.digits); if (r) r.tag = v; }); toast(L('صُنّفت النتائج', 'Results labelled')); run(); };
  $('msgAll').onclick = () => { if (!hits.length) return toast(L('ابحث أولًا', 'Search first')); sessionStorage.setItem('wasel_pick', JSON.stringify({ digits: hits.map((h) => h.digits), title: L('ذكروا «', 'Mentioned “') + q + L('»', '”') })); location.href = 'send.html'; };
  $('sum').textContent = L('اكتب كلمتين على الأقل', 'Type at least two letters');
  $('q').focus();
})();
