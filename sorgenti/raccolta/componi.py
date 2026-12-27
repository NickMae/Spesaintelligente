"""Unisce ricette e traduzioni nel file letto dall'app: python3 raccolta/componi.py base.json traduzioni.json testi.json public/ricette.json"""
import json, re, sys
base, tr, pre, out = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), json.load(open(sys.argv[3])), sys.argv[4]
FIX = [(r'\bcome desiderat[oaie]\b|\ba piacere\b|\bcome si desidera\b|\ba gusto\b|\bal gusto\b', 'quanto basta'), (r'\bcilantro\b', 'coriandolo'), (r'\bpellicola trasparente\b|\bfilm trasparente\b', 'pellicola'), (r'\bcarta da cottura\b', 'carta da forno'), (r'\bmelanzan[ea]? aubergine\b', 'melanzane'), (r'\bcucchiaino da t[eè]\b', 'cucchiaino'), (r'\btsp\b\.?', 'cucchiaini'), (r'\btbsp\b\.?', 'cucchiai'), (r'\blbs?\b\.?', 'libbre'), (r'\bcups\b', 'tazze'), (r'\bcup\b', 'tazza'), (r'\bea\.\s?', ''), (r'(\d+) °C \(\1 ?°C\)', r'\1 °C'), (r'°\s+C\b', '°C'), (r'\s+([,.;:])(?=\s|$)', r'\1'), (r'\s{2,}', ' ')]
stat = dict(vuote=0, numeri=0, simboli=0, lunghe=0)
nums = lambda x: sorted(re.findall(r'\d+', re.sub(r'(?<=\d)[.,](?=\d)', '', x)))
def t(key):
    src = pre.get(key); r = tr.get(key, '').strip()
    # Si scarta la traduzione che cambia i numeri o perde simboli: quantità e temperature non si toccano.
    if not src or not r: stat['vuote'] += 1; return None
    if nums(src) != nums(r): stat['numeri'] += 1; return None
    if '\u2047' in r: r = r.replace('\u2047', '').strip(); stat['simboli'] += 1
    if len(r) > 2.6 * len(src) + 30: stat['lunghe'] += 1; return None
    for a, b in FIX: r = re.sub(a, b, r, flags=re.I)
    return r[:1].upper() + r[1:]
L, drop = [], 0
for r in base:
    r = {k: v for k, v in r.items() if k != 'k'}
    if r['w'] == 'en':
        n = t('T ' + r['n']); ing = [t(i['x']) for i in r['i']]; st = [t(p) for p in r['p']]; miss = sum(x is None for x in st)
        if miss > max(1, len(st) * .25): drop += 1; continue
        r['o'] = r['n']; r['n'] = (n or r['n']).rstrip('.')
        r['i'] = [{**i, 'x': x or i['x']} for i, x in zip(r['i'], ing)]; r['p'] = [x or s for x, s in zip(st, r['p'])]
        if miss: r['g'] = 0
    for k in ('n', 'o'):
        if k in r: r[k] = re.sub(r'^user:[^/]+/', '', r[k], flags=re.I); r[k] = r[k][:1].upper() + r[k][1:]
    L.append(r)
json.dump(L, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print('ricette', len(L), 'scartate', drop, stat, 'per menu', sum(1 for r in L if r.get('g')))
