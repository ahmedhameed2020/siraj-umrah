#!/usr/bin/env python3
"""Builds src/content/guide/data/texts.json: every ayah and narration the guide quotes, CUT from a source edition.

Nothing here is typed from memory: START and END below only locate the words; what is stored is the edition's own text.
Usage: python3 scripts/guide/extract-texts.py <hadith-api checkout> <quran-validator package dir>
  hadith: https://github.com/fawazahmed0/hadith-api (public domain), Arabic editions, numbers as on sunnah.com
  Quran:  Tanzil Uthmani text as bundled in the npm package quran-validator
"""
import json, re, sys, os, unicodedata
NFC = lambda t: unicodedata.normalize('NFC', t)
H, Q = sys.argv[1], sys.argv[2]
OUT = os.path.join(os.path.dirname(__file__), '../../src/content/guide/data/texts.json')
MARKS = re.compile('[ؐ-ًؚ-ٰٟۖ-ۭـ​-‏࣓-ࣿ]')
def norm(w):
    w = MARKS.sub('', w).replace('ٱ', 'ا'); w = re.sub('[أإآ]', 'ا', w).replace('ى', 'ي').replace('ئ', 'ي').replace('ؤ','و').replace('ء','')
    return re.sub('[^ء-ي]', '', w)
BOOK = {'bukhari': 'صحيح البخاري', 'muslim': 'صحيح مسلم', 'abudawud': 'سنن أبي داود', 'tirmidhi': 'جامع الترمذي', 'ibnmajah': 'سنن ابن ماجه'}
# key: (book, number on sunnah.com, first words, last words)
HADITH = {
 'talbiyah': ('bukhari', '1549', 'لبيك اللهم لبيك', 'والملك لا شريك لك'),
 'enter': ('muslim', '713', 'اللهم افتح', 'رحمتك'), 'exit': ('muslim', '713', 'اللهم اني اسالك', 'فضلك'),
 'safa-start': ('muslim', '1218', 'ابدا بما', 'الله به'),
 'safa': ('muslim', '1218', 'لا اله الا الله وحده لا شريك له له الملك وله الحمد وهو علي كل شي قدير لا اله الا الله وحده انجز', 'الاحزاب وحده'),
 'safa-times': ('muslim', '1218', 'ثم دعا بين ذلك', 'ثلاث مرات'),
 'umrah-virtue': ('bukhari', '1773', 'العمرة الي العمرة', 'لما بينهما'),
 'leave-home': ('abudawud', '5095', 'بسم الله توكلت', 'الا بالله'),
 'travel': ('muslim', '1342', 'سبحان الذي سخر', 'المال والاهل'), 'return': ('muslim', '1342', 'ايبون تايبون', 'لربنا حامدون'),
 'miqat': ('bukhari', '1524', 'هن لهن', 'الحج والعمرة'), 'miqat-all': ('bukhari', '1524', 'وقت لاهل المدينة', 'يلملم'),
 'ihram-men': ('bukhari', '1542', 'لا يلبس القمص', 'ولا الخفاف'), 'ihram-women': ('bukhari', '1838', 'ولا تنتقب', 'القفازين'),
 'riding': ('bukhari', '1619', 'طوفي من ورا', 'وانت راكبة'), 'pointing': ('bukhari', '1613', 'طاف النبي', 'عنده وكبر'),
 'umar-stone': ('bukhari', '1597', 'اني اعلم انك', 'ما قبلتك'), 'hijr': ('tirmidhi', '876', 'فانما هو قطعة', 'من البيت'),
 'two-corners': ('bukhari', '1609', 'لم ار النبي', 'الركنين اليمانيين'), 'between-corners': ('abudawud', '1892', 'ما بين الركنين', 'عذاب النار'),
 'menses': ('bukhari', '305', 'فافعلي ما يفعل', 'حتي تطهري'), 'halq': ('bukhari', '1727', 'اللهم ارحم المحلقين', 'المحلقين'),
 'women-cut': ('abudawud', '1985', 'ليس علي النسا', 'النسا التقصير'), 'idtiba': ('abudawud', '1884', 'فرملوا بالبيت', 'عواتقهم اليسري'),
 'three-mosques': ('bukhari', '1189', 'لا تشد الرحال', 'ومسجد الاقصي'), 'rawdah': ('bukhari', '1195', 'ما بين بيتي', 'رياض الجنة'),
 'nabawi': ('muslim', '1394', 'صلاة في مسجدي', 'المسجد الحرام'), 'quba': ('ibnmajah', '1412', 'من تطهر في بيته', 'كاجر عمرة'),
 'zamzam': ('muslim', '2473', 'انها مباركة', 'طعام طعم'), 'talbiyah-stop': ('tirmidhi', '919', 'كان يمسك', 'استلم الحجر'),
 'sayyid-istighfar': ('bukhari', '6306', 'اللهم انت ربي', 'الذنوب الا انت'),
 'morning': ('abudawud', '5068', 'اللهم بك اصبحنا', 'واليك النشور'), 'evening': ('abudawud', '5068', 'اللهم بك امسينا وبك نحيا', 'واليك النشور'),
 'bismillah-harm': ('abudawud', '5088', 'بسم الله الذي', 'السميع العليم'),
 'forgive-guide': ('muslim', '2697', 'اللهم اغفر لي وارحمني', 'وارزقني'), 'huda': ('muslim', '2721', 'اللهم اني اسالك الهدي', 'والغني'),
 'halal': ('tirmidhi', '3563', 'اللهم اكفني بحلالك', 'عمن سواك'), 'afini': ('abudawud', '5090', 'اللهم عافني في بدني', 'عافني في بصري'),
 'pain': ('muslim', '2202', 'اعوذ بالله وقدرته', 'اجد واحاذر'),
}
AYAT = {
 'rabbana': (2, 201, 'ربنا اتنا', None), 'maqam': (2, 125, 'واتخذوا من مقام', 'مصلي'), 'safa-ayah': (2, 158, 'ان الصفا', 'الله'),
 'atimmu': (2, 196, 'واتموا الحج', 'لله'), 'taqabbal': (2, 127, 'ربنا تقبل', None), 'la-tuzigh': (3, 8, None, None),
 'prayer-keeper': (14, 40, None, None), 'forgive-parents': (14, 41, None, None), 'mercy-parents': (17, 24, 'رب ارحمهما', None),
 'qurrat': (25, 74, 'ربنا هب لنا', None), 'zidni': (20, 114, 'رب زدني', None), 'khayr': (28, 24, 'رب اني لما', None), 'zalamna': (7, 23, 'ربنا ظلمنا', None),
}
# Misprints of the edition itself, put right here and shown to the reviewer (checked against Sunan Abi Dawud 1905, the same narration).
EMEND = {'safa': [('عَلَى كَلِّ شَىْءٍ', 'عَلَى كُلِّ شَىْءٍ')]}
def cut(text, a, b):
    words = text.split(); n = [norm(w) for w in words]
    def at(phrase, frm):
        p = [x for x in (norm(w) for w in phrase.split()) if x]
        idx = [i for i in range(frm, len(n)) if n[i]]
        for k in range(len(idx) - len(p) + 1):
            if [n[i] for i in idx[k:k+len(p)]] == p: return idx[k], idx[k+len(p)-1]
        raise SystemExit(f'not found: {phrase}')
    s = 0 if a is None else at(a, 0)[0]
    e = len(words) - 1 if b is None else at(b, s)[1]
    return s, e, ' '.join(words[s:e+1])
