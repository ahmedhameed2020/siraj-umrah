// الرئيسية: مهام اليوم + لمحة عن العملاء
(async () => {
  const { s } = await boot('home');
  const D = await api('/api/data');
  const R = D.records, now = nowSec();
  const go = (digits, title, url) => { sessionStorage.setItem('wasel_pick', JSON.stringify({ digits, title })); location.href = url; };

  if (!R.length) {
    $('app').innerHTML = `<section class="card a-up" style="border-radius:28px;padding:44px 40px;display:flex;gap:40px;align-items:center;flex-wrap:wrap">
      <div style="flex:1 1 360px;display:flex;flex-direction:column;gap:14px">
        <div class="eyebrow" style="color:var(--brand);font-weight:600">${L('أول مرة في واصل', 'First time in Wasel')}</div>
        <h1 class="title" style="font-size:32px">${L('لنجمع أرقام عملائك من واتساب في دقيقتين', 'Let’s bring your customers in from WhatsApp in two minutes')}</h1>
        <p class="sub" style="font-size:15px;line-height:1.8">${L('لن تُرسل أي رسالة، ولن يتغيّر شيء في حسابك. كل البيانات تبقى على جهازك.', 'No message is sent and nothing changes in your account. All data stays on your computer.')}</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px"><a class="btn primary lg" href="connect.html">${L('ابدأ السحب', 'Start import')}</a><a class="btn lg" href="settings.html#backup">${L('استرجاع نسخة احتياطية', 'Restore a backup')}</a></div>
      </div>
      <div style="flex:0 1 320px;height:260px;border-radius:24px;background:var(--brand-bg);display:grid;place-items:center;color:var(--brand)">${icon('chat', 90, 1.2)}</div></section>`;
    return;
  }

  const chats = R.filter((r) => r.source === 'chat');
  const waiting = R.filter(awaiting).sort((a, b) => awaiting(a).since - awaiting(b).since);
  const dueL = R.filter(isDue);
  const cats = s.categories;
  const interest = cats.find((c) => /استفسر|مهتم|interest/i.test(c.name)) || cats[1];
  const asked = interest ? R.filter((r) => r.tag === interest.name && !r.optOut && !r.lastContactedAt && r.lastAt && now - r.lastAt < 180 * DAY) : [];
  const fresh = R.filter((r) => r.isNew && !r.tag);
  const tasks = [];
  if (waiting.length) tasks.push({ cls: 'warn', t: L('بانتظار ردّك', 'Waiting for your reply'), n: waiting.length, p: L('راسلوك ولم يُردّ عليهم بعد. أقدمهم ', 'They messaged you with no reply yet. The oldest ') + rel(waiting[0] && awaiting(waiting[0]).since) + '.', b: L('ابدأ الرد', 'Start replying'), btn: 'warn', href: 'customers.html#waiting' });
  if (dueL.length) tasks.push({ cls: 'info', t: L('متابعات اليوم', 'Follow-ups today'), n: dueL.length, p: L('ذكّرت نفسك بمتابعتهم اليوم أو قبله.', 'You asked to be reminded about them today or earlier.'), b: L('ابدأ المتابعة', 'Follow up'), href: 'customers.html#due' });
  if (asked.length) tasks.push({ cls: 'gold', t: L('استفسروا ولم تتابعهم', 'Asked, not followed up'), n: asked.length, p: L('سألوا عن السعر أو الموعد ولم تراسلهم بعد.', 'They asked about price or dates and you have not followed up.'), b: L('تابِعهم', 'Follow up'), pick: asked.map((r) => r.digits), title: L('متابعة: ', 'Follow-up: ') + interest.name });
  if (fresh.length) tasks.push({ cls: 'ok', t: L('أرقام جديدة', 'New numbers'), n: fresh.length, p: L('أُضيفت في آخر سحب وتحتاج إلى تصنيف.', 'Added in the last import and need a label.'), b: L('صنِّفها', 'Label them'), href: 'customers.html#new' });

  // هذا الأسبوع مقارنة بالأسابيع السابقة
  const weeks = Array.from({ length: 8 }, (_, i) => chats.filter((r) => r.lastAt && now - r.lastAt >= (7 - i) * 7 * DAY && now - r.lastAt < (8 - i) * 7 * DAY).length);
  const thisW = weeks[7], lastW = weeks[6], diff = lastW ? Math.round(((thisW - lastW) / lastW) * 100) : 0;
  const wd = new Array(7).fill(0); for (const r of chats) if (r.lastAt) wd[new Date(r.lastAt * 1000).getDay()]++;
  const busy = new Date(2024, 0, 7 + wd.indexOf(Math.max(...wd))).toLocaleDateString(I18N.locale, { weekday: 'long' });
  const mx = Math.max(1, ...weeks), pts = weeks.map((v, i) => `${(i * 400) / 7},${100 - (v / mx) * 86}`).join(' ');

  // التوزيع
  const groups = [...cats.map((c) => [c.name, c.color, R.filter((r) => r.tag === c.name).length]), [L('بلا تصنيف', 'No label'), '#BDB8AC', R.filter((r) => !r.tag).length]].filter((g) => g[2]);
  let acc = 0; const conic = groups.map(([, c, n]) => { const a = acc; acc += (n / R.length) * 100; return `${c} ${a}% ${acc}%`; }).join(',');
  const cmap = new Map(); for (const r of R) if (r.country) cmap.set(r.country, (cmap.get(r.country) || 0) + 1);
  const ctop = [...cmap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5), cmax = ctop.length ? ctop[0][1] : 1;
  const names = new Intl.DisplayNames([I18N.locale], { type: 'region' });
  const recent = chats.slice().sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0)).slice(0, 6);
  const h = new Date().getHours();

  $('app').innerHTML = `
  <section class="a-up"><div class="eyebrow">${h < 12 ? L('صباح الخير', 'Good morning') : L('مساء الخير', 'Good evening')}، ${dateL(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}</div>
    <h1 class="title" style="font-size:36px;margin-top:4px">${tasks.length ? `${L('لديك اليوم', 'You have')} <em>${N(Math.min(tasks.length, 4))} ${tasks.length === 1 ? L('مهمة', 'thing to do') : L('مهام', 'things to do')}</em>` : L('لا شيء عاجل اليوم', 'Nothing urgent today')}</h1></section>
  ${tasks.length ? `<section class="grid ${tasks.length >= 4 ? 'g4' : tasks.length === 3 ? 'g3' : 'g2'}">${tasks.slice(0, 4).map((t, i) => `<div class="task ${t.cls} a-up" style="animation-delay:${0.08 + i * 0.06}s"><div class="t"><span class="dot"></span>${t.t}</div><div class="n num" data-count="${t.n}">${N(t.n)}</div><p>${t.p}</p>${t.href ? `<a class="btn ${t.btn || 'white'}" href="${t.href}">${t.b}</a>` : `<button class="btn white" data-task="${i}">${t.b}</button>`}</div>`).join('')}</section>`
  : `<div class="empty a-up"><div class="ic" style="background:var(--brand);color:#fff">${icon('check', 22, 2.4)}</div><b>${L('أنجزت كل شيء', 'All done')}</b><span>${L('لا أحد بانتظار ردّك ولا متابعات اليوم. سنخبرك هنا حين يجدّ شيء.', 'Nobody is waiting and no follow-ups are due. We will show new things here.')}</span></div>`}
  <div class="grid g4">
    <section class="hero span2 a-up" style="animation-delay:.3s;min-height:290px">
      <div style="opacity:.85">${L('هذا الأسبوع', 'This week')}</div>
      <div class="big num" data-count="${thisW}">${N(thisW)}</div>
      <div style="font-size:16px;line-height:1.7">${L('محادثة مع عملائك', 'conversations with customers')}${lastW ? `، ${diff >= 0 ? L('بزيادة', 'up') : L('بنقص', 'down')} <span class="pill">${N(Math.abs(diff))}${L('٪', '%')}</span> ${L('عن الأسبوع الماضي', 'on last week')}` : ''}</div>
      <div style="font-size:13px;opacity:.8">${L('أكثر يوم يراسلونك فيه', 'They message you most on')}: <b>${esc(busy)}</b></div>
      <svg viewBox="0 0 400 110" style="width:100%;height:100px;margin-top:auto;${I18N.lang === 'ar' ? 'transform:scaleX(-1)' : ''}" aria-hidden="true">
        <polyline points="${pts} 400,110 0,110" fill="rgba(255,255,255,.08)" stroke="none"/>
        <polyline class="a-draw" points="${pts}" fill="none" stroke="#E2C06A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" style="stroke-dasharray:700"/></svg>
    </section>
    <section class="card pad span2 a-up" style="animation-delay:.38s;display:flex;gap:22px;align-items:center;flex-wrap:wrap">
      <div class="a-spin" role="img" aria-label="${L('عملاؤك', 'Your customers')}" style="width:156px;height:156px;border-radius:50%;background:conic-gradient(${conic});display:grid;place-items:center;flex:none">
        <div style="width:100px;height:100px;border-radius:50%;background:var(--surface);display:grid;place-items:center;text-align:center"><div><div class="num" style="font-size:23px;font-weight:700" data-count="${R.length}">${N(R.length)}</div><div class="sub" style="font-size:11.5px">${L('رقم', 'numbers')}</div></div></div></div>
      <div style="flex:1;min-width:180px;display:flex;flex-direction:column;gap:8px;font-size:13.5px"><h2 class="h" style="font-size:15px;margin-bottom:4px">${L('عملاؤك', 'Your customers')}</h2>
        ${groups.map(([n, c, k]) => `<a href="customers.html#tag=${encodeURIComponent(n)}" style="display:flex;align-items:center;gap:8px;color:var(--ink)"><span style="width:10px;height:10px;border-radius:3px;background:${c}"></span>${esc(n)}<b class="num" style="margin-inline-start:auto">${N(k)}</b></a>`).join('')}</div>
    </section>
    <section class="card pad span2 a-up" style="animation-delay:.46s;display:flex;flex-direction:column;gap:13px">
      <h2 class="h" style="font-size:15px">${L('من أين عملاؤك', 'Where your customers are from')}</h2>
      ${ctop.map(([cc, n], i) => `<a href="customers.html#country=${cc}" style="display:grid;grid-template-columns:30px 100px minmax(0,1fr) 44px;gap:10px;align-items:center;font-size:13.5px;color:var(--ink)">${flagImg(cc, 'lg')}<span>${esc(names.of(cc) || cc)}</span><div class="bar"><div class="a-grow" style="width:${(n / cmax) * 100}%;animation-delay:${0.6 + i * 0.08}s"></div></div><b class="num" style="text-align:end">${N(n)}</b></a>`).join('')}
    </section>
    <section class="card span2 a-up" style="animation-delay:.54s;padding:8px 0">
      <div class="ch" style="padding:14px 20px 4px;margin:0"><h2 class="h" style="font-size:15px">${L('آخر من راسلك', 'Latest conversations')}</h2><a href="customers.html">${L('عرض الكل', 'View all')}</a></div>
      <div class="list" id="recent">${recent.map((r) => `<a href="customers.html#open=${r.digits}" style="display:flex;align-items:center;gap:10px;padding:10px 20px;color:var(--ink)">${avatar(r)}${flagImg(r.country)}<div class="person" style="flex:1"><div style="min-width:0"><b>${esc(nameOf(r) || r.phone)}</b><small data-snip="${r.digits}">${esc(r.countryName || '')}</small></div></div>
        <div style="text-align:end;flex:none">${awaiting(r) ? `<span class="tag waiting">${L('بانتظار الرد', 'Waiting')}</span>` : r.tag ? tagPill(r.tag) : ''}<div class="sub" style="font-size:11.5px;margin-top:3px">${rel(r.lastAt)}</div></div></a>`).join('')}</div>
    </section>
  </div>`;

  document.querySelectorAll('[data-count]').forEach((el) => countUp(el, +el.dataset.count));
  document.querySelectorAll('[data-task]').forEach((b) => b.onclick = () => { const t = tasks[+b.dataset.task]; go(t.pick, t.title, 'send.html'); });
  // آخر رسالة تحت كل اسم (لو الرسائل محفوظة)
  for (const r of recent) {
    api('/api/messages?d=' + r.digits + '&limit=1').then((m) => { const x = m.messages[0]; const el = document.querySelector(`[data-snip="${r.digits}"]`); if (x && el) el.textContent = (x.me ? L('أنت: ', 'You: ') : '') + (x.b || x.k || ''); }).catch(() => {});
  }
})();
