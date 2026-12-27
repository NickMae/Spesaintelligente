#!/usr/bin/env python3
"""Peso in grammi di un pezzo (piccolo, medio, grande, fetta, foglia) da USDA FoodData Central, SR Legacy (aprile 2018).

Uso: python3 scripts/pezzi.py CARTELLA_CSV
Nessun peso e' scritto a mano. Solo alimenti che l'app misura in grammi.
"""
import csv, json, pathlib, re, sys

here = pathlib.Path(__file__).resolve().parent.parent
base = next(p.parent for p in pathlib.Path(sys.argv[1]).rglob('food_portion.csv'))
fdc = {r['description']: r['fdc_id'] for r in csv.DictReader(open(base / 'food.csv', encoding='utf-8'))}
por = {}
for r in csv.DictReader(open(base / 'food_portion.csv', encoding='utf-8')):
    por.setdefault(r['fdc_id'], []).append((float(r['amount'] or 1), r['modifier'].lower(), float(r['gram_weight'])))
NO = re.compile(r'cup|\boz|tbsp|tablespoon|tsp|\blb|serving|nlea|cubic|quart|package|dash|pint|bottle|\bstick|\bpat\b|cooked|wedge|strip|ring|melon balls|miniature|slices|chips|treat|sponge|bar\b|piece|shell|crust|half|breast|floweret|fillet|duck|chicken|bunch|stalks?$(?<!stalk)|package|sheet')
WHOLE = re.compile(r'potato|^(artichoke|leek|cucumber|pepper|link|head|fruit|beet|ear|melon|spear|stalk|plantain|root|radish|cookie|ladyfinger|slice|rusk|cracker|cherry|floweret|sprout|flower|sprig|leek|litchi|sweetpotato)')
SKIP = {'pomodorini', 'insalata', 'sardine', 'granchio', 'tamarindo', 'caramelle', 'sale', 'pepe', 'aneto', 'broccoli', 'pasta-sfoglia', 'cocco', 'capesante', 'funghi-misti', 'coriandolo', 'crescione', 'prezzemolo', 'sottaceti'}
# Pesce e carne senza peso: si usa la porzione ufficiale italiana, vedi core/pezzi.ts.
out = {}
for line in (here / 'src/data/foods.txt').read_text(encoding='utf-8').splitlines():
    f = line.split('|')
    if line.startswith('#') or len(f) != 11 or f[3] != 'g' or f[0] in SKIP:
        continue
    k = {}
    for a, m, g in por.get(fdc.get(f[8].lstrip('~')), []):
        if NO.search(m) or not a or ('cherry' in m and f[0] != 'ciliegie'):
            continue
        w = round(g / a, 1)
        if re.search(r'\bslice', m):
            if 'fetta' not in k or 'medium' in m: k['fetta'] = w
        elif re.search(r'\blea(f|ves)', m): k['foglia'] = max(w, k.get('foglia', 0))
        elif 'extra' in m: continue
        elif 'small' in m: k.setdefault('piccolo', w)
        elif 'large' in m: k.setdefault('grande', w)
        elif 'medium' in m: k.setdefault('medio', w)
        elif WHOLE.search(m): k.setdefault('medio', w)
    if f[0] == 'pancarre': k = {}
    if k: out[f[0]] = k
# Il ciliegino e' una porzione della stessa voce del pomodoro.
out['pomodorini'] = {'medio': next(g for a, m, g in por[fdc['Tomatoes, red, ripe, raw, year round average']] if m == 'cherry')}
(here / 'src/data/pezzi.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
print(len(out), 'alimenti'); [print(a, b) for a, b in out.items()]
