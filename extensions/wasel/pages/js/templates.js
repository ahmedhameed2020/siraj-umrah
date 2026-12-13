// قوالب الرسائل
(async () => {
  const { s } = await boot('templates');
  let T = await api('/api/templates');
  const D = await api('/api/data');
  const sample = D.records.find((r) => nameOf(r)) || { pushname: L('محمد', 'Mohammed'), digits: '0' };
  let cat = '', cur = null;
  const CC = { 'ودّي': 'var(--brand)', 'رسمي': 'var(--info)', 'عروض': 'var(--warn)', 'متابعة': 'var(--gold)' };

  $('app').innerHTML = `
  <div class="head a-up"><div><h1 class="title">${L('قوالب الرسائل', 'Message templates')}</h1><div class="sub">${L('رسائل جاهزة، يُملأ فيها اسم العميل تلقائيًا', 'Ready messages. The customer’s name is filled in for you.')}</div></div><button class="btn primary" id="new">${icon('plus', 16)}${L('قالب جديد', 'New template')}</button></div>
  <div class="row">
    <section class="card a-up" style="flex:1 1 280px;min-width:0;overflow:hidden"><div id="cats" style="display:flex;gap:6px;flex-wrap:wrap;padding:14px;border-bottom:1px solid var(--line-2)"></div><div id="list"></div></section>
    <section class="card pad a-up" style="flex:999 1 420px;min-width:0;display:flex;flex-direction:column;gap:14px">
      <div class="row" style="gap:12px"><label class="field" style="flex:1 1 220px"><span>${L('عنوان القالب', 'Title')}</span><input id="title"></label><label class="field" style="flex:0 1 170px"><span>${L('النوع', 'Type')}</span><input id="cat" list="catlist"><datalist id="catlist"></datalist></label></div>
      <label class="field"><span>${L('نص الرسالة', 'Message')}</span><textarea id="body" style="min-height:200px"></textarea></label>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center" id="vars"></div>
      <div style="display:flex;gap:8px;margin-top:4px"><button class="btn primary" id="save">${L('حفظ', 'Save')}</button><button class="btn line" id="dup">${L('نسخة', 'Duplicate')}</button><button class="btn danger-soft" id="del" style="margin-inline-start:auto">${L('حذف', 'Delete')}</button></div>
    </section>
    <aside class="side a-up" style="display:flex;flex-direction:column;gap:14px">
      <div style="background:var(--soft);border-radius:28px;padding:14px"><div style="background:#075E54;color:#fff;border-radius:16px 16px 0 0;padding:10px 14px;display:flex;align-items:center;gap:10px">${avatar(sample)}<b style="font-size:13.5px">${esc(nameOf(sample))}</b></div>
        <div class="chat" style="border-radius:0 0 16px 16px;min-height:230px;padding:18px 12px"><div class="bb me" id="pv" style="max-width:88%"></div></div></div>
      <div class="card pad" style="display:flex;flex-direction:column;gap:9px"><b style="font-size:13.5px">${L('قيم المتغيرات العامة', 'Shared variable values')}</b><div class="sub" style="font-size:12px">${L('تُملأ في كل الرسائل.', 'Filled into every message.')}</div><div id="vvals" style="display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px;align-items:center;font-size:12.5px"></div><button class="btn line sm" id="addVar">${icon('plus', 14)}${L('متغير جديد', 'New variable')}</button></div>
    </aside>
  </div>`;

  const cats = () => [...new Set(T.map((t) => t.cat))];
  function renderList() {
    $('cats').innerHTML = ['', ...cats()].map((c) => `<button class="chip ${c === cat ? 'on' : ''}" data-c="${esc(c)}" style="padding:4px 11px">${c ? esc(c) : L('الكل', 'All')} <small>${N(c ? T.filter((t) => t.cat === c).length : T.length)}</small></button>`).join('');
    $('catlist').innerHTML = [...new Set(['ودّي', 'رسمي', 'عروض', 'متابعة', ...cats()])].map((c) => `<option value="${esc(c)}">`).join('');
    $('list').innerHTML = T.filter((t) => !cat || t.cat === cat).map((t) => `<button data-id="${t.id}" style="display:block;width:100%;text-align:start;border:0;border-bottom:1px solid var(--line-2);padding:13px 16px;background:${cur && cur.id === t.id ? 'var(--brand-bg)' : 'transparent'};cursor:pointer;color:var(--ink)">
      <div style="display:flex;align-items:center;gap:8px"><i style="width:8px;height:8px;border-radius:50%;background:${CC[t.cat] || 'var(--faint)'}"></i><b style="font-size:14px">${esc(t.title)}</b><span class="sub" style="margin-inline-start:auto;font-size:11.5px">${esc(t.cat)}</span></div>
      <div class="sub" style="font-size:12.5px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t.body.split('\n')[1] || t.body)}</div></button>`).join('') || `<div class="empty center" style="border:0;margin:16px"><b>${L('لا توجد قوالب', 'No templates')}</b></div>`;
    $('cats').querySelectorAll('[data-c]').forEach((b) => b.onclick = () => { cat = b.dataset.c; renderList(); });
    $('list').querySelectorAll('[data-id]').forEach((b) => b.onclick = () => select(T.find((t) => t.id === b.dataset.id)));
  }
  function select(t) {
    cur = t ? { ...t } : { id: null, cat: cat || 'ودّي', title: '', body: '' };
    $('title').value = cur.title; $('cat').value = cur.cat; $('body').value = cur.body; $('del').hidden = !cur.id;
    renderList(); preview();
  }
  function preview() { $('pv').innerHTML = esc(fillTemplate($('body').value, sample, s)).replace(/\{([^{}]{1,30})\}/g, '<mark>{$1}</mark>') || '…'; }
  function renderVars() {
    const keys = ['الاسم', 'النشاط', ...Object.keys(s.variables || {})];
    $('vars').innerHTML = `<span class="sub" style="font-size:12.5px">${L('أضف متغيرًا:', 'Insert variable:')}</span>` + keys.map((k) => `<button class="btn sm" data-v="${esc(k)}" style="border:1px dashed var(--brand-line);background:var(--brand-bg);color:var(--brand-d)">{${esc(k)}}</button>`).join('');
    $('vvals').innerHTML = Object.entries(s.variables || {}).map(([k, v]) => `<span style="color:var(--brand-d)">{${esc(k)}}</span><input data-k="${esc(k)}" value="${esc(v)}" style="padding:7px 9px;font-size:12.5px">`).join('');
    $('vars').querySelectorAll('[data-v]').forEach((b) => b.onclick = () => { const ta = $('body'), p = ta.selectionStart, ins = '{' + b.dataset.v + '}'; ta.value = ta.value.slice(0, p) + ins + ta.value.slice(ta.selectionEnd); ta.focus(); ta.selectionStart = ta.selectionEnd = p + ins.length; preview(); });
  }
  let vt; $('vvals').oninput = (e) => { s.variables[e.target.dataset.k] = e.target.value; preview(); clearTimeout(vt); vt = setTimeout(() => api('/api/settings', { variables: s.variables }), 400); };
  $('addVar').onclick = async () => { const k = (prompt(L('اسم المتغير (مثال: الخصم، العنوان)', 'Variable name (e.g. discount, address)')) || '').trim().replace(/[{}]/g, ''); if (!k) return; s.variables[k] = ''; await api('/api/settings', { variables: s.variables }); renderVars(); };
  $('body').oninput = preview;
  $('new').onclick = () => { select(null); $('title').focus(); };
  $('save').onclick = async () => { if (!$('body').value.trim()) return toast(L('اكتب نص الرسالة', 'Write the message')); T = await api('/api/templates', { id: cur.id, title: $('title').value.trim() || L('بلا عنوان', 'Untitled'), cat: $('cat').value.trim() || L('عام', 'General'), body: $('body').value }); select(cur.id ? T.find((t) => t.id === cur.id) : T[T.length - 1]); toast(L('حُفظ', 'Saved')); };
  $('dup').onclick = () => { cur = { id: null, cat: $('cat').value, title: $('title').value + L(' (نسخة)', ' (copy)'), body: $('body').value }; $('title').value = cur.title; $('del').hidden = true; toast(L('هذه نسخة، عدّلها واحفظ', 'This is a copy — edit and save')); };
  $('del').onclick = async () => { if (!cur.id || !confirm(L('تحذف هذا القالب؟', 'Delete this template?'))) return; T = await api('/api/templates/delete', { id: cur.id }); select(T[0]); toast(L('حُذف', 'Deleted')); };
  renderVars(); select(T[0]);
})();
