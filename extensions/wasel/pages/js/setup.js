// الإعداد الأول: بيانات النشاط
(async () => {
  const st = await api('/api/state');
  SETTINGS = st.settings;
  const s = st.settings;
  if (s.lang) I18N.set(s.lang);
  let sector = st.configured ? s.sector : 'general', color = s.color || '#1F5C45', logo = s.logo || '', lang = I18N.lang;
  const COLORS = ['#1F5C45', '#1E4E79', '#6B2D5C', '#8A3A1E', '#2F3B45', '#0F6E6E'];
  const SEC = { general: ['ع', 'نشاط عام', 'General business', 'تصنيفات عامة: عميل، مهتم، مورّد، شخصي.', 'General labels: customer, interested, supplier, personal.'],
    travel: ['س', 'عمرة وسفر', 'Travel & Umrah', 'تصنيفات مثل: سافر معنا، استفسر، تأشيرة فقط، وكيل.', 'Labels like: travelled, asked, visa only, agent.'],
    realestate: ['ق', 'عقارات', 'Real estate', 'تصنيفات مثل: مشترٍ، مهتم، مالك، وسيط.', 'Labels like: buyer, interested, owner, broker.'],
    education: ['ت', 'تعليم ودروس', 'Education', 'تصنيفات مثل: وليّ أمر، طالب، مهتم.', 'Labels like: parent, student, interested.'],
    cars: ['ي', 'سيارات', 'Cars', 'تصنيفات مثل: عميل، مهتم، صيانة.', 'Labels like: customer, interested, service.'],
    food: ['م', 'مطاعم ومتاجر', 'Food & retail', 'تصنيفات مثل: عميل دائم، عميل، شكوى.', 'Labels like: regular, customer, complaint.'] };

  document.title = L('الإعداد الأول', 'Setup') + ' — ' + L('واصل', 'Wasel');
  const step = (n, t, on) => `<li style="display:flex;gap:12px;align-items:center;${on ? '' : 'opacity:.7'}"><span style="width:30px;height:30px;border-radius:50%;${on ? 'background:#fff;color:var(--brand)' : 'border:1.5px solid rgba(255,255,255,.6)'};display:grid;place-items:center;font-weight:700;flex:none">${N(n)}</span><span style="font-size:14.5px;${on ? 'font-weight:700' : ''}">${t}</span></li>`;

  function render() {
    document.documentElement.style.setProperty('--brand', color);
    const tp = $('top'); if (tp) tp.remove();
    $('app').innerHTML = `
    <div class="row" style="align-items:stretch;margin-top:10px">
      <aside class="hero a-up" style="flex:1 1 340px;border-radius:28px;padding:34px 30px;gap:20px">
        <div style="display:flex;align-items:center;gap:10px"><div class="logo" style="background:rgba(255,255,255,.14)">و</div><b style="font-size:17px">${L('واصل', 'Wasel')}</b></div>
        <h1 style="margin:0;font-size:30px;line-height:1.45">${L('من محادثات واتساب إلى قائمة عملاء مرتّبة', 'From WhatsApp chats to an organised customer list')}</h1>
        <p style="margin:0;opacity:.85;line-height:1.8;font-size:14.5px">${L('نجهّز لك التصنيفات والقوالب بحسب نوع نشاطك، وتستطيع تعديل كل شيء لاحقًا.', 'We prepare labels and message templates for your type of business. You can change everything later.')}</p>
        <ol style="list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:14px">${step(1, L('بيانات النشاط', 'Your business'), true)}${step(2, L('ربط واتساب ويب', 'Connect WhatsApp Web'))}${step(3, L('سحب الأرقام والتصنيف', 'Import and label'))}</ol>
        <div style="margin-top:auto;display:flex;gap:10px;background:rgba(255,255,255,.1);border-radius:16px;padding:14px;font-size:13px;line-height:1.7">${icon('lock')}<span>${L('كل بياناتك تبقى داخل المتصفح على جهازك، ولا تُرفع إلى أي مكان.', 'All your data stays in this browser on your computer. Nothing is uploaded.')}</span></div>
      </aside>
      <section class="card a-up" style="flex:999 1 520px;min-width:0;border-radius:28px;padding:34px;display:flex;flex-direction:column;gap:22px;animation-delay:.08s">
        <div class="head"><div><div class="eyebrow">${L('الخطوة ١ من ٣', 'Step 1 of 3')}</div><h2 class="h" style="font-size:22px;margin-top:2px">${L('عرّفنا بنشاطك', 'Tell us about your business')}</h2></div>
          <div class="seg" id="lang"><button data-l="ar" class="${lang === 'ar' ? 'on' : ''}">عربي</button><button data-l="en" class="${lang === 'en' ? 'on' : ''}">English</button></div></div>
        <label class="field"><span>${L('اسم النشاط', 'Business name')}</span><input id="bn" value="${esc(s.businessName || '')}" placeholder="${L('مثال: مطعم البيت، مكتب العقار، مركز الدروس', 'e.g. Home Kitchen, City Realty, Bright Tutors')}"></label>
        <div class="field"><span>${L('نوع النشاط', 'Type of business')}</span>
          <div class="grid g3" id="sect">${Object.entries(SEC).map(([id, v]) => `<button data-id="${id}" style="border:1.5px solid ${id === sector ? 'var(--brand)' : 'var(--line)'};background:${id === sector ? 'var(--brand-bg)' : 'var(--surface)'};border-radius:14px;padding:14px 10px;display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer">
            <span style="width:36px;height:36px;border-radius:10px;background:${id === sector ? 'var(--brand)' : 'var(--soft)'};color:${id === sector ? '#fff' : 'var(--ink-2)'};display:grid;place-items:center;font-weight:700">${v[0]}</span><span style="font-size:13.5px;font-weight:600">${L(v[1], v[2])}</span></button>`).join('')}</div>
          <span class="sub">${L(SEC[sector][3], SEC[sector][4])}</span></div>
        <div class="row" style="gap:28px">
          <div class="field"><span>${L('اللون الأساسي', 'Main colour')}</span><div style="display:flex;gap:8px;align-items:center" id="cols">${COLORS.map((c) => `<button data-c="${c}" aria-label="${c}" style="width:36px;height:36px;border-radius:11px;border:3px solid ${c === color ? 'var(--ink)' : 'var(--surface)'};background:${c};cursor:pointer;box-shadow:0 0 0 1px var(--line)"></button>`).join('')}<input type="color" id="cp" value="${color}" style="width:36px;height:36px;padding:0;border:0;background:none"></div></div>
          <div class="field"><span>${L('الشعار (اختياري)', 'Logo (optional)')}</span><label class="btn line" style="cursor:pointer"><span class="logo" style="width:30px;height:30px;font-size:13px">${logo ? `<img src="${logo}">` : 'و'}</span>${L('اختر صورة', 'Choose image')}<input type="file" id="lf" accept="image/*" hidden></label></div>
        </div>
        <div style="margin-top:auto;display:flex;justify-content:space-between;align-items:center;gap:12px;padding-top:14px;border-top:1px solid var(--line-2);flex-wrap:wrap">
          <span class="sub">${L('ستُنشأ تصنيفات وقوالب رسائل جاهزة لهذا النوع', 'Ready-made labels and templates will be created')}</span>
          <button class="btn primary lg" id="go">${L('التالي: ربط واتساب', 'Next: connect WhatsApp')} ${I18N.lang === 'ar' ? '←' : '→'}</button></div>
      </section>
    </div>`;
    $('sect').onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) { sector = b.dataset.id; keep(); render(); } };
    $('cols').onclick = (e) => { const c = e.target.dataset.c; if (c) { color = c; keep(); render(); } };
    $('cp').oninput = (e) => { color = e.target.value; document.documentElement.style.setProperty('--brand', color); };
    $('cp').onchange = () => { keep(); render(); };
    $('lang').onclick = (e) => { const l = e.target.dataset.l; if (l) { lang = l; keep(); I18N.set(l); render(); } };
    $('lf').onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      const img = new Image();
      img.onload = () => { const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); const k = Math.min(S / img.width, S / img.height); g.drawImage(img, (S - img.width * k) / 2, (S - img.height * k) / 2, img.width * k, img.height * k); logo = c.toDataURL('image/png'); keep(); render(); };
      img.src = URL.createObjectURL(f);
    };
    $('go').onclick = async () => {
      const name = $('bn').value.trim();
      if (!name) { $('bn').focus(); $('bn').style.borderColor = 'var(--danger)'; return; }
      $('go').disabled = true;
      await api('/api/setup', { businessName: name, sector, color, logo, lang });
      location.href = 'connect.html';
    };
  }
  let typed = s.businessName || '';
  function keep() { const el = $('bn'); if (el) typed = el.value; s.businessName = typed; }
  document.documentElement.classList.add('anim');
  render();
})();
