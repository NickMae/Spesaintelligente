"""Unisce ricette e traduzioni nel file letto dall'app: python3 raccolta/componi.py base.json traduzioni.json testi.json public/ricette.json artusi.json"""
import json, pathlib, re, sys
base, tr, pre, out = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), json.load(open(sys.argv[3])), sys.argv[4]
if len(sys.argv) > 5: base += json.load(open(sys.argv[5]))  # Artusi
FIX = [(r'\bcome desiderat[oaie]\b|\ba piacere\b|\bcome si desidera\b|\ba gusto\b|\bal gusto\b', 'quanto basta'), (r'\bcilantro\b', 'coriandolo'), (r'\bpellicola trasparente\b|\bfilm trasparente\b', 'pellicola'), (r'\bcarta da cottura\b', 'carta da forno'), (r'\bmelanzan[ea]? aubergine\b', 'melanzane'), (r'\bcucchiaino da t[eè]\b', 'cucchiaino'), (r'\btsp\b\.?', 'cucchiaini'), (r'\btbsp\b\.?', 'cucchiai'), (r'\blbs?\b\.?', 'libbre'), (r'\bcups\b', 'tazze'), (r'\bcup\b', 'tazza'), (r'\bea\.\s?', ''), (r'(\d+) °C \(\1 ?°C\)', r'\1 °C'), (r'°\s+C\b', '°C'), (r'\s+([,.;:])(?=\s|$)', r'\1'), (r'\s{2,}', ' ')]
TIT = dict(l.rstrip('\n').split('|') for l in open(pathlib.Path(__file__).with_name('titoli.txt'), encoding='utf-8') if l[0] != '#')
# Correzioni alle ricette italiane: tipo sbagliato, o non adatte a un menu proposto da solo.
DOLCI = set('berlingozzo biscotti-al-cioccolato brioche budino-al-cacao biscotti-alle-mele biscotti-integrali-alla-nocciola bombette-deliziose biscotti-variegati-alle-carrube-e-nocciole ciambella-al-cioccolato crostata-di-ricotta cookies-ai-mirtilli-rossi lingue-di-gatto migliaccio miaccetto propato-della-zita tiramisu tiramisu-alla-nuccio tozzetti torta-di-zucca torta-magia-di-autunno beccute'.split())
FUORI = {'Ayam Buah Keluak', 'Canalini innamorati del mare', 'Carpaccio di salmone al profumo di aneto', 'Ciajoncìe dolci', 'Bombette deliziose', 'Frittelloni', 'Ghiotta', 'Mallone', 'Pape', 'Panir', 'Pasta Obbedisco', 'Riso con polmone', 'Rane al limone', 'Stovies', 'Strufuggiu', 'Tirtlen', 'Torta di riso', 'Timballo', 'Lumache', 'Trancio di tonno marinato', 'Rafanata', 'Mousse di sogliola in bellavista', 'Crema fritta I', 'Crema fritta II', 'Arnioni per colazione', 'Arnioni alla parigina', 'Budino di cervelli di maiale'}
SECONDI = {'Pollo al limone', 'Maiale alla Stroganoff', 'Seitan con patate', 'Seitan in spezzatino'}; PRIMI = {'Penne peperoni e mascarpone'}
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
# Cibi crudi: nel dubbio si avvisa. 1 = uovo, 2 = pesce o carne.
RAW_EGG = r'tiramis|mousse|maiones|mayonnais|aioli|zabaion|zabaglione|carbonara|eggnog|hollandaise|olandese|semifreddo|caesar|b[eé]arnaise|raw egg|uov[ao] crud|cookie dough|royal icing|meringue|meringa|marshmallow|soft.boiled|poached egg|in camicia|alla coque'
RAW_MEAT = r'carpaccio|tartare\b|ceviche|cebiche|sashimi|sushi|poke bowl|ahi poke|gravlax|gravad|crudo di|raw (beef|fish|meat|salmon|tuna)|kitfo|gored gored|ossenworst|mett\b|marinat[oei] crud|alici marinate'
HEAT = r'°|\b(oven|bake|baked|baking|boil\w*|simmer\w*|fry|fried|frying|cook|cooked|cooking|grill\w*|roast\w*|steam\w*|saut\w*|microwave|toast\w*|forno|bolli\w*|cuoc\w*|cott[oaei]|cottura|frigg\w*|frittur\w*|fuoco|rosol\w*|padella|less\w*|griglia)\b'
def crudo(r):
    f = {x for i in r['i'] for x in [i.get('f'), *i.get('a', [])]}; text = ' '.join([r['n'], *r['p']]); egg = f & {'uova', 'tuorlo', 'albume'}
    if re.search(RAW_MEAT, text, re.I): return 2
    if egg and (r.get('c') or re.search(RAW_EGG, r['n'] + ' ' + text, re.I) or not re.search(HEAT, ' '.join(r['p']), re.I)): return 1
    return 0
