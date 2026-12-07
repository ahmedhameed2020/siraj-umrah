// The toolbar dashboard: each trip's visa pilgrims by where they stand, from sirajumrah.com.
const main = document.getElementById('main')
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const ERRORS = { signed_out: 'سجّل دخولك في لوحة سراج الحرمين على sirajumrah.com في هذا المتصفح، ثم افتح هذه النافذة مرة أخرى.', forbidden: 'حسابك لا يملك صلاحية تقديم التأشيرات.', visa_centre_off: 'مركز التأشيرات متوقف.' }
const PARTS = [['issued', 'صدرت'], ['submitted', 'قُدِّمت'], ['queued', 'مجهّزة'], ['failed', 'تعثّرت'], ['none', 'لم تُجهَّز']]

chrome.runtime.sendMessage({ type: 'api', query: '?summary=1' }, (r) => {
  if (!r || r.error) { main.innerHTML = `<p class="note bad">${esc(ERRORS[r?.error] ?? 'تعذّر الاتصال بسراج الحرمين.')}</p>`; return }
  document.getElementById('who').textContent = r.staff ?? ''
  if (!r.trips.length) { main.innerHTML = '<p class="note">لا توجد رحلات قادمة فيها معتمرون بخدمة التأشيرة.</p>'; return }
  main.innerHTML = r.trips.map((t) => {
    const n = { ...t, failed: t.failed + t.rejected }
    const done = t.issued
    return `<section class="trip">
      <h2>${esc(t.name)} <span>${esc(t.depart_date)} · صدرت ${done} من ${t.total}</span></h2>
      <div class="bar" role="img" aria-label="صدرت ${t.issued} من ${t.total}">${PARTS.map(([k]) => n[k] ? `<i class="${k}" style="width:${(n[k] / t.total) * 100}%"></i>` : '').join('')}</div>
      <dl>${PARTS.map(([k, label]) => `<div><dt class="${k}"></dt><dd>${label} <b>${n[k]}</b></dd></div>`).join('')}</dl>
      <div class="links"><a href="https://sirajumrah.com/admin/visa?trip=${encodeURIComponent(t.id)}" target="_blank" rel="noopener">افتح الرحلة في مركز التأشيرات</a></div>
    </section>`
  }).join('')
})
