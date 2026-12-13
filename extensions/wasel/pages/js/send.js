// المراسلة: عميل بعد عميل، والرسالة جاهزة من القالب، والإرسال يدوي في واتساب ويب
(async () => {
  const { s } = await boot('customers');
  const D = await api('/api/data');
  const T = D.templates;
  const pick = JSON.parse(sessionStorage.getItem('wasel_pick') || 'null');
  if (!pick) { $('app').innerHTML = `<div class="empty center" style="padding:44px"><b>${L('لا توجد قائمة للمراسلة', 'No list to message')}</b><span>${L('اختر عملاء من صفحة العملاء أو افتح حملة، ثم اضغط «راسِلهم».', 'Pick customers on the Customers page or open a campaign, then press “Message them”.')}</span><a class="btn primary" href="customers.html">${L('العملاء', 'Customers')}</a></div>`; return; }
  const set = new Set(pick.digits), all = D.records.filter((r) => set.has(r.digits));
  const Q = all.filter((r) => !r.optOut);
  const camp = pick.campaignId ? D.campaigns.find((c) => c.id === pick.campaignId) : null;
  let tid = (camp && camp.templateId) || (T[0] && T[0].id), idx = 0, opened = false;
  const status = {};
  const tpl = () => T.find((t) => t.id === tid) || { title: '', body: '' };

  $('app').innerHTML = `
  <div class="a-up"><a href="${camp ? 'campaigns.html' : 'customers.html'}" class="sub">${I18N.lang === 'ar' ? '→' : '←'} ${camp ? L('الحملات', 'Campaigns') : L('العملاء', 'Customers')}</a>
    <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin-top:6px"><h1 class="title">${L('المراسلة', 'Messaging')}</h1><span class="tag" style="--c:var(--gold)">${esc(pick.title)} · ${N(Q.length)}</span>${all.length > Q.length ? `<span class="sub">${L('استُبعد ', 'Skipped ') + N(all.length - Q.length) + L(' «لا تراسله»', ' “do not message”')}</span>` : ''}<span class="sub" id="cnt" style="margin-inline-start:auto"></span></div>
    <div class="progress" style="margin-top:12px"><div id="pg"></div></div></div>
  <div class="row"><section class="card pad grow" id="stage" style="display:flex;flex-direction:column;gap:18px"></section>
    <aside class="card side" style="overflow:hidden"><div style="padding:14px 18px;font-weight:700;border-bottom:1px solid var(--line-2)">${L('القائمة', 'Queue')}</div><div id="q" style="max-height:620px;overflow-y:auto"></div></aside></div>`;

  function render() {
    const done = Object.keys(status).length, sent = Object.values(status).filter((v) => v === 'sent').length;
    $('pg').style.width = (done / Math.max(1, Q.length)) * 100 + '%';
    $('cnt').textContent = L('أُرسلت ', 'Sent ') + N(sent) + ' · ' + L('بقي ', 'Left ') + N(Q.length - done);
    $('q').innerHTML = Q.map((r, i) => { const st = status[r.digits]; return `<button data-i="${i}" style="display:flex;align-items:center;gap:10px;width:100%;border:0;border-bottom:1px solid var(--line-2);padding:10px 18px;background:${i === idx ? 'var(--brand-bg)' : 'transparent'};color:${st ? 'var(--faint)' : 'var(--ink)'};font-weight:${i === idx ? 600 : 400};cursor:pointer;text-align:start">
      <span style="width:24px;height:24px;border-radius:50%;display:grid;place-items:center;flex:none;font-size:11px;background:${st === 'sent' ? 'var(--brand)' : i === idx ? 'var(--gold)' : 'var(--soft)'};color:${st === 'sent' || i === idx ? '#fff' : 'var(--muted)'}">${st === 'sent' ? icon('check', 12, 3) : st === 'skip' ? '–' : N(i + 1)}</span><span style="flex:1">${esc(nameOf(r) || r.phone)}</span><span style="font-size:11.5px">${st === 'sent' ? L('أُرسلت', 'Sent') : st === 'skip' ? L('تخطّيت', 'Skipped') : st === 'opt' ? L('لا تراسله', 'Opted out') : ''}</span></button>`; }).join('');
    $('q').querySelectorAll('[data-i]').forEach((b) => b.onclick = () => { idx = +b.dataset.i; opened = false; render(); });
    const r = Q[idx];
    if (!r) { $('stage').innerHTML = `<div class="empty center" style="border:0"><div class="ic" style="background:var(--brand);color:#fff">${icon('check', 22, 2.4)}</div><b>${L('انتهت القائمة', 'Queue finished')}</b><span>${N(sent)} ${L('رسالة أُرسلت', 'messages sent')}</span><a class="btn primary" href="${camp ? 'campaigns.html' : 'customers.html'}">${L('رجوع', 'Back')}</a></div>`; return; }
    $('stage').innerHTML = `
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">${avatar(r, 'lg')}<div style="flex:1;min-width:180px"><b style="font-size:18px">${esc(nameOf(r) || L('بلا اسم', 'No name'))}</b><div class="sub" style="display:flex;gap:6px;align-items:center">${flagImg(r.country)} ${esc(r.countryName || '')} · <span class="ltr">${esc(r.phone)}</span></div></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${r.tag ? tagPill(r.tag) : ''}${r.lastAt ? `<span class="tag">${L('آخر تواصل ', 'Last contact ')}${rel(r.lastAt)}</span>` : ''}${r.lastContactedAt ? `<span class="tag">${L('راسلناه ', 'Messaged ')}${rel(toSec(r.lastContactedAt))}</span>` : ''}</div></div>
      ${r.notes ? `<div class="sub" style="background:var(--soft-2);border-radius:12px;padding:8px 12px">📝 ${esc(r.notes)}</div>` : ''}
      <div class="field"><span>${L('القالب', 'Template')}</span><div style="display:flex;gap:8px;flex-wrap:wrap">${T.map((t) => `<button class="chip ${t.id === tid ? 'on' : ''}" data-t="${t.id}" style="${t.id === tid ? 'border-color:var(--brand);background:var(--brand-bg)' : ''}"><small>${esc(t.cat)}</small>${esc(t.title)}</button>`).join('')}</div></div>
      <div class="chat" style="padding:16px"><textarea id="msg" style="background:var(--wa-me);border:0;border-radius:14px;border-start-end-radius:4px;min-height:170px;font-size:14.5px;margin-inline-start:40px;width:auto">${esc(fillTemplate(tpl().body, r, s))}</textarea><div class="sub" style="text-align:end;font-size:12px">${L('يمكنك تعديل الرسالة قبل الإرسال', 'You can edit the message before sending')}</div></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn wa lg" id="open" style="flex:1 1 240px">${icon('chat')}${L('افتح في واتساب ويب', 'Open in WhatsApp Web')}</button>
        <button class="btn primary lg" id="sent" ${opened ? '' : 'disabled'}>${L('أُرسلت، التالي', 'Sent, next')}</button>
        <button class="btn line lg" id="skip">${L('تخطَّ', 'Skip')}</button>
        <button class="btn danger-soft" id="opt">${L('لا تراسله مجددًا', 'Don’t message again')}</button></div>
      <div style="display:flex;gap:10px;background:var(--gold-bg);color:var(--gold-ink);border-radius:14px;padding:12px 14px;font-size:13px;line-height:1.7">${icon('info')}<span>${L('يُفتح تبويب واتساب ويب والرسالة مكتوبة. اضغط إرسال هناك، ثم ارجع إلى هنا واضغط «أُرسلت». الإرسال يدوي رسالةً رسالة، وهذا الأسلم لحسابك.', 'WhatsApp Web opens with the message typed. Press send there, then come back and press “Sent”. Sending one by one by hand keeps your account safe.')}</span></div>`;
    $('stage').querySelectorAll('[data-t]').forEach((b) => b.onclick = () => { tid = b.dataset.t; render(); });
    $('open').onclick = () => { WaselAPI.Sync.openChat(r.digits, $('msg').value); opened = true; $('sent').disabled = false; };
    $('sent').onclick = async () => { await api('/api/records', { digits: [r.digits], logContact: tpl().title || L('رسالة', 'Message') }); if (camp) await api('/api/campaigns/mark', { id: camp.id, digits: [r.digits], status: 'sent' }); status[r.digits] = 'sent'; next(); };
    $('skip').onclick = async () => { if (camp) await api('/api/campaigns/mark', { id: camp.id, digits: [r.digits], status: 'skip' }); status[r.digits] = 'skip'; next(); };
    $('opt').onclick = async () => { await api('/api/records', { digits: [r.digits], optOut: true }); if (camp) await api('/api/campaigns/mark', { id: camp.id, digits: [r.digits], status: 'skip' }); status[r.digits] = 'opt'; toast(L('لن يظهر في المراسلة مجددًا', 'Won’t appear in messaging again')); next(); };
  }
  function next() { opened = false; idx++; while (Q[idx] && status[Q[idx].digits]) idx++; render(); }
  if (!T.length) toast(L('لا توجد قوالب. أضف قالبًا من صفحة القوالب.', 'No templates. Add one on the Templates page.'));
  render();
})();
