"""scripts/guide/translations/{en,ur}.txt → src/content/guide/data/translations.json. The txt files are what a translator edits.
Checks that every record has the same lines (body count, men, women, …) as its Arabic. Usage: import-translations.py <arabic-dump.json>"""
import json, re, sys
ar = {r['id']: r for r in json.load(open(sys.argv[1]))}
KEYS = {'M': 'men', 'F': 'women', 'K': 'correct', 'Y': 'why', 'V': 'review', 'D': 'difference', 'N': 'notice'}
out, bad = {}, []
for lang in ('en', 'ur'):
    part, rec, cur = {'chapters': {}, 'terms': {}, 'meanings': {}}, {}, None
    sec = ''
    for line in open(f'scripts/guide/translations/{lang}.txt', encoding='utf8').read().split('\n'):
        if not line.strip(): continue
        if line[0] == '#': sec = line[1:]; continue
        if sec != 'records': k, v = line.split('|', 1); part[sec][k] = v; continue
        m = re.match(r'^([TBMFKYVDN]):(.*)$', line)
        if not m: cur = rec.setdefault(line, {'title': '', 'body': []}); continue
        if m[1] == 'T': cur['title'] = m[2]
        elif m[1] == 'B': cur['body'].append(m[2])
        else: cur[KEYS[m[1]]] = m[2]
    for i, a in ar.items():
        t = rec.get(i)
        if not t: bad.append(f'{lang} {i}: missing'); continue
        if len(t['body']) != len(a['body']): bad.append(f"{lang} {i}: body {len(t['body'])}≠{len(a['body'])}")
        for k in KEYS.values():
            if bool(t.get(k)) != bool(a.get(k)): bad.append(f'{lang} {i}: {k}')
        for q in a['quotes']:
            if q not in part['meanings']: bad.append(f'{lang} meaning {q}')
        nums = lambda o: sorted(re.findall(r'\d{3}', ' '.join(o['body'])))
        if nums(t) != nums(a): bad.append(f'{lang} {i}: numbers {nums(t)}≠{nums(a)}')
        for w in a['terms']:
            if w and w not in part['terms']: bad.append(f'{lang} term {w}')
    bad += [f'{lang} {i}: not in Arabic' for i in rec if i not in ar]
    out[lang] = {**part, 'records': rec}
print('\n'.join(bad) or 'كل الترجمات مطابقة لبنية العربي')
json.dump(out, open('src/content/guide/data/translations.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1)
sys.exit(bool(bad))
