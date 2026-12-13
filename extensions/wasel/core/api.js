// واجهة برمجية محلية بنفس مسارات نسخة البرنامج — الصفحات بتكلمها بدل السيرفر
(() => {
  const S = window.WaselStore, M = window.WaselMessages, B = window.WaselBuild, P = window.WaselPresets;

  async function handle(path, data) {
    const u = new URL(path, 'http://x'), p = u.pathname, q = u.searchParams, post = data !== undefined;
    const ws = await S.load();
    switch (p) {
      case '/api/state': {
        const recs = Object.values(ws.records);
        const end = new Date(); end.setHours(23, 59, 59, 999);
        return { configured: ws.configured, settings: ws.settings, presets: P.presetList(), total: recs.length, tagged: recs.filter((r) => r.tag).length, lastSync: ws.syncs[ws.syncs.length - 1] || null,
          waiting: recs.filter((r) => r.mstats && r.mstats.awaiting && !r.optOut).length,
          due: recs.filter((r) => r.followUp && !r.followUp.done && Date.parse(r.followUp.at) <= end.getTime()).length };
      }
      case '/api/setup': return S.configure(data);
      case '/api/settings': return S.updateSettings(data);
      case '/api/reset': if (data && data.confirm === 'مسح') { await S.reset(); await M.clear(); return { ok: true }; } throw new Error('confirm');
      case '/api/data': return { settings: ws.settings, records: Object.values(ws.records), groups: ws.groups, syncs: ws.syncs, campaigns: ws.campaigns, templates: ws.templates };
      case '/api/campaigns': return post ? S.createCampaign(data) : ws.campaigns;
      case '/api/campaigns/mark': return S.markCampaign(data.id, data.digits || [], data.status);
      case '/api/campaigns/update': return S.updateCampaign(data.id, data);
      case '/api/records': return { ok: true, updated: await S.patchRecords(Array.isArray(data.digits) ? data.digits : [], data) };
      case '/api/templates': return post ? S.saveTemplate(data) : ws.templates;
      case '/api/templates/delete': return S.deleteTemplate(data.id);
      case '/api/messages': return M.get(q.get('d') || '', Math.min(+q.get('limit') || 40, 300), +q.get('before') || Infinity);
      case '/api/msgsearch': return (await M.search(q.get('q') || '', q.get('who') || 'any')).slice(0, 2000);
      case '/api/messages/info': return M.info();
      case '/api/messages/clear': await M.clear(); return { ok: true };
      case '/api/export': return exportFile(ws, data);
      case '/api/backup': return { blob: new Blob([JSON.stringify({ wasel: 1, at: new Date().toISOString(), workspace: ws, messages: await M.load() })], { type: 'application/json' }), name: safe(ws.settings.businessName) + '-نسخة-احتياطية-' + new Date().toISOString().slice(0, 10) + '.json' };
      case '/api/restore': {
        const o = data && data.wasel ? data : null; if (!o || !o.workspace) throw new Error('الملف ده مش نسخة احتياطية من واصل');
        await S.importAll(o.workspace); await M.clear();
        for (const [d, list] of Object.entries(o.messages || {})) await M.merge(d, list);
        await M.save(); return { ok: true, total: Object.keys(o.workspace.records || {}).length };
      }
    }
    throw new Error('مسار غير معروف: ' + p);
  }

  const safe = (s) => String(s || 'جهات-الاتصال').replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '-') || 'جهات-الاتصال';

  async function exportFile(ws, b) {
    const all = Object.values(ws.records).sort((a, c) => (c.lastAt || 0) - (a.lastAt || 0));
    const set = Array.isArray(b.digits) ? new Set(b.digits) : null;
    const recs = set ? all.filter((r) => set.has(r.digits)) : all;
    const base = safe(ws.settings.businessName) + '-' + new Date().toISOString().slice(0, 10) + (set ? '-مختار' : '');
    if (b.format === 'csv') return { blob: B.writeCsv(recs), name: base + '.csv' };
    if (b.format === 'vcf') return { blob: B.writeVcf(recs, b.prefix || ''), name: base + '.vcf' };
    return { blob: await B.writeExcel({ settings: ws.settings, records: recs, groups: set ? [] : ws.groups, title: set ? (b.title || '') : '' }), name: base + '.xlsx' };
  }

  // ================= السحب من تاب واتساب ويب =================
  const Sync = {
    async findTab() { const t = await chrome.tabs.query({ url: 'https://web.whatsapp.com/*' }); return t[0] || null; },
    async status(tab) {
      try { return await chrome.tabs.sendMessage(tab.id, { to: 'wa', type: 'status' }); }
      catch (_) { return { ready: false, reason: 'no_script' }; }
    },
    async openWa() { const t = await this.findTab(); if (t) { await chrome.tabs.update(t.id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); return t; } return chrome.tabs.create({ url: 'https://web.whatsapp.com/' }); },
    async reloadWa() { const t = await this.findTab(); if (t) await chrome.tabs.reload(t.id); },
    async cancel() { const t = await this.findTab(); if (t) chrome.tabs.sendMessage(t.id, { to: 'wa', type: 'cancel' }).catch(() => {}); },

    /** يبدأ السحب، ويرجّع Promise بملخص الدمج */
    run(opts, onEvent) {
      return new Promise(async (resolve, reject) => {
        const tab = await this.findTab();
        if (!tab) return reject(new Error('افتح واتساب ويب الأول'));
        const id = 'x' + Date.now();
        const contacts = [];
        const limit = Math.min(Math.max(+opts.limit || 60, 10), 1000);
        const onMsg = async (msg) => {
          if (!msg || msg.type !== 'wasel:wa' || !msg.payload || msg.payload.id !== id) return;
          const d = msg.payload;
          if (d.type === 'progress') onEvent(d);
          if (d.type === 'chunk') contacts.push(...d.contacts);
          if (d.type === 'error') { chrome.runtime.onMessage.removeListener(onMsg); reject(new Error(d.message)); }
          if (d.type === 'done') {
            chrome.runtime.onMessage.removeListener(onMsg);
            try {
              onEvent({ stage: 'building' });
              const ws = await S.load();
              let withText = 0;
              for (const c of contacts) {
                if (!c.msgs) continue;
                const list = M.compact(c.msgs);
                c.mstats = M.statsOf(list, c.msgs.length >= limit * 0.9);
                if (opts.classify) { const s = M.classify(list, ws.settings.categories); if (s) c.suggested = s; }
                if (opts.saveText && list.length) { await M.merge(c.digits, list); withText++; }
                delete c.msgs;
              }
              if (withText) { onEvent({ stage: 'saving', count: withText }); await M.save(); }
              const raw = { contacts: [...contacts, ...Array.from({ length: d.hiddenChats || 0 }, () => ({ digits: null }))], groups: d.groups, ownerDigits: d.ownerDigits };
              const sync = await S.mergeSync(B.prepare(raw), { account: d.ownerDigits ? '+' + d.ownerDigits : '', classified: !!opts.classify && d.read, read: d.read, labels: d.labels });
              resolve({ sync, total: Object.keys((await S.load()).records).length });
            } catch (e) { reject(e); }
          }
        };
        chrome.runtime.onMessage.addListener(onMsg);
        try { await chrome.tabs.sendMessage(tab.id, { to: 'wa', type: 'extract', id, opts: { read: !!opts.read, limit } }); }
        catch (e) { chrome.runtime.onMessage.removeListener(onMsg); reject(new Error('محتاج تعمل تحديث لصفحة واتساب ويب مرة واحدة بعد تثبيت الإضافة')); }
      });
    },

    /** يفتح محادثة في تاب واتساب ويب والرسالة مكتوبة */
    async openChat(digits, text) {
      const url = 'https://web.whatsapp.com/send?phone=' + digits + (text ? '&text=' + encodeURIComponent(text) : '');
      const t = await this.findTab();
      if (t) { await chrome.tabs.update(t.id, { url, active: true }); await chrome.windows.update(t.windowId, { focused: true }); }
      else await chrome.tabs.create({ url });
    },
  };

  window.WaselAPI = { handle, Sync };
})();
