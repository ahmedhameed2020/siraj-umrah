// يفتح واجهة «واصل»، ويذكّرك بالمتابعات المستحقة (شارة على الأيقونة + تنبيه مرة في اليوم)
const page = (p) => chrome.runtime.getURL('pages/' + p);

async function openApp(p) {
  const url = page(p || 'home.html');
  const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL('pages/*') });
  if (tabs.length) {
    await chrome.tabs.update(tabs[0].id, { active: true, ...(p ? { url } : {}) });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  } else await chrome.tabs.create({ url });
}

chrome.action.onClicked.addListener(() => openApp());
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'wasel:open') openApp(msg.page);
  if (msg && msg.type === 'wasel:refresh-badge') checkDue(false);
});
chrome.runtime.onInstalled.addListener((d) => {
  chrome.alarms.create('due', { periodInMinutes: 30, delayInMinutes: 1 });
  if (d.reason === 'install') openApp('setup.html');
});
chrome.runtime.onStartup.addListener(() => chrome.alarms.create('due', { periodInMinutes: 30, delayInMinutes: 1 }));
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'due') checkDue(true); });
chrome.notifications.onClicked.addListener(() => openApp('customers.html#due'));

function readWorkspace() {
  return new Promise((resolve) => {
    const r = indexedDB.open('wasel', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('msgs'); };
    r.onerror = () => resolve(null);
    r.onsuccess = () => {
      try {
        const g = r.result.transaction('kv', 'readonly').objectStore('kv').get('workspace');
        g.onsuccess = () => resolve(g.result || null); g.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    };
  });
}

async function checkDue(notify) {
  const ws = await readWorkspace();
  if (!ws || !ws.records) return;
  const end = new Date(); end.setHours(23, 59, 59, 999);
  const recs = Object.values(ws.records);
  const due = recs.filter((r) => r.followUp && !r.followUp.done && Date.parse(r.followUp.at) <= end.getTime());
  chrome.action.setBadgeText({ text: due.length ? String(due.length) : '' });
  chrome.action.setBadgeBackgroundColor({ color: '#C2532F' });
  if (!notify || !due.length) return;
  const today = new Date().toDateString();
  const { notifiedDay } = await chrome.storage.local.get('notifiedDay');
  if (notifiedDay === today || new Date().getHours() < 9) return;
  await chrome.storage.local.set({ notifiedDay: today });
  const ar = (ws.settings && ws.settings.lang) !== 'en';
  const names = due.slice(0, 3).map((r) => r.savedName || r.pushname || '+' + r.digits).join(ar ? '، ' : ', ');
  chrome.notifications.create('due-' + today, {
    type: 'basic', iconUrl: 'icons/128.png',
    title: ar ? `لديك ${due.length} متابعة اليوم` : `You have ${due.length} follow-ups today`,
    message: names + (due.length > 3 ? (ar ? ' وغيرهم' : ' and more') : ''),
    priority: 1,
  });
}
