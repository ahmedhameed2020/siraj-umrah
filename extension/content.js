// «سراج الحرمين» on ksavisa.sa: a small panel that fills the visible step of the e-visa form for one pilgrim.
// It never presses next, submit or pay, and never answers the health or insurance questions.
(() => {
  if (window.__sirajPanel) return
  window.__sirajPanel = true

  const send = (msg) => new Promise((resolve) => chrome.runtime.sendMessage(msg, (r) => resolve(r ?? { error: chrome.runtime.lastError?.message ?? 'no_reply' })))
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const latin = (s) => String(s ?? '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))
  const norm = (s) => latin(s).replace(/[ً-ْٰ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim().toLowerCase()
  const visible = (el) => !!el && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden'

  // ---------- form helpers ----------
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }))
  function setNative(el, value) {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
  }
  function typeText(el, value) {
    el.focus(); setNative(el, value); fire(el, 'input'); fire(el, 'change'); el.blur(); fire(el, 'blur')
  }
  const labelOf = (el) => {
    let n = el
    for (let i = 0; i < 6 && n; i++) { n = n.parentElement; const l = n?.querySelector('label'); if (l && l.textContent.trim()) return l.textContent.replace(/\s+/g, ' ').trim() }
    return ''
  }

  async function fillText(id, value) {
    const el = document.getElementById(id)
    if (!visible(el)) return null
    if (!value) return 'empty'
    if (el.value && norm(el.value) === norm(value)) return 'same'
    typeText(el, value)
    return 'filled'
  }

  // Angular Material date boxes are read-only: try typing the date, and if the form does not take it, pick it in the calendar.
  async function fillDate(id, iso) {
    const el = document.getElementById(id)
    if (!visible(el)) return null
    if (!iso) return 'empty'
    const [y, m, d] = iso.split('-')
    for (const text of [`${d}/${m}/${y}`, iso, `${m}/${d}/${y}`]) {
      el.removeAttribute('readonly'); typeText(el, text); el.setAttribute('readonly', '')
      await sleep(150)
      if (el.value && el.classList.contains('ng-valid')) return 'filled'
    }
    return (await pickInCalendar(el, +y, +m, +d)) ? 'filled' : 'failed'
  }
  async function pickInCalendar(el, y, m, d) {
    const toggle = el.parentElement?.querySelector('button')
    if (!toggle) return false
    toggle.click(); await sleep(300)
    const cal = document.querySelector('.mat-calendar')
    if (!cal) return false
    const cells = () => [...document.querySelectorAll('.mat-calendar-body-cell')]
    const text = (c) => latin(c.textContent).replace(/\D/g, '')
    cal.querySelector('.mat-calendar-period-button')?.click(); await sleep(200)
    for (let i = 0; i < 12 && !cells().some((c) => text(c) === String(y)); i++) {
      const years = cells().map((c) => +text(c)).filter(Boolean)
      ;(y < Math.min(...years) ? cal.querySelector('.mat-calendar-previous-button') : cal.querySelector('.mat-calendar-next-button'))?.click()
      await sleep(150)
    }
    const yc = cells().find((c) => text(c) === String(y)); if (!yc) return false
    yc.click(); await sleep(200)
    const mc = cells()[m - 1]; if (!mc) return false
    mc.click(); await sleep(200)
    const dc = cells().find((c) => text(c) === String(d)); if (!dc) return false
    dc.click(); await sleep(200)
    return !!el.value
  }

  // ng-select: find the visible one by its label, open it, search, and click the option that matches.
  // The portal names each list by an id on its label (residenceCountryId-label…), the same in Arabic and English.
  function findSelect(labels, key) {
    if (key) {
      const byKey = [...document.querySelectorAll(`ng-select[aria-labelledby="${key}-label"]`)].filter((ng) => !ng.classList.contains('ng-select-disabled'))
      if (byKey.length) return byKey.find((ng) => !ng.querySelector('.ng-value-label')?.textContent.trim()) ?? byKey[0]
    }
    const shown = [...document.querySelectorAll('ng-select')].filter(visible)
    return shown.find((ng) => labels.some((l) => norm(labelOf(ng)) === norm(l))) ?? shown.find((ng) => labels.some((l) => norm(labelOf(ng)).startsWith(norm(l))))
  }
  async function fillChoice(labels, candidates, key) {
    const ng = findSelect(labels, key)
    if (!ng) return null
    if (!candidates?.length) return 'empty'
    const current = ng.querySelector('.ng-value-label')?.textContent
    if (current && candidates.some((c) => norm(current) === norm(c))) return 'same'
    const want = candidates.map(norm)
    for (const term of candidates) {
      const box = ng.querySelector('.ng-select-container')
      box.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      await sleep(150)
      const input = ng.querySelector('input')
      if (input) { setNative(input, term); fire(input, 'input') }
      await sleep(500)
      let options = []
      for (let i = 0; i < 6 && !options.length; i++) { await sleep(250); options = [...document.querySelectorAll('.ng-dropdown-panel .ng-option')].filter((o) => !o.classList.contains('ng-option-disabled')) }
      const pick = options.find((o) => want.includes(norm(o.textContent))) ?? options.find((o) => want.some((w) => norm(o.textContent).includes(w)))
      if (pick) { pick.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); pick.click(); await sleep(200); return 'filled' }
      if (input) { setNative(input, ''); fire(input, 'input') }
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); await sleep(100)
    }
    return 'failed'
  }

  function fillPhoneCode(code) {
    const tel = document.getElementById('mobileNumber')
    const sel = tel?.closest('.phone-input-group')?.querySelector('select')
    if (!visible(sel)) return null
    if (!code) return 'empty'
    const opt = [...sel.options].find((o) => o.value === code || o.textContent.trim() === `+${code}`)
    if (!opt) return 'failed'
    setNative(sel, opt.value); fire(sel, 'change')
    return 'filled'
  }

  // File boxes have no labels of their own: tell them apart by the step heading above them, and use only the step on screen.
  function headingBefore(el) {
    let last = null
    for (const h of document.querySelectorAll('h1,h2,h3,h4,h5,legend')) {
      if (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) last = h; else break
    }
    return last
  }
  function fileInputFor(kind) {
    const words = { passport: ['جواز السفر', 'passport'], residence: ['الإقامة', 'الاقامة', 'residen'], photo: ['الصورة الشخصية', 'صورة شخصية', 'المعلومات الشخصية', 'photo'] }[kind]
    return [...document.querySelectorAll('input[type=file]')].find((f) => {
      const h = headingBefore(f)
      return h && visible(h) && words.some((w) => norm(h.textContent).includes(norm(w)))
    })
  }
  // The portal takes PNG, JPEG or PDF up to 5 MB: other images, or large ones, become a JPEG of at most 2000 px.
  async function fitImage(blob) {
    if (blob.type.includes('pdf')) return blob
    const ok = /image\/(png|jpeg)/.test(blob.type) && blob.size <= 4.5 * 1024 * 1024
    if (ok) return blob
    try {
      const img = await createImageBitmap(blob)
      const scale = Math.min(1, 2000 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      img.close()
      for (const q of [0.9, 0.8, 0.7, 0.6]) {
        const out = await new Promise((r) => c.toBlob(r, 'image/jpeg', q))
        if (out && out.size <= 4.5 * 1024 * 1024) return out
      }
    } catch { /* keep the original */ }
    return blob
  }
  async function fillFile(kind, docId, name) {
    const input = fileInputFor(kind)
    if (!input) return null
    if (!docId) return 'empty'
    if (input.files?.length) return 'same'
    const got = await send({ type: 'file', id: docId })
    if (got.error) return 'failed'
    let blob = new Blob([Uint8Array.from(atob(got.data), (c) => c.charCodeAt(0))], { type: got.type })
    blob = await fitImage(blob)
    const ext = blob.type.includes('pdf') ? 'pdf' : blob.type.includes('png') ? 'png' : 'jpeg'
    const dt = new DataTransfer()
    dt.items.add(new File([blob], `${name}.${ext}`, { type: blob.type }))
    input.files = dt.files
    fire(input, 'change'); fire(input, 'input')
    return 'filled'
  }

  // ---------- what goes where ----------
  const GENDER = { male: ['ذكر', 'Male'], female: ['أنثى', 'انثى', 'Female'] }
  const MARITAL = { single: ['أعزب', 'اعزب', 'عازب', 'غير متزوج', 'Single'], married: ['متزوج', 'Married'], divorced: ['مطلق', 'Divorced'], widowed: ['أرمل', 'ارمل', 'Widowed'] }
  const RELIGION = { muslim: ['مسلم', 'الإسلام', 'Muslim', 'Islam'], christian: ['مسيحي', 'Christian'], other: ['أخرى', 'Other'] }
  const PASSPORT = { normal: ['عادي', 'Normal', 'Ordinary'], diplomatic: ['دبلوماسي', 'Diplomatic'], special: ['خاص', 'Special'] }
  const country = (c) => (c ? [c.ar, c.en] : [])

  async function fillVisibleStep(f) {
    const r = []
    const add = (label, status) => { if (status) r.push({ label, status }) }
    // Files first: the portal may read the passport and fill boxes itself; ours then go on top of what it read.
    add('صورة الجواز', await fillFile('passport', f.files.passport, 'passport'))
    add('صورة الإقامة', await fillFile('residence', f.files.residence, 'residence'))
    add('الصورة الشخصية', await fillFile('photo', f.files.photo, 'photo'))
    if (r.some((x) => x.status === 'filled')) await sleep(2500)

    add('تاريخ الوصول', await fillDate('expectedArrivalDate', f.arrival_date))
    add('مكان الإقامة (الدولة)', await fillChoice(['مكان الإقامة'], country(f.residence_country), 'residenceCountryId'))
    add('أقرب سفارة', await fillChoice(['أقرب سفارة'], ['الدوحة', 'Doha', 'قطر', 'Qatar'], 'embassyId'))

    for (const [id, v, label] of [
      ['firstNameEn', f.name_en.first, 'الاسم الأول'], ['middleNameEn', f.name_en.middle, 'اسم الأب'], ['grandfatherNameEn', f.name_en.grandfather, 'اسم الجد'], ['lastNameEn', f.name_en.last, 'اسم العائلة'],
      ['firstNameAr', f.name_ar.first, 'الاسم الأول بالعربية'], ['middleNameAr', f.name_ar.middle, 'اسم الأب بالعربية'], ['grandfatherNameAr', f.name_ar.grandfather, 'اسم الجد بالعربية'], ['lastNameAr', f.name_ar.last, 'اسم العائلة بالعربية'],
      ['mobileNumber', f.phone.number, 'رقم الهاتف'], ['email', f.email, 'البريد الإلكتروني'], ['occupationDescription', f.occupation, 'المهنة'],
    ]) add(label, await fillText(id, v))
    add('مفتاح الدولة', fillPhoneCode(f.phone.code))
    add('الجنسية', await fillChoice(['الجنسية'], country(f.nationality), 'nationalityCode'))
    add('الجنس', await fillChoice(['الجنس'], GENDER[f.gender], 'gender'))
    add('الحالة الاجتماعية', await fillChoice(['الحالة الاجتماعية'], MARITAL[f.marital_status], 'maritalStatus'))
    add('تاريخ الميلاد', await fillDate('birthdate', f.birth_date))
    add('الديانة', await fillChoice(['الديانة'], RELIGION[f.religion], 'religion'))

    add('نوع جواز السفر', await fillChoice(['نوع جواز السفر'], PASSPORT[f.passport_type], 'passportType'))
    add('رقم جواز السفر', await fillText('passportNumber', f.passport_no))
    add('بلد إصدار الجواز', await fillChoice(['بلد إصدار'], country(f.passport_country), 'issueCountry'))
    add('مكان الميلاد', await fillText('placeOfBirth', f.birth_place))
    add('تاريخ إصدار الجواز', await fillDate('issueDate', f.passport_issue_date))
    add('تاريخ انتهاء الجواز', await fillDate('expiryDate', f.passport_expiry))

    add('رقم الإقامة', await fillText('residenceIdNumber', f.residence_id))
    add('انتهاء الإقامة', await fillDate('residencyExpiryDate', f.residence_expiry))
    add('المدينة', await fillText('residenceCity', f.city))
    add('الرمز البريدي', await fillText('zipCode', f.postcode))
    add('صندوق البريد', await fillText('pOBox', f.po_box))
    add('العنوان داخل السعودية', await fillText('address', f.saudi_address))
    return r
  }

  // ---------- «تجربة أسرع»: a returning pilgrim's earlier visa brings back their details ----------
  function fasterDialog() {
    const inputs = [...document.querySelectorAll('input')].filter(visible)
    const byLabel = (words) => inputs.find((i) => words.some((w) => norm(labelOf(i)).startsWith(norm(w))))
    const visa = byLabel(['رقم التأشيرة', 'Visa Number'])
    const doc = byLabel(['رقم جواز السفر أو الهوية', 'National Id/Passport Number', 'National Id'])
    return visa && doc ? { visa, doc } : null
  }
  function fillFaster(f) {
    const d = fasterDialog()
    if (!d || !f.previous_visa_no) return false
    typeText(d.visa, f.previous_visa_no); typeText(d.doc, f.passport_no)
    return true
  }

  // ---------- the portal's own complaints after filling ----------
  function portalErrors() {
    const seen = new Set()
    const out = []
    for (const el of document.querySelectorAll('[aria-invalid="true"]')) {
      if (!visible(el) && !visible(el.closest('ng-select') ?? el)) continue
      const box = el.closest('ng-select') ?? el
      const label = labelOf(box) || box.getAttribute('aria-label') || box.id
      const errId = (box.getAttribute('aria-describedby') ?? '').trim().split(/\s+/).find((x) => x.endsWith('-error'))
      const text = (errId && document.getElementById(errId)?.textContent.trim()) || box.parentElement?.parentElement?.querySelector('.invalid-feedback, .text-danger')?.textContent.trim() || ''
      if (!label || seen.has(label)) continue
      seen.add(label)
      out.push({ label, text })
    }
    return out
  }

  // ---------- syncing with the portal's own lists ----------
  async function portalList(path) {
    const items = []
    for (let page = 0; page < 10; page++) {
      const sep = path.includes('?') ? '&' : '?'
      const res = await fetch(`/api/Mofa/v1/api/Profile/${path}${sep}startIndex=${page * 50}&pageSize=50`, { credentials: 'include' })
      if (!res.ok) throw new Error(`portal_${res.status}`)
      const body = await res.json()
      items.push(...(body.items ?? []))
      if (!body.hasNextPage) break
    }
    return items
  }
  async function fetchVisaFile(url) {
    try {
      const res = await fetch(url, { credentials: 'include' })
      const type = res.headers.get('content-type') ?? ''
      if (!res.ok || !/pdf|image/.test(type)) return null
      const bytes = new Uint8Array(await res.arrayBuffer())
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return { type, data: btoa(bin) }
    } catch { return null }
  }

  // ---------- the panel ----------
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483646'
  const root = host.attachShadow({ mode: 'closed' })
  root.innerHTML = `
  <style>
    :host{all:initial}
    *{box-sizing:border-box;font-family:"IBM Plex Sans Arabic",system-ui,sans-serif}
    .card{direction:rtl;width:320px;max-height:70vh;display:flex;flex-direction:column;background:#fff;border:1px solid #E3E8E3;border-top:3px solid #C9B37A;border-radius:14px;box-shadow:0 10px 30px rgba(20,64,47,.18);color:#14402F;font-size:14px;overflow:hidden}
    header{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:#14402F;color:#fff}
    header b{font-size:15px}
    header button{all:unset;cursor:pointer;color:#E2CF9A;font-size:13px;padding:2px 6px}
    .body{padding:12px 14px;overflow:auto;display:grid;gap:10px}
    select,input{width:100%;padding:8px 10px;border:1px solid #D5DDD6;border-radius:9px;font-size:14px;background:#F6F7F3;color:#14402F}
    ul{list-style:none;margin:0;padding:0;display:grid;gap:4px;max-height:200px;overflow:auto}
    li button{all:unset;cursor:pointer;display:block;width:100%;padding:7px 10px;border-radius:8px;border:1px solid transparent}
    li button:hover,li button:focus-visible{background:#EEF3EF}
    li button[aria-pressed=true]{background:#EEF3EF;border-color:#BFD8C6}
    li small{color:#6b7770;display:block;font-size:12px}
    .go{all:unset;cursor:pointer;text-align:center;padding:10px;border-radius:10px;background:#6E1433;color:#fff;font-weight:600}
    .go[disabled]{opacity:.5;cursor:default}
    .sync{background:#14402F}
    .chk{display:block;padding:6px 8px;border-radius:8px;cursor:pointer}.chk:hover{background:#EEF3EF}.chk small{display:block;color:#6b7770;font-size:12px}
    .note{margin:0;padding:8px 10px;border-radius:9px;font-size:13px;background:#EEF5EF;border:1px solid #BFD8C6}
    .note.warn{background:#FFF7E6;border-color:#F1D59A;color:#7A4A06}
    .note.bad{background:#FDECEC;border-color:#f3c0c0;color:#9B1C1C}
    .rep li{font-size:13px;display:flex;gap:6px}
    .rep .filled::before{content:"✓";color:#1D5440}.rep .same::before{content:"✓";color:#9aa89f}
    .rep .empty::before{content:"—";color:#7A4A06}.rep .failed::before{content:"✗";color:#9B1C1C}
    .rep .empty,.rep .failed{font-weight:600}
    .mini{all:unset;cursor:pointer;direction:rtl;padding:9px 14px;border-radius:999px;background:#14402F;color:#fff;border:2px solid #C9B37A;font-size:14px;box-shadow:0 6px 18px rgba(20,64,47,.25)}
    a{color:#6E1433}
    [hidden]{display:none !important}
    label{display:grid;gap:4px;font-size:13px}
    form{margin:0}
  </style>
  <button class="mini" hidden>سراج الحرمين</button>
  <section class="card" aria-label="سراج الحرمين">
    <header><b>سراج الحرمين</b><button class="hide" title="تصغير">تصغير</button></header>
    <div class="body"></div>
  </section>`
  const card = root.querySelector('.card'), mini = root.querySelector('.mini'), body = root.querySelector('.body')
  root.querySelector('.hide').onclick = () => { card.hidden = true; mini.hidden = false }
  mini.onclick = () => { card.hidden = false; mini.hidden = true }

  const WARN = { passport_6_months: 'الجواز ينتهي قبل مرور 6 أشهر على تاريخ الوصول: البوابة سترفضه.', minor: 'المعتمر أقل من 18 سنة: يلزم وليّ أمر في الطلب.', residence_expires: 'الإقامة تنتهي قبل السفر.', no_arabic_name: 'الاسم العربي مكتوب بحروف إنجليزية في سراج الحرمين، فلن تُملأ خانات الاسم العربي. صحّحه أو اكتبه بنفسك.', name_too_long: 'جزء من الاسم أطول من 15 حرفًا (حد البوابة لكل خانة) أو زاد عن الخانات الأربع: راجع خانات الاسم واكتب الباقي بنفسك.' }
  const ACTION = { submitted: 'قُدِّم', issued: 'صدرت التأشيرة', rejected: 'رُفض', unpaid: 'لم يُدفع في البوابة بعد' }
  const NAMES = { name_en: 'الاسم بالإنجليزية', nationality: 'الجنسية', phone: 'الجوال', email: 'البريد الإلكتروني', occupation: 'المهنة', passport_no: 'رقم الجواز', birth_place: 'مكان الميلاد', residence_id: 'رقم الإقامة', city: 'المدينة', postcode: 'الرمز البريدي', po_box: 'صندوق البريد', saudi_address: 'فندق مكة للرحلة', photo: 'الصورة الشخصية', passport_file: 'صورة الجواز', residence_file: 'صورة الإقامة' }
  const ERRORS = { signed_out: 'سجّل دخولك في لوحة سراج الحرمين على sirajumrah.com في نفس المتصفح، ثم اضغط «تحديث».', forbidden: 'حسابك في سراج الحرمين لا يملك صلاحية تقديم التأشيرات.', visa_centre_off: 'مركز التأشيرات متوقف في سراج الحرمين.' }
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const state = { trips: [], trip: sessionStorage.getItem('siraj.trip') || '', pilgrims: [], pick: sessionStorage.getItem('siraj.pilgrim') || '', form: null, filter: '', booking: '', found: null, sync: null }

  function error(e) { body.innerHTML = `<p class="note bad">${esc(ERRORS[e] ?? 'تعذّر الاتصال بسراج الحرمين.')}</p><button class="go retry">تحديث</button>`; body.querySelector('.retry').onclick = start }

  async function start() {
    body.innerHTML = '<p class="note">جارٍ التحميل…</p>'
    const r = await send({ type: 'api', query: '' })
    if (r.error) return error(r.error)
    state.trips = r.trips
    if (!state.trips.find((t) => t.id === state.trip)) state.trip = state.trips[0]?.id ?? ''
    await loadPilgrims()
  }
  async function loadPilgrims() {
    if (!state.trip) { state.pilgrims = []; return state.pick ? choose(state.pick) : render() }
    sessionStorage.setItem('siraj.trip', state.trip)
    const r = await send({ type: 'api', query: `?trip=${encodeURIComponent(state.trip)}` })
    if (r.error) return error(r.error)
    state.pilgrims = r.pilgrims
    if (state.pick) return choose(state.pick)
    render()
  }
  async function byBooking(number) {
    state.booking = number.trim()
    if (!state.booking) { state.found = null; return render() }
    state.found = 'loading'; render()
    const r = await send({ type: 'api', query: `?booking=${encodeURIComponent(state.booking)}` })
    if (r.error) return error(r.error)
    state.found = r.pilgrims; render()
  }
  async function choose(id) {
    state.pick = id; sessionStorage.setItem('siraj.pilgrim', id); state.form = null; state.errs = null; render()
    const r = await send({ type: 'api', query: `?pilgrim=${encodeURIComponent(id)}` })
    if (r.error === 'not_found') { state.pick = ''; sessionStorage.removeItem('siraj.pilgrim'); return render() }
    if (r.error) return error(r.error)
    state.form = r.form; render()
  }

  async function sync() {
    state.sync = 'loading'; render()
    try {
      const [applications, visas] = await Promise.all([portalList('GetApplications?passportNumber=&applicationNumber=&PassportNo='), portalList('GetVisas')])
      const r = await send({ type: 'post', body: { op: 'plan', applications, visas } })
      if (r.error) return error(r.error)
      state.sync = { proposals: r.proposals, done: null, portal: { applications: applications.length, visas: visas.length } }
    } catch (e) { state.sync = { failed: String(e?.message ?? e) } }
    render()
  }
  async function applyChosen(chosen) {
    state.sync.busy = true; render()
    const r = await send({ type: 'post', body: { op: 'apply', items: chosen.map(({ pilgrim_id, action, reference, visa_no }) => ({ pilgrim_id, action, reference, visa_no })) } })
    if (r.error) return error(r.error)
    const done = r.results
    for (const p of chosen) {
      const ok = done.find((d) => d.pilgrim_id === p.pilgrim_id && d.action === p.action)?.ok
      if (ok && p.action === 'issued' && p.print_url) {
        const f = await fetchVisaFile(p.print_url)
        p.file = f ? !(await send({ type: 'upload', pilgrimId: p.pilgrim_id, mime: f.type, data: f.data })).error : false
      }
    }
    // After the pilgrim on screen was recorded as submitted, the next one in the list is ready to fill.
    if (chosen.some((p) => p.action === 'submitted' && p.pilgrim_id === state.pick && done.find((d) => d.pilgrim_id === p.pilgrim_id)?.ok)) {
      const list = Array.isArray(state.found) && state.found.length ? state.found : state.pilgrims
      const i = list.findIndex((p) => p.pilgrim_id === state.pick)
      const next = list.slice(i + 1).find((p) => p.status !== 'submitted' && p.status !== 'issued')
      state.sync.next = next?.name_ar ?? null
      if (next) choose(next.pilgrim_id)
    }
    state.sync = { ...state.sync, busy: false, done: chosen.map((p) => ({ ...p, ok: !!done.find((d) => d.pilgrim_id === p.pilgrim_id && d.action === p.action)?.ok })) }
    render()
  }
  function syncView() {
    const s = state.sync
    if (!s) return ''
    if (s === 'loading') return '<p class="note">جارٍ قراءة طلباتك وتأشيراتك في البوابة…</p>'
    if (s.failed) return `<p class="note bad">تعذّرت قراءة طلباتك في البوابة. تأكد أنك مسجّل الدخول فيها.</p>`
    if (s.done) return `<ul class="rep">${s.done.map((p) => `<li class="${p.ok ? 'filled' : 'failed'}">${esc(p.name_ar)}: ${esc(ACTION[p.action])}${p.ok ? '' : ' (لم يُسجَّل، راجعه في مركز التأشيرات)'}${p.file === true ? '، وأُرفق ملف التأشيرة' : p.file === false ? '، ارفع ملف التأشيرة بنفسك' : ''}</li>`).join('')}</ul>${s.next ? `<p class="note">التالي: ${esc(s.next)}. افتح طلبًا جديدًا في البوابة واملأه.</p>` : ''}`
    if (!s.proposals.length) return `<p class="note">لا جديد: قرأت ${s.portal.applications} طلبًا و${s.portal.visas} تأشيرة في البوابة، وكلها مسجّلة في سراج الحرمين أو لا تخص معتمريها.</p>`
    return `<form class="sy"><p class="note">وجدت في البوابة ما لم يُسجَّل بعد. اختر ما تعتمده:</p>
      <ul class="list">${s.proposals.map((p, i) => `<li><label class="chk"><input type="checkbox" data-i="${i}" ${p.action === 'unpaid' ? 'disabled' : 'checked'}> ${esc(p.name_ar)}<small>حجز ${esc(p.number)}: ${esc(ACTION[p.action])}${p.reference ? `، طلب ${esc(p.reference)}` : ''}${p.visa_no ? `، تأشيرة ${esc(p.visa_no)}` : ''}</small></label></li>`).join('')}</ul>
      <button class="go" ${s.busy ? 'disabled' : ''}>${s.busy ? 'جارٍ التسجيل…' : 'سجّل المحدد في سراج الحرمين'}</button></form>`
  }

  function render(report) {
    const f = state.form
    const list = state.pilgrims.filter((p) => !state.filter || norm(`${p.name_ar} ${p.name_en} ${p.number}`).includes(norm(state.filter)))
    const row = (p) => `<li><button aria-pressed="${p.pilgrim_id === state.pick}" data-id="${esc(p.pilgrim_id)}">${esc(p.name_ar)}<small>حجز ${esc(p.number)}${p.status === 'failed' ? '، تعذّر سابقًا' : p.status === 'none' ? '، غير مجهّز في المركز' : ''}</small></button></li>`
    const onApply = onForm()
    body.innerHTML = `
      <button class="go sync" type="button" ${state.sync === 'loading' ? 'disabled' : ''}>مزامنة مع البوابة</button>
      ${syncView()}
      ${/visa-app-completion/.test(location.pathname) ? '<p class="note">تم التقديم؟ اضغط «مزامنة مع البوابة» لتسجيل رقم الطلب في سراج الحرمين.</p>' : ''}
      ${onApply ? `<form class="bk"><label>رقم الحجز<input class="num" dir="ltr" placeholder="مثال: SH-0000-000" value="${esc(state.booking)}"></label></form>
      ${state.found === 'loading' ? '<p class="note">جارٍ البحث…</p>' : Array.isArray(state.found) ? `<ul class="list">${state.found.map(row).join('') || '<li class="note warn">لا يوجد حجز بهذا الرقم يشمل التأشيرة.</li>'}</ul>` : ''}
      ${state.trips.length ? `<label>أو من المجهّزين في مركز التأشيرات<select class="trip">${state.trips.map((t) => `<option value="${esc(t.id)}" ${t.id === state.trip ? 'selected' : ''}>${esc(t.name)} (${t.waiting})</option>`).join('')}</select></label>
      <input class="find" type="search" placeholder="ابحث بالاسم" value="${esc(state.filter)}">
      <ul class="list">${list.map(row).join('') || '<li class="note">لا نتائج</li>'}</ul>` : ''}
      ${f ? `
        ${f.resident ? '' : '<p class="note warn">المعتمر زائر بدون إقامة: اختر في البوابة الخيار الذي ينطبق عليه، والإضافة تملأ بلد إقامته من جنسيته.</p>'}
        ${f.missing.length ? `<p class="note warn">ناقص في سراج الحرمين: ${f.missing.map((k) => NAMES[k] ?? k).join('، ')}. <a href="https://sirajumrah.com/admin/pilgrims/${esc(f.pilgrim_id)}#visa-details" target="_blank" rel="noopener">أكمله</a></p>` : ''}
        ${f.previous_visa_no ? `<p class="note">له تأشيرة سابقة ${esc(f.previous_visa_no)}: في نافذة «تجربة أسرع» اضغط الزر ثم «استرجع بياناتي».</p><button class="go faster" type="button">املأ «تجربة أسرع»</button>` : ''}
        ${(f.warnings ?? []).map((w) => `<p class="note bad">${esc(WARN[w] ?? w)}</p>`).join('')}
        <button class="go fill">املأ هذه الخطوة لـ ${esc(f.label)}</button>
        <button class="go errs" type="button" style="background:#fff;color:#14402F;border:1px solid #D5DDD6">اقرأ أخطاء البوابة</button>
        ${state.errs ? (state.errs.length ? `<ul class="rep">${state.errs.map((e) => `<li class="failed">${esc(e.label)}${e.text ? `: ${esc(e.text)}` : ''}</li>`).join('')}</ul><p class="note warn">صحّح بياناته في سراج الحرمين ثم املأ الخطوة مرة أخرى: <a href="https://sirajumrah.com/admin/pilgrims/${esc(f.pilgrim_id)}" target="_blank" rel="noopener">بيانات المعتمر</a></p>` : '<p class="note">لا أخطاء ظاهرة في البوابة الآن.</p>') : ''}
        <p class="note">راجع الخانات، ثم اضغط «التالي» بنفسك واملأ الخطوة التالية. التقديم والتأمين والدفع عليك.</p>` : state.pick ? '<p class="note">جارٍ جلب البيانات…</p>' : '<p class="note">اكتب رقم الحجز أو اختر المعتمر.</p>'}
      ${report ? `<ul class="rep">${report.length ? report.map((x) => `<li class="${x.status}">${esc(x.label)}${x.status === 'empty' ? ': لا بيانات' : x.status === 'failed' ? ': املأها بنفسك' : ''}</li>`).join('') : '<li class="note warn">لا خانات معروفة ظاهرة في هذه الخطوة.</li>'}</ul>` : ''}` : ''}`
    body.querySelector('.sync').onclick = sync
    const sy = body.querySelector('.sy')
    if (sy) sy.onsubmit = (e) => { e.preventDefault(); const chosen = [...sy.querySelectorAll('input:checked')].map((c) => state.sync.proposals[+c.dataset.i]); if (chosen.length) applyChosen(chosen) }
    const bk = body.querySelector('.bk')
    if (bk) bk.onsubmit = (e) => { e.preventDefault(); byBooking(body.querySelector('.num').value) }
    const tripSel = body.querySelector('.trip')
    if (tripSel) tripSel.onchange = (e) => { state.trip = e.target.value; state.pick = ''; state.form = null; loadPilgrims() }
    const find = body.querySelector('.find')
    if (find) find.oninput = (e) => { state.filter = e.target.value; render(); const n = body.querySelector('.find'); n.focus(); n.setSelectionRange(n.value.length, n.value.length) }
    body.querySelectorAll('.list button').forEach((b) => { b.onclick = () => choose(b.dataset.id) })
    const fb = body.querySelector('.faster')
    if (fb) fb.onclick = () => { fb.textContent = fillFaster(state.form) ? 'تمّ: اضغط «استرجع بياناتي» في النافذة' : 'افتح نافذة «تجربة أسرع» أولًا (تظهر عند فتح الطلب)' }
    const eb = body.querySelector('.errs')
    if (eb) eb.onclick = () => { state.errs = portalErrors(); render() }
    const go = body.querySelector('.fill')
    if (go) go.onclick = async () => {
      go.disabled = true; go.textContent = 'جارٍ التعبئة…'
      try { const rep = await fillVisibleStep(state.form); await sleep(400); state.errs = portalErrors(); render(rep) } catch (e) { render([{ label: `حدث خطأ: ${e?.message ?? e}`, status: 'failed' }]) }
    }
  }

  // The portal is a single-page app: show the panel only on an application form.
  const onForm = () => /^\/visa\/[^/]+\/apply/.test(location.pathname)
  let shown = false
  // Shown on every portal page: open on an application form, folded elsewhere (for syncing from «الطلبات»).
  let lastPath = ''
  function place() {
    if (!shown) { document.documentElement.appendChild(host); shown = true; start() }
    if (location.pathname !== lastPath) {
      lastPath = location.pathname
      const open = onForm() || /visa-app-completion/.test(location.pathname)
      card.hidden = !open; mini.hidden = open
      if (state.trips) render()
    }
  }
  place()
  setInterval(place, 1000)
})()
