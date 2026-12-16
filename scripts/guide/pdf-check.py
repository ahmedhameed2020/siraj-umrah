"""Searches a booklet the way a phone does (PDFium): every title must be found, every font embedded, every link alive.
   python3 scripts/guide/pdf-check.py file.pdf ...      needs: pip install pypdfium2 pikepdf"""
import json, re, sys, unicodedata
import pikepdf, pypdfium2
bare = lambda s: re.sub(r'[^\w]+', ' ', re.sub(r'[ؐ-ًؚ-ٰٟۖ-ۭـ​-‏]', '', unicodedata.normalize('NFC', s.replace('ٱ', 'ا').replace('ﷺ', ' صلى الله عليه وسلم ')))).strip()
history = json.load(open('src/content/guide/data/history.json'))
latest = {h['item']: h['content'] for h in history if h['lang'] == 'ar' and not h['item'].startswith(('picture.', 'audio.'))}
bad = 0
for f in sys.argv[1:]:
    doc = pypdfium2.PdfDocument(f); text = bare(' '.join(p.get_textpage().get_text_range() for p in doc))
    lines = [(i, bare(c['title'])) for i, c in latest.items() if not i.startswith(('drawing.', 'fix.'))]
    lines += [(i, bare(b)) for i, c in latest.items() if not i.startswith(('drawing.', 'fix.')) for b in c.get('body', [])]
    lines += [(i, bare(q)) for i, c in latest.items() if not i.startswith('fix.') for k in ('quranText', 'hadithText') for q in c.get(k, [])]
    found = [(i, t) for i, t in lines if t in text]; lost = [(i, t) for i, t in lines if t not in text]
    pdf = pikepdf.open(f); named = set(str(k)[1:] for k in pdf.Root.get('/Dests', {}).keys())
    fonts = [o for o in pdf.objects if isinstance(o, pikepdf.Dictionary) and o.get('/Type') == pikepdf.Name.FontDescriptor]
    loose = [str(o.FontName) for o in fonts if not any(k in o for k in ('/FontFile', '/FontFile2', '/FontFile3'))]
    inner = [str(a.get('/Dest', ''))[1:] for p in pdf.pages for a in p.get('/Annots', []) if '/Dest' in a]
    dead = [d for d in inner if d not in named]
    print(f"{f}: {len(doc)} صفحة، وُجد {len(found)} من {len(lines)} جملة، خطوط غير مضمنة {loose}، روابط داخلية {len(inner)} منها معطلة {len(dead)}")
    for i, t in lost[:8]: print('   لم يوجد:', i, '|', t[:90])
    bad += len(loose) + len(dead)
sys.exit(1 if bad else 0)
