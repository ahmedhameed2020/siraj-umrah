// جسر بين صفحة واتساب ويب وواجهة «واصل» + زرار صغير عائم جوه واتساب
(() => {
  const pending = new Map();

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== 'wasel-page') return;
    const d = e.data;
    if (d.type === 'status' && pending.has(d.id)) { pending.get(d.id)(d.status); pending.delete(d.id); return; }
    if (['progress', 'chunk', 'done', 'error'].includes(d.type)) {
      chrome.runtime.sendMessage({ type: 'wasel:wa', payload: d }).catch(() => {});
    }
  });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.to !== 'wa') return;
    const id = msg.id || Math.random().toString(36).slice(2);
    if (msg.type === 'status') {
      pending.set(id, sendResponse);
      window.postMessage({ source: 'wasel-bridge', type: 'status', id }, location.origin);
      setTimeout(() => { if (pending.has(id)) { pending.get(id)({ ready: false, reason: 'no_answer' }); pending.delete(id); } }, 3000);
      return true; // رد غير متزامن
    }
    window.postMessage({ source: 'wasel-bridge', type: msg.type, id, opts: msg.opts }, location.origin);
    sendResponse({ ok: true, id });
  });

  // زرار «واصل» العائم
  const btn = document.createElement('button');
  btn.className = 'wasel-fab';
  btn.title = 'افتح واصل';
  btn.innerHTML = '<span class="wasel-dot"></span>واصل';
  btn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'wasel:open' }));
  const add = () => document.body && !document.querySelector('.wasel-fab') && document.body.appendChild(btn);
  add(); setTimeout(add, 4000);
})();
