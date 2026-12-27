#!/usr/bin/env python3
"""Estrae i nutrienti per 100 g dal dataset pubblico USDA FoodData Central, SR Legacy (aprile 2018).

Uso: python3 scripts/nutrienti.py CARTELLA_CSV
Nessun valore e' scritto a mano: ogni riga riporta l'identificativo FDC da cui proviene.
Se una voce del catalogo non esiste nel dataset lo script si ferma.
"""
import csv, json, pathlib, sys

here = pathlib.Path(__file__).resolve().parent.parent
base = next(p.parent for p in pathlib.Path(sys.argv[1]).rglob('food_nutrient.csv'))
# Ordine usato anche in src/core/catalog.ts
IDS = ['1008', '1003', '1005', '1004', '1079', '2000', '1258', '1093', '1087', '1089', '1092', '1162', '1114', '1178', '1177']
desc = {r['description']: r['fdc_id'] for r in csv.DictReader(open(base / 'food.csv', encoding='utf-8'))}
want, missing = {}, []
for line in (here / 'src/data/foods.txt').read_text(encoding='utf-8').splitlines():
    if not line.strip() or line.startswith('#'):
        continue
    f = line.split('|')
    if len(f) != 11:
        sys.exit(f'riga con {len(f)} campi: {line}')
    name = f[8].lstrip('~')
    if not name:
        continue
    if name in desc:
        want[f[0]] = desc[name]
    else:
        missing.append((f[0], name))
if missing:
    sys.exit(f'voci non trovate: {missing}')
need = set(want.values())
val = {}
for r in csv.DictReader(open(base / 'food_nutrient.csv', encoding='utf-8')):
    if r['fdc_id'] in need and r['nutrient_id'] in IDS:
        val[(r['fdc_id'], r['nutrient_id'])] = float(r['amount'])
out = {}
for food, fdc in sorted(want.items()):
    v = [val.get((fdc, i)) for i in IDS]
    # Come in etichetta UE: carboidrati senza fibre, sale = sodio x 2,5.
    if v[2] is not None:
        v[2] = round(max(0, v[2] - (v[4] or 0)), 2)
    if v[7] is not None:
        v[7] = round(v[7] * 2.5 / 1000, 3)
    out[food] = [int(fdc), *v]
(here / 'src/data/nutrients.json').write_text('{\n' + ',\n'.join(f'{json.dumps(k)}:{json.dumps(v, separators=(",", ":"))}' for k, v in out.items()) + '\n}\n', encoding='utf-8')
print(len(out), 'alimenti con valori,', sum(x is None for v in out.values() for x in v), 'valori assenti nel dataset')
