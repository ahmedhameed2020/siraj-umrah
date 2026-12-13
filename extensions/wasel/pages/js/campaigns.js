// الحملات: مراسلة مجموعة على أيام، بعدد معقول كل يوم، ومتابعة النتائج
(async () => {
  const { s } = await boot('campaigns');
  let D = await api('/api/data');
  const byD = () => new Map(D.records.map((r) => [r.digits, r]));
  const todayIdx = (c) => WaselStore.dayIndex(c);
  const goalOf = (c) => c.goalTag || s.goalTag;

  function stats(c) {
    const m = byD(), today = todayIdx(c);
    const sent = c.items.filter((i) => i.status === 'sent');
    const replied = sent.filter((i) => { const r = m.get(i.d); return r && r.mstats && r.mstats.lastInAt && r.mstats.lastInAt > toSec(i.at); });
    const goal = goalOf(c);
    const won = c.items.filter((i) => { const r = m.get(i.d); return goal && r && r.tag === goal && i.tagAtStart !== goal; });
    const todayList = c.items.filter((i) => i.status === 'pending' && i.day <= today);
    const days = Math.max(...c.items.map((i) => i.day), 0) + 1;
    return { sent: sent.length, replied: replied.length, won: won.length, todayList, days, today, done: c.items.filter((i) => i.status !== 'pending').length };
  }

  function render() {
    const list = D.campaigns.filter((c) => !c.archived);
    $('app').innerHTML = `
    <div class="head a-up"><div><h1 class="title">${L('الحملات', 'Campaigns')}</h1><div class="sub">${L('راسل مجموعة من عملائك على أيام، بعدد آمن كل يوم، وتابع من ردّ ومن تحوّل.', 'Message a group over several days, a safe number per day, and track replies and wins.')}</div></div><button class="btn primary" id="newBtn">${icon('plus', 16)}${L('حملة جديدة', 'New campaign')}</button></div>
    <div id="newBox"></div>
    ${list.length ? `<div class="grid g2">${list.map((c, k) => { const x = stats(c), tpl = D.templates.find((t) => t.id === c.templateId);
      return `<section class="card pad a-up" style="display:flex;flex-direction:column;gap:14px;animation-delay:${k * 0.05}s">
        <div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1"><h2 class="h" style="font-size:17px">${esc(c.name)}</h2><div class="sub">${tpl ? '<bdi>' + esc(tpl.title) + '</bdi> · ' : ''}${N(c.perDay)} ${L('رسالة في اليوم', 'per day')} · ${L('بدأت ', 'Started ')}${dateL(c.start, { day: 'numeric', month: 'long' })}</div></div>
          <button class="ib" data-menu="${c.id}" aria-label="${L('خيارات', 'Options')}">⋯</button></div>
        <div><div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px"><span>${L('اليوم ', 'Day ')}${N(Math.min(x.today + 1, x.days))} ${L('من', 'of')} ${N(x.days)}</span><span class="num">${N(x.done)} / ${N(c.items.length)}</span></div><div class="progress"><div style="width:${(x.done / Math.max(1, c.items.length)) * 100}%"></div></div></div>
        <div class="grid g3" style="gap:8px"><div class="kpi" style="padding:10px 12px"><span>${L('أُرسلت', 'Sent')}</span><b class="num">${N(x.sent)}</b></div><div class="kpi" style="padding:10px 12px"><span>${L('ردّوا', 'Replied')}</span><b class="num">${N(x.replied)}<small class="sub" style="font-size:12px;font-weight:500"> ${x.sent ? N(Math.round((x.replied / x.sent) * 100)) + L('٪', '%') : ''}</small></b></div><div class="kpi" style="padding:10px 12px"><span>${goalOf(c) ? esc(goalOf(c)) : L('نجاح', 'Won')}</span><b class="num">${N(x.won)}</b></div></div>
        <div style="display:flex;gap:4px;align-items:flex-end;height:46px" title="${L('خطة الأيام', 'Daily plan')}">${Array.from({ length: Math.min(x.days, 30) }, (_, d) => { const its = c.items.filter((i) => i.day === d), dn = its.filter((i) => i.status !== 'pending').length; return `<div style="flex:1;height:${Math.max(18, (its.length / c.perDay) * 100)}%;border-radius:4px;background:${d < x.today ? (dn === its.length ? 'var(--brand)' : 'var(--gold)') : d === x.today ? 'var(--warn)' : 'var(--soft)'}" title="${L('اليوم ', 'Day ')}${N(d + 1)}: ${N(dn)}/${N(its.length)}"></div>`; }).join('')}</div>
        ${x.todayList.length ? `<button class="btn primary" data-go="${c.id}">${icon('chat', 16)}${L('رسائل اليوم', 'Today’s messages')} (${N(x.todayList.length)})</button>` : x.done === c.items.length ? `<div class="sub" style="display:flex;gap:6px;align-items:center;color:var(--brand-d)">${icon('check', 15, 2.6)} ${L('اكتملت الحملة', 'Campaign complete')}</div>` : `<div class="sub">${L('أنجزت رسائل اليوم. نكمل غدًا.', 'Today is done. More tomorrow.')}</div>`}
      </section>`; }).join('')}</div>`
    : `<div class="empty a-up" style="padding:34px"><div class="ic">${icon('chat', 20)}</div><b>${L('لا توجد حملات بعد', 'No campaigns yet')}</b><span>${L('مثال: راسل كل من «استفسر» ولم يحجز، ٣٠ عميلًا في اليوم، بقالب «متابعة استفسار».', 'Example: message everyone who asked but didn’t book, 30 a day, with the follow-up template.')}</span></div>`}`;
    $('newBtn').onclick = () => openNew(null);
    document.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => { const c = D.campaigns.find((x) => x.id === b.dataset.go); const x = stats(c); sessionStorage.setItem('wasel_pick', JSON.stringify({ digits: x.todayList.map((i) => i.d), title: c.name + ' · ' + L('اليوم ', 'Day ') + N(x.today + 1), campaignId: c.id })); location.href = 'send.html'; });
    document.querySelectorAll('[data-menu]').forEach((b) => b.onclick = async () => {
      const c = D.campaigns.find((x) => x.id === b.dataset.menu);
      const v = prompt(L('اكتب عددًا جديدًا للرسائل في اليوم، أو «أرشفة»، أو «حذف»:', 'Type a new number per day, or “archive”, or “delete”:'), c.perDay);
      if (!v) return;
      if (/^\d+$/.test(v.trim())) await api('/api/campaigns/update', { id: c.id, perDay: +v });
      else if (/أرشف|archive/i.test(v)) await api('/api/campaigns/update', { id: c.id, archived: true });
      else if (/حذف|delete/i.test(v) && confirm(L('تحذف الحملة؟', 'Delete the campaign?'))) await api('/api/campaigns/update', { id: c.id, remove: true });
      D = await api('/api/data'); render();
    });
  }

  function openNew(pick) {
    const R = D.records.filter((r) => !r.optOut);
    let tags = new Set(), excludeContacted = true, excludeWaiting = true;
    const audience = () => {
      if (pick) return pick.digits.filter((d) => R.some((r) => r.digits === d));
      return R.filter((r) => (tags.size ? tags.has(r.tag || '') : true) && (!excludeContacted || !r.lastContactedAt || Date.now() - Date.parse(r.lastContactedAt) > 14 * 864e5) && (!excludeWaiting || !awaiting(r)) && r.source === 'chat').map((r) => r.digits);
    };
    const today = WaselStore.ymd(new Date());
    $('newBox').innerHTML = `<section class="card pad a-up" style="display:flex;flex-direction:column;gap:16px;border-color:var(--brand-line)">
      <div class="ch" style="margin:0"><h2 class="h" style="font-size:18px">${L('حملة جديدة', 'New campaign')}</h2><button class="ib" id="cx">${icon('x', 15)}</button></div>
      <label class="field"><span>${L('اسم الحملة', 'Name')}</span><input id="cn" value="${esc(L('حملة ', 'Campaign ') + dateL(new Date().toISOString(), { day: 'numeric', month: 'long' }))}"></label>
      ${pick ? `<div class="sub">${L('الجمهور: ', 'Audience: ')}<b>${N(pick.digits.length)} ${L('عميلًا اخترتهم', 'customers you selected')}</b></div>` : `<div class="field"><span>${L('من تراسل؟', 'Who to message?')}</span><div style="display:flex;gap:6px;flex-wrap:wrap" id="ctags">${[...s.categories.map((c) => [c.name, c.color]), ['', '#BDB8AC']].map(([n, c]) => `<button class="chip" data-tg="${esc(n)}"><i style="background:${c}"></i>${n ? esc(n) : L('بلا تصنيف', 'No label')}</button>`).join('')}</div>
        <label style="display:flex;gap:8px;align-items:center;font-size:13px"><input type="checkbox" id="exC" checked>${L('استبعد من راسلتهم في آخر أسبوعين', 'Skip anyone messaged in the last 2 weeks')}</label>
        <label style="display:flex;gap:8px;align-items:center;font-size:13px"><input type="checkbox" id="exW" checked>${L('استبعد من ينتظرون ردّك (ردّ عليهم أولًا)', 'Skip people waiting for your reply (answer them first)')}</label></div>`}
      <div class="row" style="gap:12px"><label class="field" style="flex:1 1 220px"><span>${L('القالب', 'Template')}</span><select id="ct">${D.templates.map((t) => `<option value="${t.id}">${esc(t.cat)} · ${esc(t.title)}</option>`).join('')}</select></label>
        <label class="field" style="flex:0 1 150px"><span>${L('رسائل في اليوم', 'Messages per day')}</span><input type="number" id="cp" min="1" max="500" value="30"></label>
        <label class="field" style="flex:0 1 170px"><span>${L('تبدأ يوم', 'Start date')}</span><input type="date" id="cs" value="${today}"></label>
        <label class="field" style="flex:0 1 170px"><span>${L('النجاح يعني', 'Success means')}</span><select id="cg">${s.categories.map((c) => `<option ${c.name === s.goalTag ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label></div>
      <div id="cprev" style="background:var(--brand-bg);border-radius:14px;padding:12px 14px;font-size:13.5px"></div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn primary" id="cgo">${L('أنشئ الحملة', 'Create campaign')}</button><span class="sub" style="font-size:12.5px">${L('ننصح بـ ٢٠ إلى ٤٠ رسالة يوميًا، وبالبدء بمن يعرفونك.', 'We suggest 20–40 a day, starting with people who know you.')}</span></div></section>`;
    const prev = () => { const a = audience().length, p = Math.max(1, +$('cp').value || 30), d = Math.ceil(a / p); $('cprev').innerHTML = a ? `<b class="num">${N(a)}</b> ${L('عميلًا', 'customers')} · ${N(p)} ${L('في اليوم', 'a day')} · ${L('تنتهي خلال', 'done in')} <b>${N(d)}</b> ${d === 1 ? L('يوم', 'day') : L('أيام', 'days')}` : L('اختر تصنيفًا واحدًا على الأقل', 'Pick at least one label'); };
    if ($('ctags')) $('ctags').onclick = (e) => { const b = e.target.closest('[data-tg]'); if (!b) return; const v = b.dataset.tg; tags.has(v) ? tags.delete(v) : tags.add(v); b.classList.toggle('on', tags.has(v)); prev(); };
    if ($('exC')) $('exC').onchange = (e) => { excludeContacted = e.target.checked; prev(); };
    if ($('exW')) $('exW').onchange = (e) => { excludeWaiting = e.target.checked; prev(); };
    $('cp').oninput = prev; $('cx').onclick = () => { $('newBox').innerHTML = ''; sessionStorage.removeItem('wasel_pick'); };
    $('cgo').onclick = async () => {
      const digits = audience(); if (!digits.length) return toast(L('لا يوجد عملاء في هذا الاختيار', 'No customers in this selection'));
      await api('/api/campaigns', { name: $('cn').value.trim() || L('حملة', 'Campaign'), digits, templateId: $('ct').value, perDay: +$('cp').value, start: $('cs').value, goalTag: $('cg').value });
      sessionStorage.removeItem('wasel_pick'); toast(L('أُنشئت الحملة', 'Campaign created'));
      D = await api('/api/data'); render();
    };
    prev(); $('newBox').scrollIntoView({ behavior: 'smooth' });
  }

  render();
  if (location.hash === '#new') { const pick = JSON.parse(sessionStorage.getItem('wasel_pick') || 'null'); openNew(pick); }
})();