cache = {}
def narration(book, num):
    if book not in cache: cache[book] = json.load(open(f'{H}/editions/ara-{book}.json', encoding='utf-8'))['hadiths']
    hits = [h for h in cache[book] if str(h.get('arabicnumber')) in (num, num + '.01')]
    if book != 'muslim': hits = [h for h in cache[book] if str(h['hadithnumber']) == num]
    if len(hits) != 1: raise SystemExit(f'{book} {num}: {len(hits)} matches')
    return hits[0]
clean = lambda t: re.sub(r'\s+', ' ', re.sub('[​-‏]', '', t)).strip()
edge = lambda t: re.sub(r'\s+([،.])', r'\1', re.sub('[‏"{}]', '', t)).strip(' .،"')
out = {'note': 'Generated by scripts/guide/extract-texts.py. Do not edit by hand: quotes are cut from the editions named here.',
       'editions': {'hadith': 'github.com/fawazahmed0/hadith-api (ara-*)', 'quran': 'Tanzil Uthmani, as bundled in npm quran-validator 1.3.0'}, 'hadith': {}, 'quran': {}}
for k, (book, num, a, b) in HADITH.items():
    h = narration(book, num); full = clean(h['text']); s, e, t = cut(full, a, b)
    t = NFC(t); raw, fixes = t, []
    for wrong, right in EMEND.get(k, []):
        wrong, right = NFC(wrong), NFC(right)
        if wrong not in t: raise SystemExit(f'{k}: misprint not found')
        t = t.replace(wrong, right); fixes.append(f'{wrong} ← {right}')
    out['hadith'][k] = {'text': edge(t), 'book': book, 'bookName': BOOK[book], 'number': num, 'url': f'https://sunnah.com/{book}:{num}',
                        'grades': [f"{g['name']}: {g['grade']}" for g in h['grades']], 'raw': raw, **({'emended': fixes} if fixes else {})}
V = {(v['surah'], v['ayah']): v['text'] for v in json.load(open(f'{Q}/data/quran-verses.json', encoding='utf-8'))}
NAMES = {2: 'البقرة', 3: 'آل عمران', 7: 'الأعراف', 14: 'إبراهيم', 17: 'الإسراء', 20: 'طه', 25: 'الفرقان', 28: 'القصص'}
for k, (su, ay, a, b) in AYAT.items():
    s, e, t = cut(V[(su, ay)], a, b)
    out['quran'][k] = {'text': re.sub('[ ]*[ۖ-ۜ]$', '', t), 'surah': su, 'ayah': ay, 'surahName': NAMES[su], 'from': s, 'to': e, 'ayahText': V[(su, ay)], 'url': f'https://tanzil.net/#{su}:{ay}'}
json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for s in ('hadith', 'quran'):
    for k, v in out[s].items(): print(k, '|', v['text'])
