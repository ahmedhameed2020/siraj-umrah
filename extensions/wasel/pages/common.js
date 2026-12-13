// الهيكل المشترك لكل الصفحات: الشريط العلوي، المظهر، اللغة، الحركة، وأدوات صغيرة
(() => { try { const t = localStorage.getItem('wasel_theme'); if (t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.dataset.theme = 'dark'; } catch (_) {} })();

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = 86400;
const nowSec = () => Date.now() / 1000;
const N = (n, opts) => new Intl.NumberFormat(I18N.locale, opts).format(n || 0);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

function rel(sec) {
  if (!sec) return '—';
  const rtf = new Intl.RelativeTimeFormat(I18N.locale, { numeric: 'auto' });
  const s = sec - nowSec();
  if (s > -3600) return rtf.format(Math.round(s / 60) || -1, 'minute');
  if (s > -DAY) return rtf.format(Math.round(s / 3600), 'hour');
  if (s > -30 * DAY && s < 30 * DAY) return rtf.format(Math.round(s / DAY), 'day');
  if (s > -365 * DAY) return rtf.format(Math.round(s / (30 * DAY)), 'month');
  return rtf.format(Math.round(s / (365 * DAY)), 'year');
}
function dateL(v, opts = { day: 'numeric', month: 'long', year: 'numeric' }) {
  if (!v) return '';
  return new Date(typeof v === 'number' ? v * 1000 : v).toLocaleDateString(I18N.locale, opts);
}
const toSec = (iso) => (iso ? Date.parse(iso) / 1000 : 0);

async function api(path, data) { return WaselAPI.handle(path, data); }
function downloadBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function toast(t) {
  let el = $('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = t; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 2000);
}

// ---------- العملاء ----------
const AVC = ['#1F5C45', '#3D6A9E', '#8A3A1E', '#6B2D5C', '#0F6E6E', '#7A5B1E', '#2F3B45', '#9B2C35'];
const nameOf = (r) => r.savedName || r.pushname || '';
const avColor = (r) => AVC[[...String(r.digits)].reduce((s, c) => s + +c, 0) % AVC.length];
const initials = (r) => { const n = nameOf(r).replace(/^(أبو|ابو|أم|ام)\s+/, '').trim(); return n ? n.charAt(0).toUpperCase() : '#'; };
const avatar = (r, cls = '') => `<div class="av ${cls}" style="background:${avColor(r)}">${esc(initials(r))}</div>`;
const flagImg = (cc, cls = '') => (cc ? `<img class="flag ${cls}" src="../lib/flags/${esc(cc.toLowerCase())}.svg" alt="" loading="lazy">` : '');
let SETTINGS = null;
const catColor = (name) => ((SETTINGS && SETTINGS.categories || []).find((c) => c.name === name) || {}).color || '#8A928E';
const tagPill = (name) => (name ? `<span class="tag" style="--c:${catColor(name)}">${esc(name)}</span>` : `<span class="tag" style="--c:#8A928E">${L('بلا تصنيف', 'No label')}</span>`);
const awaiting = (r) => (r.mstats && r.mstats.awaiting && !r.optOut ? r.mstats.awaiting : null);
const due = (r) => (r.followUp && !r.followUp.done ? r.followUp : null);
const isDue = (r) => { const f = due(r); return f && Date.parse(f.at) <= endOfToday(); };
const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); };

function fillTemplate(body, rec, s) {
  const name = (rec && nameOf(rec)) || '';
  const vars = { 'الاسم': name || L('أخي الكريم', 'there'), 'النشاط': s.businessName || '', ...(s.variables || {}) };
  return String(body || '').replace(/\{([^{}]{1,30})\}/g, (m, k) => (k in vars && vars[k] !== '' ? vars[k] : m));
}

// يعدّ الرقم من الصفر لقيمته
function countUp(el, target, ms = 1200) {
  if (!el) return;
  if (!document.documentElement.classList.contains('anim')) { el.textContent = N(target); return; }
  const t0 = performance.now();
  const step = (t) => { const p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3); el.textContent = N(Math.round(target * e)); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

// ---------- الهيكل ----------
const ICON = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>',
  excel: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 3v18M15 3v18"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  tpl: '<path d="M4 4h16v12H5l-1 4z"/><path d="M8 9h8M8 12h5"/>',
  tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  print: '<path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2"/><rect x="6" y="14" width="12" height="7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
};
const icon = (k, s = 18, w = 2) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ''}</svg>`;

/** يجهّز الصفحة: الإعدادات، اللغة، المظهر، الحركة، والشريط العلوي */
async function boot(active) {
  const st = await api('/api/state');
  SETTINGS = st.settings;
  const s = st.settings;
  if (!st.configured && !/setup\.html$/.test(location.pathname)) { location.href = 'setup.html'; throw new Error('setup'); }
  if (s.lang && s.lang !== I18N.lang) I18N.set(s.lang);
  if (s.color) document.documentElement.style.setProperty('--brand', s.color);
  const theme = s.theme || 'light';
  try { localStorage.setItem('wasel_theme', theme); } catch (_) {}
  document.documentElement.dataset.theme = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : '';
  // الحركة الكاملة أول مرة في اليوم
  let animate = s.anim === 'always';
  if ((s.anim || 'first') === 'first') { try { const d = new Date().toDateString(); animate = localStorage.getItem('wasel_anim_' + active) !== d; localStorage.setItem('wasel_anim_' + active, d); } catch (_) { animate = true; } }
  document.documentElement.classList.toggle('anim', animate);
  document.title = document.title + ' — ' + (s.businessName || L('واصل', 'Wasel'));
  const top = $('top');
  if (top && active) {
    const tabs = [['home', L('الرئيسية', 'Home')], ['customers', L('العملاء', 'Customers')], ['messages', L('الرسائل', 'Messages')], ['campaigns', L('الحملات', 'Campaigns')], ['reports', L('التقارير', 'Reports')], ['templates', L('القوالب', 'Templates')], ['settings', L('الإعدادات', 'Settings')]];
    top.className = 'topbar';
    top.innerHTML = `<a href="home.html" class="logo">${s.logo ? `<img src="${s.logo}" alt="">` : esc((s.businessName || 'و').trim().charAt(0))}</a>
      <div class="biz"><b>${esc(s.businessName || L('واصل', 'Wasel'))}</b><small>${L('واصل · من واتساب إلى عملاء مرتّبين', 'Wasel · WhatsApp to CRM')}</small></div>
      <nav class="nav">${tabs.map(([k, t]) => `<a href="${k}.html" class="${k === active ? 'on' : ''}">${t}${k === 'customers' && st.waiting ? `<span class="badge">${N(st.waiting)}</span>` : ''}</a>`).join('')}</nav>
      <button class="ib" id="themeBtn" title="${L('المظهر', 'Theme')}">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button>
      <div class="seg" id="langSeg"><button data-l="ar" class="${I18N.lang === 'ar' ? 'on' : ''}">عربي</button><button data-l="en" class="${I18N.lang === 'en' ? 'on' : ''}">EN</button></div>`;
    $('themeBtn').onclick = async () => { await api('/api/settings', { theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' }); location.reload(); };
    $('langSeg').onclick = async (e) => { const l = e.target.dataset.l; if (!l || l === I18N.lang) return; I18N.set(l); await api('/api/settings', { lang: l }); location.reload(); };
  }
  return { st, s, animate };
}