L, drop = [], 0
for r in base:
    r = {k: v for k, v in r.items() if k != 'k'}; c = crudo(r); r.pop('c', None)
    if c: r['c'] = c
    if c == 2: r['g'] = 0
    if r['w'] == 'en':
        n = t('T ' + r['n']); ing = [t(i['x']) for i in r['i']]; st = [t(p) for p in r['p']]; miss = sum(x is None for x in st)
        if miss > max(1, len(st) * .25): drop += 1; continue
        r['o'] = r['n']; r['n'] = (n or r['n']).rstrip('.')
        r['i'] = [{**i, 'x': x or i['x']} for i, x in zip(r['i'], ing)]; r['p'] = [x or s for x, s in zip(st, r['p'])]
        r['n'] = re.sub(r'^Utente:[^/]+/', '', r['n']); r['n'] = re.sub(r'\b(i{1,3}|iv|vi{0,3}|ix|x)$', lambda m: m[0].upper(), r['n'])
        hand = TIT.pop(r['id'][4:], None)
        if hand: r['n'] = hand.lstrip('!')
        if miss or not hand or hand[0] == '!': r['g'] = 0
    else:
        if r['id'][4:] in DOLCI: r['y'], r['e'] = 'dolce', '🍰'
        if r['n'] in SECONDI: r['y'] = 'secondo'
        if r['n'] in PRIMI: r['y'] = 'primo'
        if r['y'] == 'dolce' or r['n'] in FUORI: r['g'] = 0
    if r['w'] == 'en' and r['y'] in ('primo', 'secondo', 'piatto unico', 'contorno') and re.search(r'\b(cake|cookies?|cupcakes?|brownies?|fudge|candy|ice cream|cheesecake|frosting|muffins?|sweet fritters)\b', r['o'], re.I) and any(i.get('f') in ('zucchero', 'zucchero-canna', 'zucchero-velo', 'cioccolato') for i in r['i']): r['y'] = 'dolce'
    # Proponibile in base alla dispensa: italiana, piatto vero, ogni ingrediente riconosciuto.
    need = [i for i in r['i'] if not i.get('o')]
    if r['w'] != 'en' and r['y'] in ('primo', 'secondo', 'piatto unico', 'contorno') and len(need) >= 2 and all('f' in i for i in need) and not r.get('c') and r['n'] not in FUORI: r['b'] = 1
    for k in ('n', 'o'):
        if k in r: r[k] = re.sub(r'^user:[^/]+/', '', r[k], flags=re.I); r[k] = r[k][:1].upper() + r[k][1:]
    if r['n'].lower() == 'sandbox' or r.get('o', '').lower().endswith('sandbox'): drop += 1; continue
    L.append(r)
json.dump(L, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print('titoli senza ricetta', list(TIT)); print('ricette', len(L), 'scartate', drop, stat, 'per menu', sum(1 for r in L if r.get('g')))
