// «واصل» — يشتغل جوه صفحة واتساب ويب (MAIN world). بيقرا بس: قايمة المحادثات، الأسماء، التسميات، والرسائل لو اتطلبت.
// مابيبعتش أي رسالة ومابيغيرش أي حاجة في الحساب.
(() => {
  if (window.__waselInjected) return;
  window.__waselInjected = true;

  const SRC_IN = 'wasel-bridge', SRC_OUT = 'wasel-page';
  const post = (type, data = {}, id) => window.postMessage({ source: SRC_OUT, type, id, ...data }, location.origin);
  const req = (name) => { try { return window.require(name); } catch (_) { return null; } };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const withTimeout = (p, ms) => Promise.race([p, sleep(ms).then(() => null)]);

  const SKIP = new Set(['e2e_notification', 'notification_template', 'gp2', 'protocol', 'ciphertext', 'notification', 'broadcast_notification', 'revoked', 'unknown', 'debug', 'call_log_internal']);

  function col() { const c = req('WAWebCollections'); return c && c.Chat ? c : null; }

  function status() {
    const C = col();
    if (typeof window.require !== 'function') return { ready: false, reason: 'loading' };
    if (!C) return { ready: false, reason: 'loading' };
    const sock = req('WAWebSocketModel');
    const state = sock && sock.Socket ? sock.Socket.state : null;
    const chats = C.Chat.getModelsArray().length;
    if (state && /UNPAIRED/.test(state)) return { ready: false, reason: 'logged_out', state };
    const me = meDigits();
    return { ready: chats > 0, reason: chats ? 'ok' : 'syncing', state, chats, me, labels: C.Label ? C.Label.getModelsArray().length : 0 };
  }

  function meDigits() {
    const conn = req('WAWebConnModel');
    const wid = conn && conn.Conn && conn.Conn.wid;
    if (wid && wid.user) return wid.user;
    const mu = req('WAWebUserPrefsMeUser');
    try { const w = mu && mu.getMeUser && mu.getMeUser(); return w ? w.user : ''; } catch (_) { return ''; }
  }

  // أي معرّف (رقم أو LID مخفي) ← رقم موبايل لو ممكن
  function digitsOf(wid, contact) {
    if (!wid) return null;
    const server = wid.server;
    if (server === 'c.us' || server === 's.whatsapp.net') return wid.user;
    if (server === 'lid') {
      try { const p = req('WAWebApiContact').getPhoneNumber(wid); if (p && p.user) return p.user; } catch (_) {}
      try { const p = req('WAWebLidMigrationUtils').toPn(wid); if (p && p.user && p.server !== 'lid') return p.user; } catch (_) {}
      if (contact && contact.phoneNumber && contact.phoneNumber.user) return contact.phoneNumber.user;
    }
    return null;
  }

  function contactInfo(C, wid) {
    let c = null;
    try { c = C.Contact.get(wid); } catch (_) {}
    if (!c) return { pushname: '', savedName: '', isMyContact: false, isBusiness: false, contact: null };
    const G = req('WAWebContactGetters'), FG = req('WAWebFrontendContactGetters');
    const safe = (f, d) => { try { const v = f(); return v == null ? d : v; } catch (_) { return d; } };
    const isMy = safe(() => FG.getIsMyContact(c), !!c.isMyContact);
    return {
      contact: c,
      pushname: safe(() => G.getPushname(c), c.pushname || '') || '',
      savedName: isMy ? (safe(() => G.getName(c), c.name || '') || '') : '',
      isMyContact: !!isMy,
      isBusiness: !!(c.isBusiness || c.isEnterprise),
    };
  }

  async function readMessages(chat, limit) {
    let msgs = [];
    try { msgs = chat.msgs.getModelsArray().slice(); } catch (_) { return []; }
    const L = req('WAWebChatLoadMessages');
    let guard = 0;
    while (msgs.length < limit && L && L.loadEarlierMsgs && guard++ < 60) {
      let more = null;
      try { more = await withTimeout(L.loadEarlierMsgs({ chat }), 8000); } catch (_) { more = null; }
      if (!more || !more.length) break;
      msgs = [...more, ...msgs];
    }
    msgs.sort((a, b) => a.t - b.t);
    const out = [];
    for (const m of msgs.slice(-limit)) {
      if (!m || m.isNotification || SKIP.has(m.type) || !m.t) continue;
      const fromMe = !!(m.id && m.id.fromMe);
      const body = m.type === 'chat' ? (m.body || '') : (m.caption || '');
      out.push({ t: m.t, me: fromMe, type: m.type, body: String(body || '').slice(0, 4000) });
    }
    return out;
  }

  let running = false, cancel = false;

  async function extract(opts, id) {
    if (running) return post('error', { message: 'فيه سحب شغال بالفعل' }, id);
    running = true; cancel = false;
    try {
      const C = col();
      if (!C) throw new Error('واتساب ويب لسه مفتحش أو اتحدّث بشكل مختلف. حدّث الصفحة وجرّب تاني.');
      const me = meDigits();
      // نستنى المزامنة تخلص
      let prev = -1, stable = 0;
      for (let i = 0; i < 20 && stable < 2; i++) {
        const n = C.Chat.getModelsArray().length;
        stable = n === prev ? stable + 1 : 0; prev = n;
        post('progress', { stage: 'sync', count: n }, id);
        await sleep(1500);
      }
      const labels = C.Label ? C.Label.getModelsArray().map((l) => ({ id: l.id, name: l.name, color: l.hexColor || null })) : [];
      const labelName = new Map(labels.map((l) => [String(l.id), l.name]));

      const all = C.Chat.getModelsArray().filter((c) => c && c.id && !['broadcast', 'newsletter'].includes(c.id.server) && c.id.user !== 'status');
      const singles = all.filter((c) => !c.groupMetadata && c.id.server !== 'g.us');
      const groups = all.filter((c) => c.groupMetadata || c.id.server === 'g.us');
      const read = !!opts.read, limit = Math.min(Math.max(+opts.limit || 60, 10), 1000);

      let done = 0, hidden = 0, batch = [];
      const flush = () => { if (batch.length) { post('chunk', { contacts: batch }, id); batch = []; } };
      for (const chat of singles) {
        if (cancel) throw new Error('اتلغى');
        const info = contactInfo(C, chat.id);
        const digits = digitsOf(chat.id, info.contact);
        if (!digits || digits === me) { hidden += digits ? 0 : 1; done++; continue; }
        const rec = {
          digits, pushname: info.pushname, savedName: info.savedName, isMyContact: info.isMyContact, isBusiness: info.isBusiness,
          lastAt: chat.t || 0, archived: !!chat.archive,
          labels: (chat.labels || []).map((x) => labelName.get(String(x))).filter(Boolean),
        };
        if (read) rec.msgs = await readMessages(chat, limit);
        batch.push(rec);
        if (batch.length >= (read ? 40 : 200)) flush();
        if (++done % 10 === 0 || done === singles.length) post('progress', { stage: 'contacts', done, total: singles.length, read }, id);
        if (read && done % 5 === 0) await sleep(0);
      }
      flush();

      post('progress', { stage: 'groups', total: groups.length }, id);
      const GM = C.GroupMetadata || C.WAWebGroupMetadataCollection;
      const groupOut = [];
      for (const g of groups) {
        if (cancel) throw new Error('اتلغى');
        try { if (GM && GM.update) await withTimeout(GM.update(g.id), 4000); } catch (_) {}
        let parts = [];
        try { parts = g.groupMetadata && g.groupMetadata.participants ? g.groupMetadata.participants.getModelsArray() : []; } catch (_) {}
        const ds = parts.map((p) => digitsOf(p.id, null));
        groupOut.push({ name: g.formattedTitle || g.name || (g.groupMetadata && g.groupMetadata.subject) || 'بدون اسم', participants: ds.filter(Boolean), hidden: ds.filter((x) => !x).length, lastAt: g.t || 0 });
      }
      post('done', { groups: groupOut, ownerDigits: me, hiddenChats: hidden, labels, read }, id);
    } catch (e) {
      post('error', { message: (e && e.message) || String(e) }, id);
    } finally { running = false; }
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== SRC_IN) return;
    const { type, id, opts } = e.data;
    if (type === 'status') post('status', { status: status() }, id);
    if (type === 'extract') extract(opts || {}, id);
    if (type === 'cancel') cancel = true;
  });
  post('hello', { status: status() });
})();
