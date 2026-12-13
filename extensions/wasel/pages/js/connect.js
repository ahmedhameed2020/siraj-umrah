// سحب الأرقام من تاب واتساب ويب
(async () => {
  const { st } = await boot('home');
  const Sync = WaselAPI.Sync;
  const D = await api('/api/data');
  const first = !st.total;
  let ready = false, running = false, stage = null;

  $('app').innerHTML = `
  <div class="a-up">${first ? `<div class="eyebrow">${L('الخطوة ٢ من ٣', 'Step 2 of 3')}</div>` : ''}<h1 class="title">${L('سحب الأرقام من واتساب', 'Import from WhatsApp')}</h1>
    <p class="sub" style="margin-top:4px">${L('تُدمج الأرقام مع ما لديك، وتبقى تصنيفاتك وملاحظاتك كما هي.', 'Numbers are merged with what you have. Your labels and notes stay as they are.')}</p></div>
  <div class="row">
    <section class="grow" style="display:flex;flex-direction:column;gap:16px">
      <div id="wa" class="a-up"></div>
      <div class="card a-up" style="padding:6px 22px;animation-delay:.06s">
        <div style="display:flex;gap:14px;align-items:flex-start;padding:18px 0">
          <label class="switch" style="margin-top:2px"><input type="checkbox" id="read"><span></span></label>
          <div><b style="font-size:15px">${L('قراءة الرسائل', 'Read messages')}</b><div class="sub" style="line-height:1.7;margin-top:2px">${L('تتيح عرض المحادثة في ملف العميل، والبحث في كل الرسائل، ومعرفة من ينتظر ردّك. تتم القراءة على هذا الجهاز فقط، فلا تفعّلها إلا بموافقة صاحب الحساب.', 'Shows the conversation in each customer file, lets you search all messages, and tells you who is waiting for a reply. Reading happens only on this computer, so only turn it on with the account owner’s consent.')}</div></div>
        </div>
        <div id="more" hidden style="display:flex;flex-direction:column;gap:14px;padding:0 0 20px;padding-inline-start:60px;border-top:1px solid var(--line-2);padding-top:16px">
          <label style="display:flex;gap:10px;align-items:flex-start"><input type="checkbox" id="saveText" checked style="margin-top:4px"><span>${L('احفظ نصوص المحادثات لعرضها والبحث فيها', 'Save conversation text to show and search it')} <span class="sub">${L('(مشفّرة، ومن دون صور أو ملفات)', '(encrypted, no photos or files)')}</span></span></label>
          <label style="display:flex;gap:10px;align-items:flex-start"><input type="checkbox" id="classify" checked style="margin-top:4px"><span>${L('اقترح تصنيفًا لكل عميل من الكلمات المفتاحية', 'Suggest a label for each customer from keywords')}</span></label>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span>${L('عدد الرسائل من كل محادثة:', 'Messages per chat:')}</span><div class="seg" id="limit"><button data-v="60">${L('آخر ٦٠', 'Last 60')}</button><button data-v="200" class="on">${L('آخر ٢٠٠', 'Last 200')}</button><button data-v="500">${L('آخر ٥٠٠', 'Last 500')}</button></div></div>
        </div>
      </div>
      <button class="btn primary lg block a-up" id="start" disabled style="animation-delay:.12s">${first ? L('ابدأ السحب', 'Start import') : L('سحب جديد ودمج', 'Import again and merge')}</button>
      <p class="sub" style="text-align:center">${L('الإضافة تقرأ فقط، ولا ترسل أي رسالة من تلقاء نفسها.', 'The extension only reads. It never sends a message by itself.')}</p>
    </section>
    <aside class="side" style="display:flex;flex-direction:column;gap:16px">
      <div class="card pad a-up" id="prog" style="animation-delay:.1s"></div>
      <div class="card pad a-up" style="animation-delay:.16s"><h2 class="h" style="font-size:14px;margin-bottom:6px">${L('السحبات السابقة', 'Previous imports')}</h2><div class="list" id="hist"></div></div>
    </aside>
  </div>`;

  $('hist').innerHTML = D.syncs.slice(-5).reverse().map((x, i, a) => `<div style="display:flex;justify-content:space-between;padding:8px 0;font-size:13px"><span>${dateL(x.at, { day: 'numeric', month: 'long' })}</span><span class="sub">${x.added ? N(x.added) + ' ' + L('رقمًا جديدًا', 'new') : L('لا جديد', 'nothing new')}</span></div>`).join('') || `<div class="sub" style="padding-top:8px">${L('لم تسحب بعد.', 'No imports yet.')}</div>`;
  $('read').onchange = (e) => { $('more').hidden = !e.target.checked; };
  $('limit').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; [...$('limit').children].forEach((x) => x.classList.toggle('on', x === b)); };

  const STEPS = [['sync', L('تحميل قائمة المحادثات', 'Loading the chat list')], ['contacts', L('قراءة الأرقام والرسائل', 'Reading numbers and messages')], ['groups', L('أعضاء المجموعات', 'Group members')], ['building', L('الدمج مع بياناتك', 'Merging with your data')]];
  function renderProg(p, text) {
    const idx = STEPS.findIndex((x) => x[0] === stage);
    const circ = 302, off = circ - circ * (p || 0) / 100;
    $('prog').innerHTML = `<div class="eyebrow" style="font-weight:600;margin-bottom:12px">${running ? L('السحب يعمل الآن', 'Import running') : L('هكذا يسير السحب', 'How the import goes')}</div>
      <div style="display:flex;align-items:center;gap:16px;margin-bottom:14px"><svg width="96" height="96" viewBox="0 0 110 110" role="img" aria-label="${N(p || 0)}%"><circle cx="55" cy="55" r="48" fill="none" stroke="var(--soft)" stroke-width="10"/><circle cx="55" cy="55" r="48" fill="none" stroke="var(--brand)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${off}" transform="rotate(-90 55 55)" style="transition:stroke-dashoffset .4s"/><text x="55" y="62" text-anchor="middle" font-size="21" font-weight="700" fill="currentColor">${N(Math.round(p || 0))}${L('٪', '%')}</text></svg>
      <div><b>${running ? esc(text || '') : L('جاهز', 'Ready')}</b><div class="sub">${running ? '' : L('ابدأ السحب لترى التقدّم هنا', 'Start to see progress here')}</div></div></div>
      <ol style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px;font-size:13.5px">${STEPS.map(([k, t], i) => { const done = running && i < idx, cur = running && i === idx; return `<li style="display:flex;gap:10px;align-items:center;${!done && !cur ? 'color:var(--faint)' : ''};${cur ? 'font-weight:600' : ''}"><span style="width:22px;height:22px;border-radius:50%;display:grid;place-items:center;flex:none;${done ? 'background:var(--brand);color:#fff' : cur ? 'border:2px solid var(--brand)' : 'border:2px solid var(--line)'}">${done ? icon('check', 12, 3) : ''}</span>${t}</li>`; }).join('')}</ol>`;
  }
  renderProg(0);

  function waCard(kind, ic, title, sub, btn) {
    const ok = kind === 'ok';
    $('wa').innerHTML = `<div style="display:flex;align-items:center;gap:16px;border-radius:22px;padding:18px 22px;flex-wrap:wrap;background:${ok ? 'var(--ok-bg)' : 'var(--surface)'};border:1.5px solid ${ok ? 'color-mix(in srgb,var(--ok) 35%,var(--line))' : 'color-mix(in srgb,var(--gold) 45%,var(--line))'}">
      <div style="width:50px;height:50px;border-radius:16px;display:grid;place-items:center;flex:none;background:${ok ? 'var(--ok)' : 'var(--soft)'};color:${ok ? '#fff' : 'var(--ink)'}">${ic}</div>
      <div style="flex:1;min-width:200px"><b style="font-size:16px">${title}</b><div class="sub" style="margin-top:2px">${sub || ''}</div></div>${btn ? `<button class="btn line sm" id="waBtn">${btn.t}</button>` : ''}</div>`;
    if (btn) $('waBtn').onclick = btn.fn;
  }
  async function check() {
    if (running) return;
    const tab = await Sync.findTab();
    if (!tab) { ready = false; waCard('warn', icon('chat', 22), L('واتساب ويب غير مفتوح', 'WhatsApp Web is not open'), L('افتحه في تبويب وسجّل الدخول من جوال صاحب الحساب', 'Open it in a tab and log in from the account owner’s phone'), { t: L('افتح واتساب ويب', 'Open WhatsApp Web'), fn: () => Sync.openWa() }); }
    else {
      const s = await Sync.status(tab);
      if (s.reason === 'no_script') { ready = false; waCard('warn', '↻', L('حدّث صفحة واتساب ويب', 'Refresh WhatsApp Web'), L('مرة واحدة فقط بعد تثبيت الإضافة', 'Only once after installing the extension'), { t: L('تحديث', 'Refresh'), fn: () => Sync.reloadWa() }); }
      else if (s.reason === 'logged_out') { ready = false; waCard('warn', icon('phone', 22), L('سجّل الدخول في واتساب ويب', 'Log in to WhatsApp Web'), L('من الجوال: الأجهزة المرتبطة ← ربط جهاز ← امسح الرمز', 'On the phone: Linked devices → Link a device → scan the code'), { t: L('اذهب إلى واتساب ويب', 'Go to WhatsApp Web'), fn: () => Sync.openWa() }); }
      else if (!s.ready) { ready = false; waCard('warn', '<span class="skeleton" style="width:22px;height:22px;border-radius:50%"></span>', L('واتساب ويب يحمّل المحادثات…', 'WhatsApp Web is loading chats…'), s.chats ? N(s.chats) + ' ' + L('محادثة حتى الآن', 'chats so far') : L('انتظر قليلًا', 'Please wait')); }
      else { ready = true; waCard('ok', icon('check', 24, 2.6), L('متصل بواتساب ويب', 'Connected to WhatsApp Web'), `${s.me ? `<span class="ltr">+${esc(s.me)}</span> · ` : ''}${N(s.chats)} ${L('محادثة', 'chats')}${s.labels ? ' · ' + N(s.labels) + ' ' + L('تسميات أعمال ستصبح تصنيفات', 'business labels will become labels') : ''}`); }
    }
    $('start').disabled = !ready;
  }
  check(); setInterval(check, 2500);

  $('start').onclick = async () => {
    if (!ready) return;
    running = true; $('start').disabled = true; stage = 'sync'; renderProg(3, L('نبدأ…', 'Starting…'));
    const limit = +($('limit').querySelector('.on') || {}).dataset.v || 200;
    try {
      const r = await Sync.run({ read: $('read').checked, saveText: $('saveText').checked, classify: $('classify').checked, limit }, (e) => {
        stage = e.stage === 'saving' ? 'building' : e.stage;
        if (e.stage === 'sync') renderProg(6, N(e.count) + ' ' + L('محادثة', 'chats'));
        if (e.stage === 'contacts') renderProg(8 + 76 * (e.total ? e.done / e.total : 1), N(e.done) + ' ' + L('من', 'of') + ' ' + N(e.total));
        if (e.stage === 'groups') renderProg(88, N(e.total) + ' ' + L('مجموعة', 'groups'));
        if (e.stage === 'building') renderProg(94, L('الدمج', 'Merging'));
        if (e.stage === 'saving') renderProg(97, L('حفظ المحادثات مشفّرة', 'Saving chats encrypted'));
      });
      running = false; stage = null; renderProg(100);
      chrome.runtime.sendMessage({ type: 'wasel:refresh-badge' }).catch(() => {});
      $('app').innerHTML = `<div class="card pad a-up" style="text-align:center;display:flex;flex-direction:column;gap:12px;align-items:center;padding:40px">
        <div style="width:60px;height:60px;border-radius:50%;background:var(--brand-bg);color:var(--brand);display:grid;place-items:center">${icon('check', 28, 2.6)}</div>
        <h1 class="title" style="font-size:24px">${L('تم السحب والدمج', 'Import complete')}</h1>
        <p class="sub">${r.sync.labels ? N(r.sync.labels) + ' ' + L('تسمية من واتساب للأعمال أصبحت تصنيفات.', 'WhatsApp Business labels became labels.') : L('لم تُرسل أي رسالة.', 'No message was sent.')}</p>
        <div class="grid g3" style="width:100%;max-width:520px;margin:8px 0"><div class="kpi"><span>${L('رقم جديد', 'New')}</span><b>${N(r.sync.added)}</b></div><div class="kpi"><span>${L('رقم تحدّث', 'Updated')}</span><b>${N(r.sync.updated)}</b></div><div class="kpi"><span>${L('الإجمالي', 'Total')}</span><b>${N(r.total)}</b></div></div>
        <a class="btn primary lg" href="home.html">${L('اذهب إلى الرئيسية', 'Go to Home')}</a></div>`;
    } catch (e) {
      running = false; stage = null; renderProg(0);
      toast(e.message || String(e));
      $('start').disabled = false;
      $('wa').insertAdjacentHTML('afterend', `<div class="empty" style="border-color:var(--danger-bg);background:var(--danger-bg)"><b style="color:var(--danger-ink)">${L('حدثت مشكلة أثناء السحب', 'The import stopped')}</b><span>${esc(e.message || e)}</span></div>`);
    }
  };
})();
