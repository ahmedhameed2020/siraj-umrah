// طباعة: شيت متابعة اتصالات، قائمة مختصرة، أو جدول كامل
(async () => {
  const { s } = await boot('customers');
  document.head.insertAdjacentHTML('beforeend', `<style>
    .paper{background:#fff;color:#1D2420;width:210mm;min-height:297mm;margin:0 auto;padding:14mm 12mm;box-shadow:var(--shadow);border-radius:6px}
    .paper table{width:100%;border-collapse:collapse;font-size:11px}
    .paper th{background:${s.color || '#1F5C45'};color:#fff;font-weight:600;padding:6px 5px;text-align:start;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .paper td{border-bottom:1px solid #DDD8CC;padding:7px 5px;vertical-align:top}
    .paper tr{break-inside:avoid}
    .paper tr:nth-child(even) td{background:#FAF8F3;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .paper .box{display:inline-block;width:12px;height:12px;border:1.3px solid #777;border-radius:3px}
    .paper .blank{border-bottom:1px dotted #aaa;min-height:14px}
    .paper .compact{columns:2;column-gap:8mm;font-size:11px}
    .paper .compact div{break-inside:avoid;padding:5px 0;border-bottom:1px solid #E7E2D6;display:flex;justify-content:space-between;gap:8px}
    .paper h3{font-size:13px;margin:14px 0 6px;display:flex;align-items:center;gap:6px;break-after:avoid}
    @page{size:A4;margin:10mm}
    @media print{.wrap{padding:0;max-width:none}.paper{box-shadow:none;width:auto;min-height:0;padding:0}}
  </style>`);
  const D = await api('/api/data');
  const pick = JSON.parse(sessionStorage.getItem('wasel_pick') || 'null');
  const recs = pick ? D.records.filter((r) => new Set(pick.digits).has(r.digits)) : D.records;
  const title = pick ? pick.title : L('كل العملاء', 'All customers');

  $('app').innerHTML = `<div class="noprint" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
    <div class="seg" id="mode"><button data-m="calls" class="on">${L('شيت متابعة اتصالات', 'Call sheet')}</button><button data-m="list">${L('قائمة مختصرة', 'Short list')}</button><button data-m="full">${L('جدول كامل', 'Full table')}</button></div>
    <label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" id="byTag" checked>${L('تقسيم حسب التصنيف', 'Group by label')}</label>
    <label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" id="notes" checked>${L('الملاحظات', 'Notes')}</label>
    <button class="btn primary" id="pr" style="margin-inline-start:auto">${icon('print', 16)}${L('اطبع أو احفظ PDF', 'Print or save PDF')}</button></div>
  <div class="paper" id="paper"></div>`;
  let mode = 'calls';
  $('mode').onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; mode = b.dataset.m; [...$('mode').children].forEach((x) => x.classList.toggle('on', x === b)); render(); };
  $('byTag').onchange = render; $('notes').onchange = render; $('pr').onclick = () => print();

  function render() {
    const byTag = $('byTag').checked, withNotes = $('notes').checked;
    const list = recs.slice().sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
    const groups = byTag ? [...s.categories.map((c) => [c.name, c.color, list.filter((r) => r.tag === c.name)]), [L('بلا تصنيف', 'No label'), '#bbb', list.filter((r) => !r.tag)]].filter((g) => g[2].length) : [['', '', list]];
    const nm = (r) => esc(nameOf(r) || '—');
    let n = 0;
    let h = `<div style="display:flex;align-items:center;gap:12px;border-bottom:2.5px solid ${s.color};padding-bottom:10px;margin-bottom:12px">
      <div style="width:46px;height:46px;border-radius:12px;background:${s.color};color:#fff;display:grid;place-items:center;font-weight:700;font-size:20px;overflow:hidden">${s.logo ? `<img src="${s.logo}" style="width:100%;height:100%;object-fit:contain;background:#fff">` : esc(s.businessName.charAt(0))}</div>
      <div><b style="font-size:17px">${esc(s.businessName)} — ${{ calls: L('شيت متابعة اتصالات', 'Call sheet'), list: L('قائمة أرقام', 'Number list'), full: L('جدول العملاء', 'Customer table') }[mode]}</b><div style="font-size:11.5px;color:#6B7570">${esc(title)} · ${dateL(new Date().toISOString())}</div></div>
      <div style="margin-inline-start:auto;text-align:end;font-size:11px;color:#6B7570"><b style="display:block;font-size:20px;color:#1D2420">${N(list.length)}</b>${L('رقم', 'numbers')}</div></div>`;
    for (const [g, c, rs] of groups) {
      if (g) h += `<h3><i style="width:9px;height:9px;border-radius:50%;background:${c};display:inline-block"></i>${esc(g)} <span style="color:#6B7570;font-weight:500">(${N(rs.length)})</span></h3>`;
      if (mode === 'list') { h += '<div class="compact">' + rs.map((r) => `<div><span>${nm(r)}</span><span dir="ltr">${esc(r.phone)}</span></div>`).join('') + '</div>'; continue; }
      if (mode === 'calls') { h += `<table><thead><tr><th style="width:24px">#</th><th>${L('الاسم', 'Name')}</th><th style="width:105px">${L('الرقم', 'Number')}</th><th style="width:62px">${L('آخر تواصل', 'Last')}</th><th style="width:30px">${L('ردّ', 'Ans.')}</th><th>${L('النتيجة', 'Result')}</th><th style="width:72px">${L('متابعة يوم', 'Follow-up')}</th></tr></thead><tbody>` + rs.map((r) => `<tr><td>${N(++n)}</td><td><b>${nm(r)}</b>${withNotes && r.notes ? `<div style="color:#6B7570;font-size:10px">${esc(r.notes)}</div>` : ''}</td><td dir="ltr" style="text-align:right">${esc(r.phone)}</td><td>${r.lastAt ? dateL(r.lastAt, { day: 'numeric', month: 'short' }) : '—'}</td><td style="text-align:center"><span class="box"></span></td><td><div class="blank"></div></td><td>${r.followUp && !r.followUp.done ? dateL(r.followUp.at, { day: 'numeric', month: 'short' }) : '<div class="blank"></div>'}</td></tr>`).join('') + '</tbody></table>'; continue; }
      h += `<table><thead><tr><th style="width:24px">#</th><th>${L('الاسم', 'Name')}</th><th style="width:105px">${L('الرقم', 'Number')}</th><th style="width:64px">${L('الدولة', 'Country')}</th><th style="width:62px">${L('آخر تواصل', 'Last')}</th>${byTag ? '' : `<th style="width:80px">${L('التصنيف', 'Label')}</th>`}${withNotes ? `<th>${L('ملاحظات', 'Notes')}</th>` : ''}</tr></thead><tbody>` + rs.map((r) => `<tr><td>${N(++n)}</td><td><b>${nm(r)}</b></td><td dir="ltr" style="text-align:right">${esc(r.phone)}</td><td>${esc(r.countryName || '')}</td><td>${r.lastAt ? dateL(r.lastAt, { day: 'numeric', month: 'short', year: '2-digit' }) : '—'}</td>${byTag ? '' : `<td>${esc(r.tag || '')}</td>`}${withNotes ? `<td>${esc(r.notes || '')}</td>` : ''}</tr>`).join('') + '</tbody></table>';
    }
    h += `<div style="margin-top:12px;font-size:10px;color:#6B7570;text-align:center">${esc(s.businessName)} · ${L('طُبع من واصل', 'Printed from Wasel')}</div>`;
    $('paper').innerHTML = h;
  }
  render();
})();
