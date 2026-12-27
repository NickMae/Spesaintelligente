"""Unisce ricette e traduzioni nel file letto dall'app: python3 raccolta/componi.py base.json traduzioni.json public/ricette.json"""
import json, re, sys
base, tr, out = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), sys.argv[3]
FIX = [(r'\bforno olandese\b', 'casseruola di ghisa'), (r'\bcilantro\b', 'coriandolo'), (r'\bzucchero semolato bianco\b', 'zucchero'), (r'\bcucchiaini?no da tè\b', 'cucchiaino'), (r'\s+([,.;:])', r'\1'), (r'\s{2,}', ' ')]
bad = 0
def t(s):
    global bad
    r = tr.get(s, '').strip()
    # La traduzione si scarta se perde i numeri: quantità e temperature non possono cambiare.
    nums = lambda x: sorted(re.findall(r'\d+', re.sub(r'[.,](?=\d)', '', x)))
    if not r or (nums(s) != nums(r) and re.search(r'\d', s)) or len(r) > 3 * len(s) + 40: bad += 1; return None
    for a, b in FIX: r = re.sub(a, b, r, flags=re.I)
    return r
L, drop = [], 0
for r in base:
    r = {k: v for k, v in r.items() if k != 'k'}
    if r['w'] == 'en':
        n = t(r['n']); ing = [t(i['x']) for i in r['i']]; st = [t(p) for p in r['p']]
        # Un passaggio non tradotto bene resta in inglese; se sono molti la ricetta non entra.
        miss = sum(x is None for x in st)
        if miss > max(1, len(st) * .25): drop += 1; continue
        r['o'] = r['n']; r['n'] = (n or r['n']).rstrip('.'); r['n'] = r['n'][:1].upper() + r['n'][1:]
        r['i'] = [{**i, 'x': x or i['x']} for i, x in zip(r['i'], ing)]; r['p'] = [x or s for x, s in zip(st, r['p'])]
        if miss: r['g'] = 0
    L.append(r)
json.dump(L, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print('ricette', len(L), 'scartate', drop, 'righe non tradotte', bad, 'per menu', sum(1 for r in L if r.get('g')))
