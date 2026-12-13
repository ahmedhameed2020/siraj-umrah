// العملاء: قائمة أو لوحة مراحل + ملف العميل + تذكيرات المتابعة
(async () => {
  const { s } = await boot('customers');
  const D = await api('/api/data');
  const R = D.records, now = nowSec(), cats = s.categories;
  const regions = new Intl.DisplayNames([I18N.locale], { type: 'region' });
  const F = { chip: 'all', q: '', country: '', sort: 'last' };
  let view = [], page = 0, mode = 'list', cur = null, boardLimit = {};
  const PER = 40, selected = new Set();

  // روابط من الصفحات الأخرى: #waiting, #due, #new, #tag=…, #country=…, #open=…
  const hash = decodeURIComponent(location.hash.slice(1));
  if (['waiting', 'due', 'new', 'sug'].includes(hash)) F.chip = hash;
  if (hash.startsWith('tag=')) F.chip = 'tag:' + hash.slice(4);
  if (hash.startsWith('country=')) F.country = hash.slice(8);

  if (!R.length) { $('app').innerHTML = `<div class="empty center" style="padding:50px"><b>${L('لا يوجد عملاء بعد', 'No customers yet')}</b><span>${L('اسحب الأرقام من واتساب أولًا.', 'Import from WhatsApp first.')}</span><a class="btn primary" href="connect.html">${L('ابدأ السحب', 'Start import')}</a></div>`; return; }

  const count = (fn) => R.filter(fn).length;
  const chipsDef = () => [
    ['all', L('الكل', 'All'), R.length, 'var(--ink)'],
    ['waiting', L('بانتظار ردّك', 'Waiting'), count(awaiting), 'var(--warn)'],
    ['due', L('متابعات اليوم', 'Due today'), count(isDue), 'var(--info)'],
    ['new', L('جديد', 'New'), count((r) => r.isNew), 'var(--gold)'],
    ['sug', L('عليه اقتراح', 'Suggested'), count((r) => !r.tag && r.suggested && r.suggested.tag), 'var(--gold)'],
    ...cats.map((c) => ['tag:' + c.name, c.name, count((r) => r.tag === c.name), c.color]),
    ['tag:', L('بلا تصنيف', 'No label'), count((r) => !r.tag), '#BDB8AC'],
  ].filter((c) => c[2] || c[0] === 'all' || c[0] === F.chip);

  $('app').innerHTML = `
  <div class="head a-up"><div><h1 class="title">${L('العملاء', 'Customers')}</h1><div class="sub" id="cnt"></div></div>
    <div class="seg" id="modeSeg"><button data-m="list" class="on">${L('قائمة', 'List')}</button><button data-m="board">${L('لوحة المراحل', 'Pipeline')}</button></div>
    <button class="btn line" data-act="print">${icon('print', 16)}${L('طباعة', 'Print')}</button>
    <button class="btn xl" id="xl">${icon('excel', 16)}${L('تصدير Excel', 'Export Excel')}</button>
    <button class="btn line" id="more" title="${L('صيغ أخرى', 'More formats')}">⋯</button></div>
  <div class="a-up" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;animation-delay:.05s">
    <label class="search" style="flex:1 1 240px">${icon('search', 16)}<input id="q" placeholder="${L('ابحث باسم أو رقم أو ملاحظة', 'Search name, number or note')}"></label>
    <select id="country" style="width:auto;max-width:180px"><option value="">${L('كل الدول', 'All countries')}</option></select>
    <select id="sort" style="width:auto"><option value="last">${L('الأحدث تواصلًا', 'Most recent')}</option><option value="name">${L('بالاسم', 'By name')}</option><option value="wait">${L('الأطول انتظارًا', 'Longest waiting')}</option><option value="due">${L('موعد المتابعة', 'Follow-up date')}</option></select>
  </div>
  <div id="chips" class="a-up" style="display:flex;gap:8px;flex-wrap:wrap;animation-delay:.08s"></div>
  <section class="card a-up" style="overflow:hidden;animation-delay:.1s">
    <div id="bulk" hidden style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 16px;background:var(--brand-bg);font-size:13px">
      <b id="selN"></b>
      <select id="bulkTag" style="width:auto;padding:6px 9px;font-size:12.5px"></select>
      <button class="btn primary sm" id="bulkApply">${L('صنِّف', 'Label')}</button>
      <button class="btn line sm" id="bulkFollow">${icon('bell', 14)}${L('ذكّرني غدًا', 'Remind tomorrow')}</button>
      <button class="btn line sm" data-act="queue">${L('راسِلهم', 'Message them')}</button>
      <button class="btn line sm" data-act="campaign">${L('حملة', 'Campaign')}</button>
      <button class="btn line sm" id="bulkAccept">${L('اعتمد الاقتراحات', 'Accept suggestions')}</button>
      <button class="btn ghost sm" id="bulkAll">${L('حدّد كل النتائج', 'Select all results')}</button>
      <button class="btn ghost sm" id="bulkClear">${L('إلغاء', 'Clear')}</button>
    </div>
    <div id="area"></div>
  </section>
  <div class="modal" id="fmtModal"><h2 class="h">${L('تصدير بصيغة أخرى', 'Export another format')}</h2>
    <button class="btn line block" data-fmt="csv">CSV — ${L('لأي نظام أو CRM', 'for any system or CRM')}</button>
    <button class="btn line block" data-fmt="vcf">vCard — ${L('جهات اتصال للجوال', 'phone contacts')}</button>
    <button class="btn ghost" id="fmtClose">${L('إغلاق', 'Close')}</button></div>`;

  const ccs = [...new Set(R.map((r) => r.country).filter(Boolean))].sort((a, b) => (regions.of(a) || a).localeCompare(regions.of(b) || b, I18N.locale));
  $('country').innerHTML += ccs.map((c) => `<option value="${c}" ${F.country === c ? 'selected' : ''}>${esc(regions.of(c) || c)}</option>`).join('');
  $('bulkTag').innerHTML = `<option value="">— ${L('تصنيف', 'Label')} —</option>` + cats.map((c) => `<option>${esc(c.name)}</option>`).join('') + `<option value="__clear">${L('مسح التصنيف', 'Remove label')}</option>`;
  document.body.insertAdjacentHTML('beforeend', '<div class="scrim" id="scrim"></div><aside class="drawer" id="drawer" aria-label="customer"></aside>');

  function renderChips() {
    $('chips').innerHTML = chipsDef().map(([id, name, n, c]) => `<button class="chip ${F.chip === id ? 'on' : ''}" data-c="${esc(id)}"><i style="background:${c}"></i>${esc(name)}<small class="num">${N(n)}</small></button>`).join('');
  }
  function apply() {
    const q = F.q.toLowerCase().replace(/[\s+\-()]/g, '');
    view = R.filter((r) => {
      const c = F.chip;
      if (c === 'waiting' && !awaiting(r)) return false;
      if (c === 'due' && !isDue(r)) return false;
      if (c === 'new' && !r.isNew) return false;
      if (c === 'sug' && !(!r.tag && r.suggested && r.suggested.tag)) return false;
      if (c.startsWith('tag:') && (r.tag || '') !== c.slice(4)) return false;
      if (F.country && r.country !== F.country) return false;
      if (q) { const h = (nameOf(r) + ' ' + r.pushname + ' ' + (r.notes || '')).toLowerCase().replace(/\s/g, '') + r.digits; if (!h.includes(q)) return false; }
      return true;
    });
    const so = F.sort;
    if (so === 'name') view.sort((a, b) => (nameOf(a) || 'ي').localeCompare(nameOf(b) || 'ي', I18N.locale));
    else if (so === 'wait') view.sort((a, b) => ((awaiting(a) || {}).since || 9e12) - ((awaiting(b) || {}).since || 9e12));
    else if (so === 'due') view.sort((a, b) => (due(a) ? Date.parse(due(a).at) : 9e15) - (due(b) ? Date.parse(due(b).at) : 9e15));
    else view.sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
    page = 0; boardLimit = {};
    $('cnt').textContent = N(view.length) + ' ' + L('من', 'of') + ' ' + N(R.length) + ' · ' + N(count((r) => r.tag)) + ' ' + L('مصنّف', 'labelled');
    renderChips(); render();
  }
  const render = () => (mode === 'list' ? renderList() : renderBoard());

  const whenCell = (r) => {
    const a = awaiting(r), f = due(r);
    return `<div class="sub" style="font-size:12.5px">${r.source === 'group' ? L('من مجموعة', 'From a group') : rel(r.lastAt)}</div>${a ? `<span style="font-size:11.5px;font-weight:600;color:var(--warn-ink)">${L('بانتظار ردّك', 'Waiting')}</span>` : ''}${f ? `<div style="font-size:11.5px;font-weight:600;color:${isDue(r) ? 'var(--info-ink)' : 'var(--muted)'}">${icon('bell', 11)} ${dateL(f.at, { day: 'numeric', month: 'short' })}</div>` : ''}`;
  };
  function renderList() {
    const st = page * PER, list = view.slice(st, st + PER), pages = Math.max(1, Math.ceil(view.length / PER));
    $('area').innerHTML = `<div class="scroll-x"><table class="table"><thead><tr><th style="width:36px"><input type="checkbox" id="selAll" aria-label="${L('تحديد الصفحة', 'Select page')}"></th><th>${L('العميل', 'Customer')}</th><th>${L('الرقم', 'Number')}</th><th>${L('التصنيف', 'Label')}</th><th>${L('آخر تواصل', 'Last contact')}</th></tr></thead><tbody>
      ${list.map((r) => `<tr data-d="${r.digits}" class="${selected.has(r.digits) ? 'sel' : ''} ${r.optOut ? 'opt' : ''}">
        <td><input type="checkbox" class="ck" data-d="${r.digits}" ${selected.has(r.digits) ? 'checked' : ''} aria-label="${L('تحديد', 'Select')}"></td>
        <td><div class="person">${avatar(r)}<div style="min-width:0"><b>${esc(nameOf(r) || L('بلا اسم', 'No name'))} ${flagImg(r.country)} ${r.isNew ? `<span class="tag" style="--c:var(--gold);font-size:10.5px">${L('جديد', 'New')}</span>` : ''}</b><small>${esc(r.notes || (r.groups && r.groups.length && r.source === 'group' ? r.groups[0] : r.countryName || ''))}</small></div></div></td>
        <td class="ltr sub" style="white-space:nowrap">${esc(r.phone)}</td>
        <td>${r.tag ? tagPill(r.tag) : r.suggested && r.suggested.tag ? `<button class="chip" data-acc="${r.digits}" style="padding:2px 9px;font-size:11.5px;border-style:dashed;border-color:var(--gold)">✨ ${esc(r.suggested.tag)}</button>` : tagPill('')}</td>
        <td style="white-space:nowrap">${whenCell(r)}</td></tr>`).join('') || `<tr><td colspan="5"><div class="empty center" style="border:0"><b>${L('لا توجد نتائج', 'No results')}</b><span>${L('جرّب كلمة أخرى أو فلترًا آخر.', 'Try another word or filter.')}</span></div></td></tr>`}
      </tbody></table></div>
      <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-top:1px solid var(--line-2)" class="sub"><span>${view.length ? N(st + 1) + '–' + N(Math.min(st + PER, view.length)) + ' ' + L('من', 'of') + ' ' + N(view.length) : ''}</span>
      <div style="display:flex;gap:6px"><button class="btn line sm" id="prev" ${page ? '' : 'disabled'}>${L('السابق', 'Previous')}</button><button class="btn line sm" id="next" ${page < pages - 1 ? '' : 'disabled'}>${L('التالي', 'Next')}</button></div></div>`;
    $('selAll').checked = list.length && list.every((r) => selected.has(r.digits));
    $('selAll').onchange = (e) => { list.forEach((r) => e.target.checked ? selected.add(r.digits) : selected.delete(r.digits)); renderList(); bulkUI(); };
    $('prev').onclick = () => { page--; renderList(); };
    $('next').onclick = () => { page++; renderList(); };
  }
  function renderBoard() {
    const cols = [...cats.map((c) => [c.name, c.name, c.color]), ['', L('بلا تصنيف', 'No label'), '#BDB8AC']];
    $('area').innerHTML = `<div style="display:flex;gap:12px;overflow-x:auto;padding:14px;align-items:flex-start">${cols.map(([k, n, c]) => {
      const items = view.filter((r) => (r.tag || '') === k), lim = boardLimit[k] || 30;
      return `<div class="col" data-k="${esc(k)}" style="flex:0 0 230px;background:var(--soft-2);border-radius:18px;padding:10px;border:2px dashed transparent;max-height:680px;display:flex;flex-direction:column">
        <div style="display:flex;align-items:center;gap:8px;padding:2px 4px 10px"><i style="width:10px;height:10px;border-radius:50%;background:${c}"></i><b style="font-size:14px">${esc(n)}</b><span class="num sub" style="margin-inline-start:auto;background:var(--surface);border-radius:99px;padding:0 8px">${N(items.length)}</span></div>
        <div style="overflow-y:auto;display:grid;gap:8px">${items.slice(0, lim).map((r) => `<div class="kc" draggable="true" data-d="${r.digits}" style="background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px;cursor:grab">
          <div class="person">${avatar(r)}<div style="min-width:0"><b style="font-size:13px">${esc(nameOf(r) || r.phone)}</b><small class="ltr">${esc(r.phone)}</small></div></div>
          <div style="display:flex;justify-content:space-between;margin-top:6px;font-size:11.5px"><span>${awaiting(r) ? `<span style="color:var(--warn-ink);font-weight:600">${L('بانتظار ردّك', 'Waiting')}</span>` : due(r) ? `<span style="color:var(--info-ink);font-weight:600">${icon('bell', 11)} ${dateL(due(r).at, { day: 'numeric', month: 'short' })}</span>` : ''}</span><span class="sub">${rel(r.lastAt)}</span></div></div>`).join('')}</div>
        ${items.length > lim ? `<button class="btn ghost sm" data-more="${esc(k)}">+ ${N(items.length - lim)}</button>` : ''}</div>`;
    }).join('')}</div>`;
    $('area').querySelectorAll('.kc').forEach((k) => { k.ondragstart = (e) => e.dataTransfer.setData('text/plain', k.dataset.d); k.onclick = () => openDrawer(k.dataset.d); });
    $('area').querySelectorAll('.col').forEach((col) => {
      col.ondragover = (e) => { e.preventDefault(); col.style.borderColor = 'var(--brand)'; };
      col.ondragleave = () => { col.style.borderColor = 'transparent'; };
      col.ondrop = async (e) => { e.preventDefault(); col.style.borderColor = 'transparent'; const d = e.dataTransfer.getData('text/plain'); const ds = selected.has(d) ? [...selected] : [d]; await patch(ds, { tag: col.dataset.k }); toast(col.dataset.k ? L('نُقل إلى ', 'Moved to ') + col.dataset.k : L('أزيل التصنيف', 'Label removed')); apply(); };
    });
    $('area').querySelectorAll('[data-more]').forEach((b) => b.onclick = () => { boardLimit[b.dataset.more] = (boardLimit[b.dataset.more] || 30) + 60; renderBoard(); });
  }

  async function patch(digits, body) {
    await api('/api/records', { digits, ...body });
    const set = new Set(digits);
    for (const r of R) if (set.has(r.digits)) {
      if ('tag' in body) r.tag = body.tag;
      if ('notes' in body) r.notes = body.notes;
      if ('optOut' in body) r.optOut = body.optOut;
      if (body.acceptSuggestion && !r.tag && r.suggested) r.tag = r.suggested.tag;
      if (body.followUp === null) r.followUp = null;
      else if (body.followUp) r.followUp = { ...body.followUp, done: false };
      if (body.followDone && r.followUp) r.followUp.done = true;
    }
    if ('followUp' in body || body.followDone) chrome.runtime.sendMessage({ type: 'wasel:refresh-badge' }).catch(() => {});
  }
  const bulkUI = () => { $('bulk').hidden = !selected.size; $('selN').textContent = L('محدّد ', 'Selected ') + N(selected.size); };
  const plusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(10, 0, 0, 0); return d.toISOString(); };

  // ---------- ملف العميل ----------
  async function openDrawer(d) {
    cur = R.find((x) => x.digits === d); if (!cur) return;
    const r = cur, f = due(r);
    const tl = [];
    for (const l of r.tagLog || []) tl.push([toSec(l.at), l.to ? L('صُنّف: ', 'Labelled: ') + l.to : L('أزيل التصنيف', 'Label removed')]);
    for (const l of r.log || []) tl.push([toSec(l.at), L('راسلناه: ', 'Messaged: ') + l.template]);
    if (r.followUp && r.followUp.done) tl.push([toSec(r.followUp.doneAt), L('تمت المتابعة', 'Followed up')]);
    if (r.lastAt) tl.push([r.lastAt, L('آخر رسالة في المحادثة', 'Last message in chat')]);
    if (r.firstSeenAt) tl.push([toSec(r.firstSeenAt), L('دخل واصل', 'Added to Wasel')]);
    tl.sort((a, b) => b[0] - a[0]);
    $('drawer').innerHTML = `
      <div style="padding:22px 22px 16px;border-bottom:1px solid var(--line-2);position:relative">
        <button class="ib" id="dx" style="position:absolute;top:14px;inset-inline-end:14px" aria-label="${L('إغلاق', 'Close')}">${icon('x', 16)}</button>
        <div style="display:flex;align-items:center;gap:12px">${avatar(r, 'lg')}<div><b style="font-size:19px">${esc(nameOf(r) || L('بلا اسم', 'No name'))}</b>
          <div class="sub" style="display:flex;gap:6px;align-items:center">${flagImg(r.country)} ${esc(r.countryName || '')} · <span class="ltr">${esc(r.phone)}</span></div></div></div>
        <div class="grid g4" style="gap:8px;margin-top:14px">
          <button class="btn" id="dwa" style="flex-direction:column;gap:3px;padding:9px 4px;font-size:12px;background:var(--ok-bg);color:var(--ok-ink)">${icon('chat')}${L('واتساب', 'WhatsApp')}</button>
          <a class="btn" href="tel:${esc(r.e164)}" style="flex-direction:column;gap:3px;padding:9px 4px;font-size:12px">${icon('phone')}${L('اتصال', 'Call')}</a>
          <button class="btn" id="dtpl" style="flex-direction:column;gap:3px;padding:9px 4px;font-size:12px">${icon('tpl')}${L('بقالب', 'Template')}</button>
          <button class="btn" id="dcp" style="flex-direction:column;gap:3px;padding:9px 4px;font-size:12px">${icon('copy')}${L('نسخ الرقم', 'Copy')}</button></div>
      </div>
      <div style="padding:16px 22px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:16px">
        <div><div class="eyebrow" style="font-weight:600;margin-bottom:8px">${icon('bell', 13)} ${L('المتابعة', 'Follow-up')}</div>
          ${f ? `<div style="display:flex;align-items:center;gap:10px;background:${isDue(r) ? 'var(--info-bg)' : 'var(--soft-2)'};border-radius:14px;padding:10px 12px;flex-wrap:wrap"><div style="flex:1"><b>${dateL(f.at, { weekday: 'long', day: 'numeric', month: 'long' })}</b>${f.note ? `<div class="sub">${esc(f.note)}</div>` : ''}</div><button class="btn primary sm" id="fdone">${L('تمت', 'Done')}</button><button class="btn ghost sm" id="fdel">${L('إلغاء', 'Remove')}</button></div>`
          : `<div style="display:flex;gap:6px;flex-wrap:wrap">${[[1, L('غدًا', 'Tomorrow')], [3, L('بعد ٣ أيام', 'In 3 days')], [7, L('بعد أسبوع', 'In a week')], [30, L('بعد شهر', 'In a month')]].map(([n, t]) => `<button class="chip" data-fu="${n}">${t}</button>`).join('')}<input type="date" id="fdate" style="width:auto;padding:5px 9px;font-size:12.5px;border-radius:99px"></div>
            <input id="fnote" placeholder="${L('ملاحظة للتذكير (اختياري)', 'Reminder note (optional)')}" style="margin-top:8px;font-size:13px;padding:8px 10px">`}</div>
        <div><div class="eyebrow" style="font-weight:600;margin-bottom:8px">${L('التصنيف', 'Label')}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">${cats.map((c) => `<button class="chip" data-t="${esc(c.name)}" style="${r.tag === c.name ? `background:${c.color};border-color:${c.color};color:#fff` : ''}"><i style="background:${r.tag === c.name ? '#fff' : c.color}"></i>${esc(c.name)}</button>`).join('')}</div>
          ${!r.tag && r.suggested && r.suggested.tag ? `<div class="sub" style="margin-top:8px">✨ ${L('مقترح', 'Suggested')}: <b>${esc(r.suggested.tag)}</b> — ${L('لأن المحادثة فيها', 'because the chat mentions')}: ${esc((r.suggested.words || []).join('، '))}</div>` : ''}</div>
        ${r.mstats ? `<div class="grid g3" style="gap:8px"><div class="kpi" style="padding:8px 10px"><span>${L('منه / منّا', 'Them / us')}</span><b class="num" style="font-size:15px">${N(r.mstats.inCount)} / ${N(r.mstats.outCount)}</b></div><div class="kpi" style="padding:8px 10px"><span>${L('سرعة ردّنا', 'Our reply time')}</span><b style="font-size:15px">${r.mstats.replyMedianMin == null ? '—' : r.mstats.replyMedianMin < 60 ? N(r.mstats.replyMedianMin) + L(' د', ' min') : N(Math.round(r.mstats.replyMedianMin / 60)) + L(' س', ' h')}</b></div><div class="kpi" style="padding:8px 10px"><span>${L('أول رسالة', 'First message')}</span><b style="font-size:15px">${r.mstats.firstAt ? dateL(r.mstats.firstAt, { month: 'short', year: 'numeric' }) : '—'}</b></div></div>` : ''}
        <div id="chatWrap" hidden><div class="eyebrow" style="font-weight:600;margin-bottom:8px" id="chatH"></div><div class="chat" id="chat" style="max-height:360px;overflow-y:auto"></div></div>
        <label class="field"><span>${L('ملاحظات', 'Notes')}</span><textarea id="dn" style="min-height:70px" placeholder="${L('اكتب أي شيء عن العميل… يُحفظ تلقائيًا', 'Anything about this customer… saved automatically')}">${esc(r.notes || '')}</textarea></label>
        ${r.groups && r.groups.length ? `<div><div class="eyebrow" style="font-weight:600;margin-bottom:6px">${L('المجموعات', 'Groups')}</div><div style="display:flex;gap:6px;flex-wrap:wrap">${r.groups.map((g) => `<span class="tag">${esc(g)}</span>`).join('')}</div></div>` : ''}
        <div><div class="eyebrow" style="font-weight:600;margin-bottom:8px">${L('السجل', 'History')}</div>
          <div style="display:flex;flex-direction:column;gap:9px;border-inline-start:2px solid var(--line);padding-inline-start:14px">${tl.slice(0, 12).map(([at, t]) => `<div style="font-size:13px">${esc(t)}<div class="sub" style="font-size:11.5px">${dateL(at)} · ${rel(at)}</div></div>`).join('')}</div></div>
        <button class="btn ${r.optOut ? 'line' : 'danger-soft'} sm" id="dopt" style="align-self:flex-start">${r.optOut ? L('أعده إلى قوائم المراسلة', 'Allow messages again') : L('لا تراسله مجددًا', 'Do not message again')}</button>
      </div>`;
    $('drawer').classList.add('on'); $('scrim').classList.add('on');
    $('dx').onclick = closeDrawer;
    $('dwa').onclick = () => WaselAPI.Sync.openChat(r.digits);
    $('dtpl').onclick = () => { sessionStorage.setItem('wasel_pick', JSON.stringify({ digits: [r.digits], title: nameOf(r) || r.phone })); location.href = 'send.html'; };
    $('dcp').onclick = async () => { await navigator.clipboard.writeText(r.e164); toast(L('نُسخ ', 'Copied ') + r.e164); };
    $('drawer').querySelectorAll('[data-t]').forEach((b) => b.onclick = async () => { const v = r.tag === b.dataset.t ? '' : b.dataset.t; await patch([r.digits], { tag: v }); r.tagLog = (r.tagLog || []).concat({ at: new Date().toISOString(), to: v }); apply(); openDrawer(r.digits); });
    $('drawer').querySelectorAll('[data-fu]').forEach((b) => b.onclick = () => setFollow(plusDays(+b.dataset.fu)));
    if ($('fdate')) $('fdate').onchange = (e) => { if (e.target.value) setFollow(new Date(e.target.value + 'T10:00:00').toISOString()); };
    if ($('fdone')) $('fdone').onclick = async () => { await patch([r.digits], { followDone: true }); r.followUp.doneAt = new Date().toISOString(); toast(L('أحسنت! تمت المتابعة', 'Nice! Followed up')); apply(); openDrawer(r.digits); };
    if ($('fdel')) $('fdel').onclick = async () => { await patch([r.digits], { followUp: null }); apply(); openDrawer(r.digits); };
    async function setFollow(at) { await patch([r.digits], { followUp: { at, note: ($('fnote') || {}).value || '' } }); toast(L('سنذكّرك ', 'We’ll remind you ') + dateL(at, { weekday: 'long', day: 'numeric', month: 'long' })); apply(); openDrawer(r.digits); }
    let nt; $('dn').oninput = (e) => { clearTimeout(nt); nt = setTimeout(() => patch([r.digits], { notes: e.target.value }).then(() => toast(L('حُفظت', 'Saved'))), 600); };
    $('dopt').onclick = async () => { await patch([r.digits], { optOut: !r.optOut }); apply(); openDrawer(r.digits); };
    const m = await api('/api/messages?d=' + r.digits + '&limit=40');
    if (m.messages.length && cur === r) {
      $('chatWrap').hidden = false; $('chatH').textContent = L('المحادثة · ', 'Conversation · ') + N(m.total) + ' ' + L('رسالة', 'messages');
      let last = '';
      $('chat').innerHTML = m.messages.map((x) => { const day = dateL(x.t, { day: 'numeric', month: 'long' }); const sep = day !== last ? `<span class="day">${day}</span>` : ''; last = day; return sep + `<div class="bb ${x.me ? 'me' : 'them'}">${x.k ? `<span class="k">${esc(x.k)}</span>${x.b ? '\n' : ''}` : ''}${esc(x.b || '')}<time>${new Date(x.t * 1000).toLocaleTimeString(I18N.locale, { hour: 'numeric', minute: '2-digit' })}</time></div>`; }).join('') + (awaiting(r) ? `<span class="day" style="color:var(--warn-ink);font-weight:600">${L('بانتظار ردّك منذ ', 'Waiting for your reply since ')}${rel(awaiting(r).since)}</span>` : '');
      $('chat').scrollTop = 1e9;
    }
  }
  function closeDrawer() { $('drawer').classList.remove('on'); $('scrim').classList.remove('on'); cur = null; }

  // ---------- الأحداث ----------
  let qt; $('q').oninput = (e) => { clearTimeout(qt); qt = setTimeout(() => { F.q = e.target.value.trim(); apply(); }, 160); };
  $('country').onchange = (e) => { F.country = e.target.value; apply(); };
  $('sort').onchange = (e) => { F.sort = e.target.value; apply(); };
  $('chips').onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; F.chip = F.chip === b.dataset.c && b.dataset.c !== 'all' ? 'all' : b.dataset.c; if (F.chip === 'waiting') F.sort = 'wait', $('sort').value = 'wait'; if (F.chip === 'due') F.sort = 'due', $('sort').value = 'due'; apply(); };
  $('modeSeg').onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; mode = b.dataset.m; [...$('modeSeg').children].forEach((x) => x.classList.toggle('on', x === b)); render(); };
  $('area').addEventListener('change', (e) => { const el = e.target; if (el.classList.contains('ck')) { el.checked ? selected.add(el.dataset.d) : selected.delete(el.dataset.d); el.closest('tr').classList.toggle('sel', el.checked); bulkUI(); } });
  $('area').addEventListener('click', async (e) => {
    const acc = e.target.closest('[data-acc]'); if (acc) { e.stopPropagation(); await patch([acc.dataset.acc], { acceptSuggestion: true }); toast(L('اعتُمد الاقتراح', 'Suggestion accepted')); apply(); return; }
    if (e.target.closest('input,button,a')) return;
    const tr = e.target.closest('tr[data-d]'); if (tr) openDrawer(tr.dataset.d);
  });
  $('scrim').onclick = closeDrawer;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeDrawer(); $('fmtModal').classList.remove('on'); } });
  $('bulkAll').onclick = () => { view.forEach((r) => selected.add(r.digits)); render(); bulkUI(); };
  $('bulkClear').onclick = () => { selected.clear(); render(); bulkUI(); };
  $('bulkApply').onclick = async () => { const v = $('bulkTag').value; if (!v) return toast(L('اختر التصنيف أولًا', 'Pick a label first')); await patch([...selected], { tag: v === '__clear' ? '' : v }); toast(L('حُدّث ', 'Updated ') + N(selected.size)); selected.clear(); bulkUI(); apply(); };
  $('bulkAccept').onclick = async () => { await patch([...selected], { acceptSuggestion: true }); toast(L('اعتُمدت الاقتراحات', 'Suggestions accepted')); selected.clear(); bulkUI(); apply(); };
  $('bulkFollow').onclick = async () => { await patch([...selected], { followUp: { at: plusDays(1), note: '' } }); toast(L('سنذكّرك غدًا بـ ', 'We’ll remind you tomorrow about ') + N(selected.size)); selected.clear(); bulkUI(); apply(); };
  const scope = () => (selected.size ? [...selected] : view.map((r) => r.digits));
  const scopeTitle = () => (selected.size ? N(selected.size) + ' ' + L('محدّد', 'selected') : view.length === R.length ? L('كل العملاء', 'All customers') : L('نتائج مفلترة', 'Filtered') + ' · ' + N(view.length));
  async function exportAs(fmt) {
    const ds = scope(); toast(L('جارٍ تجهيز الملف…', 'Preparing file…'));
    const out = await api('/api/export', { format: fmt, digits: ds.length === R.length ? null : ds, title: scopeTitle() });
    downloadBlob(out.blob, out.name); toast(L('تم تنزيل ', 'Downloaded ') + out.name);
  }
  $('xl').onclick = () => exportAs('xlsx');
  $('more').onclick = () => $('fmtModal').classList.add('on');
  $('fmtClose').onclick = () => $('fmtModal').classList.remove('on');
  document.querySelectorAll('[data-fmt]').forEach((b) => b.onclick = () => { $('fmtModal').classList.remove('on'); exportAs(b.dataset.fmt); });
  document.querySelectorAll('[data-act]').forEach((b) => b.onclick = () => {
    const ds = scope(); if (!ds.length) return toast(L('لا توجد أرقام', 'No numbers'));
    sessionStorage.setItem('wasel_pick', JSON.stringify({ digits: ds, title: scopeTitle() }));
    location.href = { print: 'print.html', queue: 'send.html', campaign: 'campaigns.html#new' }[b.dataset.act];
  });

  if (F.country) $('country').value = F.country;
  if (F.chip === 'waiting') $('sort').value = F.sort = 'wait';
  if (F.chip === 'due') $('sort').value = F.sort = 'due';
  apply();
  if (hash.startsWith('open=')) openDrawer(hash.slice(5));
})();
