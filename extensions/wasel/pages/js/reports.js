// التقارير: المراحل، التحويل، الأرقام الجديدة، سرعة الرد، والحملات
(async () => {
  const { s } = await boot('reports');
  const D = await api('/api/data');
  const R = D.records, cats = s.categories, goal = s.goalTag;
  let days = 30;

  function render() {
    const now = Date.now(), from = now - days * 864e5, prevFrom = from - days * 864e5;
    const inP = (iso, a = from, b = now) => { const t = Date.parse(iso); return t >= a && t < b; };
    const newN = R.filter((r) => r.firstSeenAt && inP(r.firstSeenAt)).length;
    const talked = R.filter((r) => r.lastAt && r.lastAt * 1000 >= from).length;
    const logs = R.flatMap((r) => (r.log || []).map((l) => ({ ...l, d: r.digits })));
    const messaged = logs.filter((l) => inP(l.at)).length, messagedPrev = logs.filter((l) => inP(l.at, prevFrom, from)).length;
    const moves = R.flatMap((r) => (r.tagLog || []).map((m) => ({ ...m, d: r.digits })));
    const won = goal ? moves.filter((m) => m.to === goal && inP(m.at)).length : 0, wonPrev = goal ? moves.filter((m) => m.to === goal && inP(m.at, prevFrom, from)).length : 0;
    const med = (() => { const v = R.map((r) => r.mstats && r.mstats.replyMedianMin).filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; })();
    const waiting = R.filter(awaiting).length;
    const delta = (a, b) => (b ? `<span class="sub" style="font-size:12px;color:${a >= b ? 'var(--ok-ink)' : 'var(--warn-ink)'}">${a >= b ? '▲' : '▼'} ${N(Math.abs(Math.round(((a - b) / b) * 100)))}${L('٪', '%')}</span>` : '');
    const fmtMin = (m) => (m == null ? '—' : m < 60 ? N(m) + L(' دقيقة', ' min') : m < 1440 ? N(Math.round(m / 60)) + L(' ساعة', ' h') : N(Math.round(m / 1440)) + L(' يوم', ' d'));

    // المراحل
    const funnel = cats.map((c) => [c.name, c.color, R.filter((r) => r.tag === c.name).length]);
    const fmax = Math.max(1, ...funnel.map((f) => f[2]));
    // الانتقالات في الفترة
    const mv = new Map(); for (const m of moves.filter((m) => inP(m.at) && m.from && m.to)) { const k = m.from + '→' + m.to; mv.set(k, (mv.get(k) || 0) + 1); }
    const mvTop = [...mv.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    // أرقام جديدة لكل أسبوع (١٢ أسبوعًا)
    const wk = Array.from({ length: 12 }, (_, i) => R.filter((r) => r.firstSeenAt && Date.parse(r.firstSeenAt) >= now - (12 - i) * 7 * 864e5 && Date.parse(r.firstSeenAt) < now - (11 - i) * 7 * 864e5).length);
    const talkWk = Array.from({ length: 12 }, (_, i) => R.filter((r) => r.lastAt && r.lastAt * 1000 >= now - (12 - i) * 7 * 864e5 && r.lastAt * 1000 < now - (11 - i) * 7 * 864e5).length);
    const wmax = Math.max(1, ...wk, ...talkWk);

    $('app').innerHTML = `
    <div class="head a-up"><div><h1 class="title">${L('التقارير', 'Reports')}</h1><div class="sub">${L('كيف يسير التواصل مع عملائك', 'How things are going with your customers')}</div></div>
      <div class="seg" id="per">${[[7, L('٧ أيام', '7 days')], [30, L('٣٠ يومًا', '30 days')], [90, L('٩٠ يومًا', '90 days')]].map(([v, t]) => `<button data-v="${v}" class="${v === days ? 'on' : ''}">${t}</button>`).join('')}</div></div>
    <div class="grid g4">
      ${[[L('أرقام جديدة', 'New numbers'), newN, ''], [L('تحدّثوا معك', 'Talked to you'), talked, ''], [L('رسائل أرسلتها من واصل', 'Messages sent from Wasel'), messaged, delta(messaged, messagedPrev)], [goal ? L('انتقلوا إلى «', 'Moved to “') + goal + L('»', '”') : L('نجاح', 'Won'), won, delta(won, wonPrev)]].map(([t, v, d], i) => `<div class="card pad a-up" style="animation-delay:${i * 0.05}s"><div class="sub">${esc(t)}</div><div style="display:flex;align-items:baseline;gap:8px"><b class="num" style="font-size:30px" data-count="${v}">${N(v)}</b>${d}</div></div>`).join('')}
    </div>
    <div class="grid g2">
      <section class="card pad a-up"><div class="ch"><h2 class="h">${L('المراحل', 'Pipeline')}</h2><a href="customers.html">${L('افتح العملاء', 'Open customers')}</a></div>
        <div style="display:flex;flex-direction:column;gap:10px">${funnel.map(([n, c, k], i) => `<a href="customers.html#tag=${encodeURIComponent(n)}" style="display:grid;grid-template-columns:120px minmax(0,1fr) 50px;gap:10px;align-items:center;color:var(--ink);font-size:13.5px"><span style="display:flex;gap:7px;align-items:center"><i style="width:9px;height:9px;border-radius:50%;background:${c}"></i>${esc(n)}${n === goal ? ' ★' : ''}</span><div class="bar" style="height:22px;border-radius:8px"><div class="a-grow" style="width:${(k / fmax) * 100}%;background:${c};border-radius:8px;animation-delay:${0.2 + i * 0.06}s"></div></div><b class="num" style="text-align:end">${N(k)}</b></a>`).join('')}</div></section>
      <section class="card pad a-up"><div class="ch"><h2 class="h">${L('انتقالات بين المراحل', 'Stage changes')}</h2><span class="sub">${L('في الفترة', 'in period')}</span></div>
        ${mvTop.length ? `<div class="list">${mvTop.map(([k, v]) => { const [a, b] = k.split('→'); return `<div style="display:flex;align-items:center;gap:8px;padding:9px 0;font-size:13.5px">${tagPill(a)}<span class="sub">${I18N.lang === 'ar' ? '←' : '→'}</span>${tagPill(b)}<b class="num" style="margin-inline-start:auto">${N(v)}</b></div>`; }).join('')}</div>` : `<div class="empty center" style="border:0"><span>${L('لا انتقالات بعد. حين تغيّر تصنيف عميل يظهر هنا.', 'No changes yet. They appear when you change a customer’s label.')}</span></div>`}</section>
      <section class="card pad a-up"><div class="ch"><h2 class="h">${L('آخر ١٢ أسبوعًا', 'Last 12 weeks')}</h2><span class="sub" style="display:flex;gap:10px;font-size:12px"><span><i style="display:inline-block;width:9px;height:9px;border-radius:3px;background:var(--brand)"></i> ${L('تحدّثوا', 'Talked')}</span><span><i style="display:inline-block;width:9px;height:9px;border-radius:3px;background:var(--gold)"></i> ${L('جدد', 'New')}</span></span></div>
        <div style="display:flex;align-items:flex-end;gap:6px;height:150px">${talkWk.map((v, i) => `<div style="flex:1;display:flex;gap:2px;align-items:flex-end;height:100%" title="${N(v)} / ${N(wk[i])}"><div class="a-rise" style="flex:1;height:${(v / wmax) * 100}%;background:var(--brand);border-radius:4px 4px 2px 2px;animation-delay:${i * 0.03}s"></div><div class="a-rise" style="flex:1;height:${(wk[i] / wmax) * 100}%;background:var(--gold);border-radius:4px 4px 2px 2px;animation-delay:${i * 0.03}s"></div></div>`).join('')}</div></section>
      <section class="card pad a-up"><div class="ch"><h2 class="h">${L('سرعة الرد', 'Reply speed')}</h2></div>
        <div class="grid g2" style="gap:10px"><div class="kpi"><span>${L('متوسط ردّك على العملاء', 'Your median reply time')}</span><b>${fmtMin(med)}</b></div><div class="kpi" style="background:${waiting ? 'var(--warn-bg)' : 'var(--soft)'}"><span>${L('ينتظرون ردّك الآن', 'Waiting right now')}</span><b class="num" style="color:${waiting ? 'var(--warn-ink)' : 'inherit'}">${N(waiting)}</b></div></div>
        ${med == null ? `<p class="sub" style="margin-top:10px">${L('تظهر سرعة الرد حين تفعّل «قراءة الرسائل» عند السحب.', 'Reply speed appears when “Read messages” is on during import.')}</p>` : ''}</section>
      <section class="card pad span2 a-up" style="grid-column:1/-1"><div class="ch"><h2 class="h">${L('نتائج الحملات', 'Campaign results')}</h2><a href="campaigns.html">${L('الحملات', 'Campaigns')}</a></div>
        ${D.campaigns.length ? `<div class="scroll-x"><table class="table"><thead><tr><th>${L('الحملة', 'Campaign')}</th><th>${L('العملاء', 'Customers')}</th><th>${L('أُرسلت', 'Sent')}</th><th>${L('ردّوا', 'Replied')}</th><th>${L('نجاح', 'Won')}</th></tr></thead><tbody>${D.campaigns.map((c) => { const m = new Map(R.map((r) => [r.digits, r])); const sent = c.items.filter((i) => i.status === 'sent'); const rep = sent.filter((i) => { const r = m.get(i.d); return r && r.mstats && r.mstats.lastInAt > toSec(i.at); }).length; const g = c.goalTag || goal; const w = c.items.filter((i) => { const r = m.get(i.d); return g && r && r.tag === g && i.tagAtStart !== g; }).length; return `<tr style="cursor:default"><td><b>${esc(c.name)}</b><div class="sub" style="font-size:12px">${dateL(c.start, { day: 'numeric', month: 'short' })}</div></td><td class="num">${N(c.items.length)}</td><td class="num">${N(sent.length)}</td><td class="num">${N(rep)} <span class="sub">${sent.length ? N(Math.round((rep / sent.length) * 100)) + L('٪', '%') : ''}</span></td><td class="num">${N(w)}</td></tr>`; }).join('')}</tbody></table></div>` : `<div class="empty center" style="border:0"><span>${L('لم تنشئ حملات بعد.', 'No campaigns yet.')}</span><a class="btn primary sm" href="campaigns.html#new">${L('حملة جديدة', 'New campaign')}</a></div>`}</section>
    </div>`;
    document.querySelectorAll('[data-count]').forEach((el) => countUp(el, +el.dataset.count));
    $('per').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { days = +b.dataset.v; document.documentElement.classList.remove('anim'); render(); } };
  }
  render();
})();
