// الرسائل (اختياري): تحويل + تصنيف مقترح + إحصائيات الرد + تخزين مشفّر (WebCrypto AES-GCM) + بحث
(() => {
  const DB = window.WaselDB;
  const CAP = 1000;
  const KIND = { image: '📷 صورة', video: '🎬 فيديو', ptt: '🎤 رسالة صوتية', audio: '🎵 ملف صوتي', document: '📄 ملف', sticker: '🙂 ستيكر', location: '📍 موقع', vcard: '👤 جهة اتصال', multi_vcard: '👤 جهات اتصال', call_log: '📞 مكالمة', poll_creation: '📊 استطلاع' };

  const norm = (s) => String(s || '').toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

  /** رسائل واتساب الخام ← شكل مختصر {t, me, b?, k?} */
  function compact(raw) {
    const out = [];
    for (const m of raw || []) {
      const isText = m.type === 'chat';
      if (isText && !m.body) continue;
      out.push({ t: m.t, me: !!m.me, ...(m.body ? { b: m.body } : {}), ...(!isText ? { k: KIND[m.type] || '📎 مرفق' } : {}) });
    }
    return out;
  }

  function classify(msgs, rules) {
    rules = (rules || []).filter((r) => r.keywords && r.keywords.length);
    if (!rules.length) return null;
    const text = norm(msgs.filter((m) => !m.me && m.b).map((m) => m.b).join(' \n '));
    let best = null;
    for (const r of rules) {
      let score = 0; const words = [];
      for (const k of r.keywords) {
        const nk = norm(k).trim(); if (!nk) continue;
        let i = 0, n = 0;
        while ((i = text.indexOf(nk, i)) !== -1) { n++; i += nk.length; }
        if (n) { score += n; if (words.length < 3) words.push(k); }
      }
      if (score && (!best || score > best.score)) best = { tag: r.name, score, words };
    }
    return best;
  }

  function statsOf(list, capped) {
    if (!list.length) return null;
    const inC = list.filter((m) => !m.me).length, last = list[list.length - 1];
    const gaps = []; let waitingFrom = null;
    for (const m of list) {
      if (!m.me && waitingFrom === null) waitingFrom = m.t;
      if (m.me && waitingFrom !== null) { gaps.push(m.t - waitingFrom); waitingFrom = null; }
    }
    gaps.sort((a, b) => a - b);
    const rev = [...list].reverse(), lastIn = rev.find((m) => !m.me), lastOut = rev.find((m) => m.me);
    return {
      msgCount: list.length, capped: !!capped, inCount: inC, outCount: list.length - inC,
      firstAt: capped ? 0 : list[0].t, lastInAt: lastIn ? lastIn.t : 0, lastOutAt: lastOut ? lastOut.t : 0,
      awaiting: !last.me ? { since: waitingFrom || last.t } : null,
      replyMedianMin: gaps.length ? Math.round(gaps[Math.floor(gaps.length / 2)] / 60) : null,
    };
  }

  // ===== التشفير =====
  let keyP = null;
  function key() {
    if (keyP) return keyP;
    keyP = (async () => {
      let k = await DB.get('kv', 'msgKey');
      if (!k) { k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await DB.put('kv', 'msgKey', k); }
      return k;
    })();
    return keyP;
  }
  const enc = new TextEncoder(), dec = new TextDecoder();
  async function seal(obj) { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), enc.encode(JSON.stringify(obj))) }; }
  async function open(box) { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, await key(), box.data))); }

  let cache = null; const dirty = new Set();
  async function load() {
    if (cache) return cache;
    cache = {};
    const keys = await DB.keys('msgs');
    for (const d of keys) { try { cache[d] = await open(await DB.get('msgs', d)); } catch (_) {} }
    return cache;
  }
  async function merge(digits, msgs) {
    const all = await load();
    const old = all[digits] || [];
    const seen = new Set(old.map((m) => m.t + '|' + (m.me ? 1 : 0) + '|' + (m.b || m.k)));
    for (const m of msgs) { const id = m.t + '|' + (m.me ? 1 : 0) + '|' + (m.b || m.k); if (!seen.has(id)) { old.push(m); seen.add(id); } }
    old.sort((a, b) => a.t - b.t);
    all[digits] = old.slice(-CAP); dirty.add(digits);
  }
  async function save() {
    const entries = [];
    for (const d of dirty) entries.push([d, await seal(cache[d])]);
    await DB.putMany('msgs', entries); dirty.clear();
  }
  async function get(digits, limit = 40, before = Infinity) {
    const all = await load(); const list = (all[digits] || []).filter((m) => m.t < before);
    return { messages: list.slice(-limit), more: list.length > limit, total: (all[digits] || []).length };
  }
  async function search(q, who = 'any') {
    const nq = norm(q).trim(); if (nq.length < 2) return [];
    const out = [];
    for (const [d, list] of Object.entries(await load())) {
      let hits = 0, last = null;
      for (const m of list) {
        if (!m.b || (who === 'them' && m.me) || (who === 'me' && !m.me)) continue;
        if (norm(m.b).includes(nq)) { hits++; last = m; }
      }
      if (hits) { const i = Math.max(0, norm(last.b).indexOf(nq) - 30); out.push({ digits: d, hits, at: last.t, me: !!last.me, snippet: (i ? '…' : '') + last.b.slice(i, i + 110) + (last.b.length > i + 110 ? '…' : '') }); }
    }
    return out.sort((a, b) => b.at - a.at);
  }
  async function info() { const all = await load(); let n = 0; for (const l of Object.values(all)) n += l.length; return { contacts: Object.keys(all).length, messages: n, bytes: 0 }; }
  async function clear() { cache = {}; dirty.clear(); await DB.clear('msgs'); }

  window.WaselMessages = { norm, compact, classify, statsOf, merge, save, get, search, info, clear, load };
})();
