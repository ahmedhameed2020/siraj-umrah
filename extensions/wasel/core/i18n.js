// اللغة: L('عربي', 'English') ترجع النص المناسب للغة الواجهة الحالية
(() => {
  let lang = 'ar';
  try { lang = localStorage.getItem('wasel_lang') || 'ar'; } catch (_) {}
  const I = {
    get lang() { return lang; },
    set(l) { lang = l === 'en' ? 'en' : 'ar'; try { localStorage.setItem('wasel_lang', lang); } catch (_) {} document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; },
    L: (ar, en) => (lang === 'en' && en != null ? en : ar),
    get locale() { return lang === 'en' ? 'en-GB' : 'ar-EG'; },
  };
  I.set(lang);
  window.I18N = I;
  window.L = I.L;
})();
