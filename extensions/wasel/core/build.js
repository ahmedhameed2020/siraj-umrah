// تجهيز البيانات الخام + كتابة Excel و CSV (أرقام وأسماء وتواريخ فقط — لا يوجد أي نص رسائل)
(() => {
const ExcelJS = window.ExcelJS;
const { parsePhoneNumberFromString } = window.libphonenumber;

const regionAr = new Intl.DisplayNames(['ar'], { type: 'region' });

function phoneInfo(digits) {
  const p = parsePhoneNumberFromString('+' + digits);
  const country = p && p.country ? p.country : '';
  let countryName = '';
  try { countryName = country ? regionAr.of(country) : ''; } catch (_) { countryName = country; }
  return {
    e164: '+' + digits, phone: p ? p.formatInternational() : '+' + digits, country,
    countryName: countryName || 'غير معروف', valid: p ? p.isValid() : false,
  };
}

/** الخام (من السحب) ← سجلات موحدة */
function prepare(data) {
  const memberMap = new Map();
  let hiddenMembers = 0;
  for (const g of data.groups) {
    hiddenMembers += g.hidden || 0;
    for (const d of g.participants) {
      if (!d || d === data.ownerDigits) continue;
      if (!memberMap.has(d)) memberMap.set(d, new Set());
      memberMap.get(d).add(g.name || 'بدون اسم');
    }
  }
  const hiddenChats = data.contacts.filter((c) => !c.digits).length;
  const records = []; const seen = new Set();
  for (const c of data.contacts) {
    if (!c.digits || seen.has(c.digits)) continue;
    seen.add(c.digits);
    const rec = {
      digits: c.digits, ...phoneInfo(c.digits), pushname: c.pushname || '', savedName: c.savedName || '',
      isSaved: !!c.isMyContact, isBusiness: !!c.isBusiness, lastAt: c.lastAt || 0, archived: !!c.archived,
      groups: memberMap.has(c.digits) ? [...memberMap.get(c.digits)] : [], source: 'chat',
    };
    if (c.suggested) rec.suggested = c.suggested;
    if (c.mstats) rec.mstats = c.mstats;
    if (c.labels && c.labels.length) rec.labels = c.labels;
    records.push(rec);
  }
  for (const [d, set] of memberMap) {
    if (seen.has(d)) continue; seen.add(d);
    records.push({ digits: d, ...phoneInfo(d), pushname: '', savedName: '', isSaved: false, isBusiness: false, lastAt: 0, archived: false, groups: [...set], source: 'group' });
  }
  return {
    meta: { hiddenChats, hiddenMembers, chats: records.filter((r) => r.source === 'chat').length },
    records,
    groups: data.groups.map((g) => ({ name: g.name || 'بدون اسم', count: g.participants.length + (g.hidden || 0), hidden: g.hidden || 0, lastAt: g.lastAt || 0 })),
  };
}

const argb = (hex) => 'FF' + String(hex || '#1F5C45').replace('#', '').toUpperCase();
const toDate = (s) => (s ? new Date(s * 1000) : null);

function styleHeader(row, color) {
  row.height = 26;
  row.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Arial', size: 11 };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
}
function zebra(ws) {
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    row.font = { name: 'Arial', size: 10 };
    row.alignment = { vertical: 'middle' };
    if (r % 2 === 0) row.eachCell({ includeEmpty: true }, (c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF6F4EE' } }; });
  }
}

async function writeExcel({ settings, records, groups, title }) {
  const main = argb(settings.color);
  const cats = settings.categories.map((c) => c.name);
  const wb = new ExcelJS.Workbook();
  wb.creator = settings.businessName || 'واصل';

  const wsum = wb.addWorksheet('ملخص', { views: [{ rightToLeft: true }] });
  const ws = wb.addWorksheet('الأرقام', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }], properties: { tabColor: { argb: main } } });
  ws.columns = [
    { header: 'م', key: 'n', width: 6 },
    { header: 'الاسم', key: 'name', width: 24 },
    { header: 'الاسم في واتساب', key: 'pushname', width: 22 },
    { header: 'الرقم', key: 'phone', width: 20 },
    { header: 'الدولة', key: 'country', width: 15 },
    { header: 'آخر تواصل', key: 'last', width: 13 },
    { header: 'التصنيف', key: 'tag', width: 16 },
    { header: 'تصنيف مقترح', key: 'sug', width: 16 },
    { header: 'ملاحظات', key: 'notes', width: 30 },
    { header: 'محفوظ؟', key: 'isSaved', width: 9 },
    { header: 'المصدر', key: 'source', width: 10 },
    { header: 'القروبات', key: 'groups', width: 26 },
    { header: 'آخر رسالة منّا', key: 'contacted', width: 14 },
    { header: 'مستني رد', key: 'await', width: 11 },
    { header: 'عدد الرسائل', key: 'mc', width: 11 },
    { header: 'لا يُراسَل', key: 'opt', width: 10 },
    { header: 'واتساب', key: 'wa', width: 9 },
  ];
  styleHeader(ws.getRow(1), main);
  records.forEach((c, i) => {
    const row = ws.addRow({
      n: i + 1, name: c.savedName || c.pushname || '', pushname: c.pushname, phone: c.phone, country: c.countryName,
      last: toDate(c.lastAt), tag: c.tag || '', sug: c.suggested ? c.suggested.tag : '', notes: c.notes || '',
      isSaved: c.isSaved ? 'نعم' : 'لا', source: c.source === 'chat' ? 'محادثة' : 'قروب', groups: (c.groups || []).join('، '),
      contacted: c.lastContactedAt ? new Date(c.lastContactedAt) : null, opt: c.optOut ? 'نعم' : '',
      await: c.mstats && c.mstats.awaiting ? 'نعم' : '', mc: c.mstats ? c.mstats.msgCount : null,
      wa: { text: 'فتح', hyperlink: 'https://wa.me/' + c.digits },
    });
    row.getCell('phone').alignment = { horizontal: 'left', readingOrder: 'ltr' };
    row.getCell('last').numFmt = 'yyyy-mm-dd';
    row.getCell('contacted').numFmt = 'yyyy-mm-dd';
    row.getCell('wa').font = { color: { argb: 'FF1F6FB2' }, underline: true };
    const cat = settings.categories.find((x) => x.name === c.tag);
    if (cat) row.getCell('tag').font = { bold: true, color: { argb: argb(cat.color) } };
  });
  if (cats.length) {
    const f = '"' + cats.join(',').replace(/"/g, '') + '"';
    if (f.length < 255) for (let r = 2; r <= records.length + 200; r++) ws.getCell(`G${r}`).dataValidation = { type: 'list', allowBlank: true, formulae: [f] };
  }
  ws.autoFilter = { from: 'A1', to: 'Q1' };
  zebra(ws);

  if (groups && groups.length) {
    const wq = wb.addWorksheet('القروبات', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
    wq.columns = [{ header: 'اسم القروب', key: 'name', width: 40 }, { header: 'عدد الأعضاء', key: 'count', width: 12 }, { header: 'آخر نشاط', key: 'last', width: 14 }];
    styleHeader(wq.getRow(1), 'FF5B625E');
    for (const g of groups) wq.addRow({ name: g.name, count: g.count, last: toDate(g.lastAt) }).getCell('last').numFmt = 'yyyy-mm-dd';
    zebra(wq);
  }

  wsum.columns = [{ width: 36 }, { width: 14 }];
  wsum.addRow([settings.businessName || 'جهات الاتصال']).font = { bold: true, size: 15, color: { argb: main }, name: 'Arial' };
  if (title) wsum.addRow([title]).font = { italic: true, color: { argb: 'FF7A1F2B' } };
  wsum.addRow(['تاريخ التصدير', new Date()]).getCell(2).numFmt = 'yyyy-mm-dd hh:mm';
  wsum.addRow([]);
  wsum.addRow(['عدد الأرقام', records.length]).getCell(1).font = { bold: true };
  wsum.addRow(['منها مصنّف', records.filter((r) => r.tag).length]).getCell(1).font = { bold: true };
  wsum.addRow([]);
  styleHeader(wsum.addRow(['التصنيف', 'العدد']), main);
  for (const c of settings.categories) wsum.addRow([c.name, records.filter((r) => r.tag === c.name).length]);
  wsum.addRow(['بدون تصنيف', records.filter((r) => !r.tag).length]);
  wsum.addRow([]);
  styleHeader(wsum.addRow(['الدولة', 'العدد']), 'FFC9A23F');
  const by = new Map(); for (const c of records) by.set(c.countryName, (by.get(c.countryName) || 0) + 1);
  for (const [k, v] of [...by.entries()].sort((a, b) => b[1] - a[1])) wsum.addRow([k, v]);
  wb.worksheets.forEach((w, i) => { w.orderNo = i; });

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function writeCsv(records) {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lines = ['phone,name,whatsapp_name,saved_name,country,last_contact,tag,suggested_tag,notes,is_saved,source,groups,opt_out'];
  for (const c of records) {
    lines.push([c.e164, c.savedName || c.pushname, c.pushname, c.savedName, c.country,
      c.lastAt ? new Date(c.lastAt * 1000).toISOString().slice(0, 10) : '', c.tag || '', c.suggested ? c.suggested.tag : '', c.notes || '',
      c.isSaved ? 1 : 0, c.source, (c.groups || []).join(' | '), c.optOut ? 1 : 0].map(esc).join(','));
  }
  return new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
}

/** ملف vCard لاستيراد الأرقام في الموبايل أو Google Contacts */
function writeVcf(records, prefix = '') {
  const lines = [];
  for (const c of records) {
    const name = (prefix ? prefix + ' ' : '') + (c.savedName || c.pushname || c.phone);
    lines.push('BEGIN:VCARD', 'VERSION:3.0', 'FN:' + name.replace(/[\r\n;]/g, ' '), 'TEL;TYPE=CELL:' + c.e164);
    if (c.tag) lines.push('CATEGORIES:' + c.tag.replace(/[\r\n,]/g, ' '));
    if (c.notes) lines.push('NOTE:' + c.notes.replace(/[\r\n]/g, ' '));
    lines.push('END:VCARD');
  }
  return new Blob([lines.join('\r\n')], { type: 'text/vcard;charset=utf-8' });
}

window.WaselBuild = { prepare, writeExcel, writeCsv, writeVcf, phoneInfo };
})();
