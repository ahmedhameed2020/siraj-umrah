// مساحة العمل (نسخة المتصفح): الإعدادات + الأرقام مدموجة عبر السحبات + القوالب
(() => {
  const DB = window.WaselDB;
  const { PRESETS } = window.WaselPresets;
  let ws = null;

  const blank = () => ({ version: 2, configured: false, settings: { businessName: '', logo: '', color: '#1F5C45', sector: 'general', lang: 'ar', theme: 'light', anim: 'first', goalTag: '', categories: [], variables: { 'العرض': '', 'التاريخ': '' } }, records: {}, groups: [], syncs: [], templates: [], campaigns: [] });
  const newId = () => Math.random().toString(36).slice(2, 12);

  // نقرأ من القاعدة كل مرة حتى لا تكتب صفحة مفتوحة فوق تغييرات صفحة أخرى
  async function load() {
    ws = (await DB.get('kv', 'workspace')) || ws || blank();
    if (!ws.campaigns) ws.campaigns = [];
    return ws;
  }
  let t = null;
  // الحفظ فوري: التأجيل كان يُضيع التغيير إذا انتقل المستخدم لصفحة أخرى مباشرة
  function save() { clearTimeout(t); return DB.put('kv', 'workspace', ws); }
  async function backup() {
    if (!ws || !ws.configured) return;
    const list = (await DB.get('kv', 'backups')) || [];
    list.push({ at: new Date().toISOString(), ws: JSON.parse(JSON.stringify(ws)) });
    while (list.length > 5) list.shift();
    await DB.put('kv', 'backups', list);
  }

  async function configure({ businessName, sector, color, logo, lang }) {
    const w = await load();
    const p = PRESETS[sector] || PRESETS.general;
    const changed = w.settings.sector !== sector || !w.configured;
    w.settings.businessName = String(businessName || '').slice(0, 80);
    if (/^#[0-9a-f]{6}$/i.test(color || '')) w.settings.color = color;
    if (typeof logo === 'string' && logo.length < 400000) w.settings.logo = logo;
    w.settings.sector = PRESETS[sector] ? sector : 'general';
    if (lang) w.settings.lang = lang === 'en' ? 'en' : 'ar';
    if (changed) {
      w.settings.categories = p.categories.map((c) => ({ ...c, keywords: [...c.keywords] }));
      w.settings.goalTag = (p.categories.find((c) => /حجز|عميل|مشتر/.test(c.name)) || p.categories[0] || {}).name || '';
      const have = new Set(w.templates.map((x) => x.title));
      for (const x of p.templates) if (!have.has(x.title)) w.templates.push({ id: newId(), ...x });
    }
    w.configured = true;
    await save(true);
    return w.settings;
  }

  async function updateSettings(patch) {
    const w = await load();
    if (Array.isArray(patch.categories)) {
      w.settings.categories = patch.categories.filter((c) => c && c.name).slice(0, 20).map((c) => ({
        name: String(c.name).slice(0, 40), color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : '#8A8F8C',
        keywords: (Array.isArray(c.keywords) ? c.keywords : []).map((k) => String(k).trim()).filter(Boolean).slice(0, 60),
      }));
    }
    if (patch.variables && typeof patch.variables === 'object') w.settings.variables = { ...patch.variables };
    for (const k of ['businessName', 'color', 'logo', 'goalTag']) if (typeof patch[k] === 'string') w.settings[k] = patch[k];
    if (['ar', 'en'].includes(patch.lang)) w.settings.lang = patch.lang;
    if (['light', 'dark', 'auto'].includes(patch.theme)) w.settings.theme = patch.theme;
    if (['first', 'always', 'off'].includes(patch.anim)) w.settings.anim = patch.anim;
    await save();
    return w.settings;
  }

  /** دمج سحب جديد — التصنيفات والملاحظات بتفضل */
  async function mergeSync(prepared, info) {
    const w = await load();
    await backup();
    const now = new Date().toISOString();
    for (const r of Object.values(w.records)) r.isNew = false;
    // تسميات واتساب بيزنس ← تصنيفات (لو مش موجودة)
    for (const l of info.labels || []) {
      if (l.name && !w.settings.categories.some((c) => c.name === l.name)) w.settings.categories.push({ name: l.name.slice(0, 40), color: l.color || '#3D6A9E', keywords: [] });
    }
    let added = 0, updated = 0;
    for (const r of prepared.records) {
      const old = w.records[r.digits];
      const labelTag = (r.labels || [])[0] || '';
      if (!old) {
        w.records[r.digits] = { ...r, tag: labelTag, notes: '', isNew: true, firstSeenAt: now, accounts: [info.account].filter(Boolean), optOut: false, log: [] };
        added++;
      } else {
        old.pushname = r.pushname || old.pushname;
        old.savedName = r.savedName || old.savedName;
        old.isSaved = old.isSaved || r.isSaved;
        old.isBusiness = old.isBusiness || r.isBusiness;
        old.lastAt = Math.max(old.lastAt || 0, r.lastAt || 0);
        old.groups = [...new Set([...(old.groups || []), ...r.groups])];
        if (r.labels && r.labels.length) old.labels = r.labels;
        if (!old.tag && labelTag) old.tag = labelTag;
        if (r.source === 'chat') old.source = 'chat';
        if (info.account && !(old.accounts || []).includes(info.account)) old.accounts = [...(old.accounts || []), info.account];
        if (r.suggested) old.suggested = r.suggested;
        if (r.mstats) old.mstats = { ...r.mstats, firstAt: r.mstats.firstAt || (old.mstats && old.mstats.firstAt) || 0 };
        updated++;
      }
    }
    const gmap = new Map(w.groups.map((g) => [g.name, g]));
    for (const g of prepared.groups) gmap.set(g.name, g);
    w.groups = [...gmap.values()];
    const sync = { at: now, account: info.account || '', added, updated, chats: prepared.meta.chats, hiddenChats: prepared.meta.hiddenChats, classified: !!info.classified, read: !!info.read, labels: (info.labels || []).length };
    w.syncs.push(sync);
    await save(true);
    return sync;
  }

  async function patchRecords(digits, patch) {
    const w = await load();
    let n = 0;
    for (const d of digits) {
      const r = w.records[d]; if (!r) continue;
      if (typeof patch.tag === 'string' && patch.tag !== (r.tag || '')) {
        r.tagLog = (r.tagLog || []).concat({ at: new Date().toISOString(), from: r.tag || '', to: patch.tag.slice(0, 40) }).slice(-40);
        r.tag = patch.tag.slice(0, 40);
      }
      if (typeof patch.notes === 'string') r.notes = patch.notes.slice(0, 500);
      if (typeof patch.optOut === 'boolean') r.optOut = patch.optOut;
      if (patch.acceptSuggestion && r.suggested && r.suggested.tag && !r.tag) {
        r.tagLog = (r.tagLog || []).concat({ at: new Date().toISOString(), from: '', to: r.suggested.tag });
        r.tag = r.suggested.tag;
      }
      if (patch.followUp === null) r.followUp = null;
      else if (patch.followUp && patch.followUp.at) r.followUp = { at: patch.followUp.at, note: String(patch.followUp.note || '').slice(0, 200), done: false, createdAt: new Date().toISOString() };
      if (patch.followDone && r.followUp) { r.followUp.done = true; r.followUp.doneAt = new Date().toISOString(); }
      if (patch.logContact) {
        r.log = (r.log || []).concat({ at: new Date().toISOString(), template: String(patch.logContact).slice(0, 60) }).slice(-30);
        r.lastContactedAt = new Date().toISOString();
      }
      n++;
    }
    await save();
    return n;
  }

  async function saveTemplate(x) {
    const w = await load();
    const clean = { cat: String(x.cat || 'عام').slice(0, 30), title: String(x.title || 'بدون عنوان').slice(0, 60), body: String(x.body || '').slice(0, 2000) };
    const ex = x.id && w.templates.find((y) => y.id === x.id);
    if (ex) Object.assign(ex, clean); else w.templates.push({ id: x.id || newId(), ...clean });
    await save();
    return w.templates;
  }
  async function deleteTemplate(id) { const w = await load(); w.templates = w.templates.filter((x) => x.id !== id); await save(); return w.templates; }
  // ===== الحملات =====
  const ymd = (d) => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  function dayIndex(c, date = new Date()) { return Math.floor((new Date(ymd(date)) - new Date(c.start)) / 864e5); }
  async function createCampaign(x) {
    const w = await load();
    const digits = [...new Set(x.digits || [])].filter((d) => w.records[d] && !w.records[d].optOut);
    const perDay = Math.max(1, Math.min(500, +x.perDay || 30));
    const c = { id: newId(), name: String(x.name || 'حملة').slice(0, 60), createdAt: new Date().toISOString(), start: x.start || ymd(new Date()),
      perDay, templateId: x.templateId || '', goalTag: x.goalTag || w.settings.goalTag || '',
      items: digits.map((d, i) => ({ d, day: Math.floor(i / perDay), status: 'pending', at: null, tagAtStart: w.records[d].tag || '' })), archived: false };
    w.campaigns.unshift(c);
    await save(true);
    return c;
  }
  async function markCampaign(id, digits, status) {
    const w = await load(); const c = w.campaigns.find((x) => x.id === id); if (!c) return null;
    const set = new Set(digits);
    for (const it of c.items) if (set.has(it.d)) { it.status = status; it.at = status === 'pending' ? null : new Date().toISOString(); }
    await save(); return c;
  }
  async function updateCampaign(id, patch) {
    const w = await load(); const c = w.campaigns.find((x) => x.id === id); if (!c) return null;
    if (patch.archived != null) c.archived = !!patch.archived;
    if (patch.perDay) { c.perDay = Math.max(1, Math.min(500, +patch.perDay)); const today = Math.max(0, dayIndex(c)); let i = 0; for (const it of c.items) if (it.status === 'pending') it.day = today + Math.floor(i++ / c.perDay); }
    if (patch.remove) w.campaigns = w.campaigns.filter((x) => x.id !== id);
    await save(); return c;
  }

  async function reset() { await backup(); ws = blank(); await save(true); }
  async function importAll(obj) { ws = obj; await save(true); }

  window.WaselStore = { load, save, configure, updateSettings, mergeSync, patchRecords, saveTemplate, deleteTemplate, reset, importAll, createCampaign, markCampaign, updateCampaign, dayIndex, ymd };
})();
