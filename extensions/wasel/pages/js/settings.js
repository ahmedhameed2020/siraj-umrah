// الإعدادات
(async () => {
  const { s } = await boot('settings');
  let cats = JSON.parse(JSON.stringify(s.categories));
  const info = await api('/api/messages/info');
  const st = await api('/api/state');
  const backups = (await WaselDB.get('kv', 'lastBackupAt')) || null;

  $('app').innerHTML = `
  <h1 class="title a-up">${L('الإعدادات', 'Settings')}</h1>
  <div class="row">
    <section class="card pad grow a-up">
      <div class="ch"><h2 class="h" style="font-size:18px">${L('التصنيفات والكلمات المفتاحية', 'Labels and keywords')}</h2><button class="btn primary sm" id="saveCats">${L('حفظ', 'Save')}</button></div>
      <p class="sub" style="line-height:1.7;margin-bottom:8px">${L('التصنيفات هي مراحل عملائك. تُستخدم الكلمات المفتاحية لاقتراح تصنيف من الرسائل، ولا يهمّ التشكيل ولا الفرق بين أ وا أو ة وه.', 'Labels are your pipeline stages. Keywords are used to suggest a label from messages.')}</p>
      <div id="cats"></div>
      <button class="btn line block" id="addCat" style="border-style:dashed;margin-top:8px">${icon('plus', 15)}${L('تصنيف جديد', 'New label')}</button>
      <div class="field" style="margin-top:18px"><span>${L('المرحلة التي تعني «نجاح» (للتقارير والحملات)', 'Stage that means “won” (for reports and campaigns)')}</span><select id="goal"></select></div>
    </section>
    <aside class="side" style="display:flex;flex-direction:column;gap:14px">
      <section class="card pad a-up" style="display:flex;flex-direction:column;gap:12px"><b>${L('هوية النشاط', 'Business')}</b>
        <div style="display:flex;align-items:center;gap:12px"><div class="logo" style="width:48px;height:48px">${s.logo ? `<img src="${s.logo}">` : esc(s.businessName.charAt(0))}</div><div style="flex:1"><b>${esc(s.businessName)}</b></div><a href="setup.html" style="font-size:13px;font-weight:600">${L('تعديل', 'Edit')}</a></div></section>
      <section class="card pad a-up" style="display:flex;flex-direction:column;gap:12px"><b>${L('اللغة والمظهر', 'Language and look')}</b>
        ${[['lang', L('لغة الواجهة', 'Language'), [['ar', 'عربي'], ['en', 'English']]], ['theme', L('المظهر', 'Theme'), [['light', L('فاتح', 'Light')], ['dark', L('داكن', 'Dark')], ['auto', L('تلقائي', 'Auto')]]], ['anim', L('الحركة', 'Motion'), [['first', L('أول مرة يوميًا', 'Once a day')], ['always', L('دائمًا', 'Always')], ['off', L('بلا', 'Off')]]]].map(([k, t, o]) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13.5px"><span>${t}</span><div class="seg" data-pref="${k}">${o.map(([v, n]) => `<button data-v="${v}" class="${(s[k] || o[0][0]) === v ? 'on' : ''}">${n}</button>`).join('')}</div></div>`).join('')}</section>
      <section class="card pad a-up" id="backup" style="display:flex;flex-direction:column;gap:10px"><b>${L('بياناتك', 'Your data')}</b>
        <div class="sub" style="line-height:1.7">${N(st.total)} ${L('رقمًا', 'numbers')}${info.messages ? ` ${L('و', 'and')} ${N(info.messages)} ${L('رسالة مشفّرة', 'encrypted messages')}` : ''} ${L('داخل المتصفح على هذا الجهاز.', 'in this browser on this computer.')}${backups ? ' ' + L('آخر نسخة احتياطية ', 'Last backup ') + rel(toSec(backups)) + '.' : ' ' + L('لم تنزّل نسخة احتياطية بعد.', 'No backup downloaded yet.')}</div>
        <button class="btn primary" id="bk">${L('تنزيل نسخة احتياطية', 'Download backup')}</button>
        <label class="btn line" style="cursor:pointer">${L('استرجاع من نسخة', 'Restore from backup')}<input type="file" id="restore" accept=".json" hidden></label>
        ${info.messages ? `<button class="btn ghost sm" id="clearMsgs">${L('مسح نصوص الرسائل فقط', 'Delete message text only')}</button>` : ''}</section>
      <section class="a-up" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:var(--danger-bg);border-radius:22px;padding:16px 20px">
        <div style="flex:1;min-width:160px"><b style="color:var(--danger-ink)">${L('مسح كل البيانات', 'Delete everything')}</b><div class="sub" style="font-size:12.5px">${L('تُحفظ نسخة داخلية قبل المسح', 'An internal copy is kept first')}</div></div><button class="btn danger sm" id="reset">${L('مسح', 'Delete')}</button></section>
    </aside>
  </div>`;

  function renderCats() {
    $('cats').innerHTML = cats.map((c, i) => `<div data-i="${i}" style="display:flex;gap:12px;padding:14px 0;border-top:1px solid var(--line-2);align-items:flex-start">
      <input type="color" value="${c.color}" data-f="color" style="width:34px;height:34px;border:0;padding:0;background:none;flex:none;cursor:pointer">
      <div style="flex:1;min-width:0"><input value="${esc(c.name)}" data-f="name" style="font-weight:600;padding:7px 10px" placeholder="${L('اسم التصنيف', 'Label name')}">
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;align-items:center">${(c.keywords || []).map((k, j) => `<span class="tag" style="--c:#8A928E">${esc(k)}<button data-rm="${j}" style="border:0;background:none;cursor:pointer;color:inherit;padding:0 2px">×</button></span>`).join('')}<input data-f="kw" placeholder="${L('+ كلمة ثم Enter', '+ keyword, Enter')}" style="width:150px;padding:4px 9px;font-size:12.5px;border-style:dashed;border-radius:99px"></div></div>
      <button class="ib" data-del aria-label="${L('حذف', 'Delete')}">${icon('x', 15)}</button></div>`).join('');
    $('goal').innerHTML = `<option value="">—</option>` + cats.map((c) => `<option ${c.name === s.goalTag ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  }
  $('cats').oninput = (e) => { const i = +e.target.closest('[data-i]').dataset.i, f = e.target.dataset.f; if (f === 'name' || f === 'color') cats[i][f] = e.target.value; };
  $('cats').onkeydown = (e) => { if (e.target.dataset.f !== 'kw' || (e.key !== 'Enter' && e.key !== ',' && e.key !== '،')) return; e.preventDefault(); const i = +e.target.closest('[data-i]').dataset.i, v = e.target.value.trim(); if (!v) return; cats[i].keywords = [...new Set([...(cats[i].keywords || []), ...v.split(/[,،]/).map((x) => x.trim()).filter(Boolean)])]; renderCats(); $('cats').querySelectorAll('[data-f=kw]')[i].focus(); };
  $('cats').onclick = (e) => { const row = e.target.closest('[data-i]'); if (!row) return; const i = +row.dataset.i; const rm = e.target.closest('[data-rm]'); if (rm) { cats[i].keywords.splice(+rm.dataset.rm, 1); renderCats(); } if (e.target.closest('[data-del]') && confirm(L('تحذف هذا التصنيف؟ العملاء المصنّفون به لن يُحذفوا.', 'Delete this label? Customers keep their data.'))) { cats.splice(i, 1); renderCats(); } };
  $('addCat').onclick = () => { cats.push({ name: '', color: '#3D6A9E', keywords: [] }); renderCats(); };
  $('saveCats').onclick = async () => { const ns = await api('/api/settings', { categories: cats.filter((c) => c.name.trim()), goalTag: $('goal').value }); cats = JSON.parse(JSON.stringify(ns.categories)); renderCats(); toast(L('حُفظت التصنيفات', 'Labels saved')); };
  $('goal').onchange = () => api('/api/settings', { goalTag: $('goal').value }).then(() => toast(L('حُفظ', 'Saved')));
  document.querySelectorAll('[data-pref]').forEach((g) => g.onclick = async (e) => { const b = e.target.closest('[data-v]'); if (!b) return; const k = g.dataset.pref; await api('/api/settings', { [k]: b.dataset.v }); if (k === 'lang') I18N.set(b.dataset.v); if (k === 'theme') try { localStorage.setItem('wasel_theme', b.dataset.v); } catch (_) {} location.reload(); });
  $('bk').onclick = async () => { const o = await api('/api/backup', {}); downloadBlob(o.blob, o.name); await WaselDB.put('kv', 'lastBackupAt', new Date().toISOString()); toast(L('نُزّلت النسخة', 'Backup downloaded')); };
  $('restore').onchange = async (e) => { const f = e.target.files[0]; if (!f || !confirm(L('سيستبدل الاسترجاع كل البيانات الحالية. نكمل؟', 'Restoring replaces all current data. Continue?'))) return; try { const r = await api('/api/restore', JSON.parse(await f.text())); toast(L('استُرجع ', 'Restored ') + N(r.total)); setTimeout(() => location.reload(), 900); } catch (err) { alert(err.message); } };
  if ($('clearMsgs')) $('clearMsgs').onclick = async () => { if (!confirm(L('تمسح نصوص كل الرسائل المحفوظة؟', 'Delete all saved message text?'))) return; await api('/api/messages/clear', {}); toast(L('مُسحت الرسائل', 'Messages deleted')); setTimeout(() => location.reload(), 700); };
  $('reset').onclick = async () => { const v = prompt(L('سيُمسح كل شيء. اكتب «مسح» للتأكيد:', 'Everything will be deleted. Type مسح to confirm:')); if (v !== 'مسح') return; await api('/api/reset', { confirm: 'مسح' }); location.href = 'setup.html'; };
  renderCats();
  if (location.hash === '#backup') $('backup').scrollIntoView();
})();
