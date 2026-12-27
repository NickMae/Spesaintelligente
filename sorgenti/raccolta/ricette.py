"""Interpreta le pagine Wikibooks (CC BY-SA 4.0) e le trasforma in ricette collegate al catalogo alimenti.
Uso: ricette.py CARTELLA_WIKI CARTELLA_USDA USCITA.json — nessuna quantità inventata: se manca, la riga resta senza quantità."""
import csv, html, json, pathlib, re, sys, unicodedata, collections
W, U, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3]; here = pathlib.Path(__file__).resolve().parent.parent
foods = {}
for l in (here / 'src/data/foods.txt').read_text('utf-8').splitlines():
    if l and l[0] != '#': f = l.split('|'); foods[f[0]] = dict(name=f[1], cat=f[2], unit=f[3], g=float(f[4]), alias=f[9].split(';') if f[9] else [])
nutr = json.loads((here / 'src/data/nutrients.json').read_text())
def norm(s): return re.sub(r"\b(?:d|l|un|dell|all|nell|sull)\s*'\s*", '', norm0(s)).replace("'", ' ').strip()
def norm0(s): return re.sub(r'\s+', ' ', re.sub(r"[^a-z0-9' ]", ' ', unicodedata.normalize('NFD', s.lower().replace('’', "'")).encode('ascii', 'ignore').decode().replace('-', ' '))).strip()
EN = {}
for l in (here / 'raccolta/alias_en.txt').read_text('utf-8').splitlines():
    if l and l[0] != '#':
        i, a = l.split('|'); assert i in foods, i
        for x in a.split(';'): EN[norm(x)] = i
for k, i in list(EN.items()):
    for s in ('s', 'es'): EN.setdefault(k + s, i)
    if k.endswith('y'): EN.setdefault(k[:-1] + 'ies', i)
    if k.endswith('f'): EN.setdefault(k[:-1] + 'ves', i)
IT = {}
for i, f in foods.items():
    for x in [f['name'], *f['alias']]:
        IT.setdefault(norm(x), i)
EXTRA = {'uova': "uovo;uova intere", 'farina': 'farina bianca;farina 00;farina 0;farina tipo 00;farina di frumento', 'olio': "olio;olio d'oliva;olio extravergine d'oliva;olio extra vergine d'oliva;olio evo;olio extravergine di oliva", 'pasta': 'bigoli;orecchiette;trofie;trenette;bavette;vermicelli;cavatelli;ziti;tagliatelle secche;malloreddus;strozzapreti;pici;caserecce;cavatappi;sedani di pasta', 'pomodori': 'pomodoro maturo;pomodori maturi;pomodori san marzano', 'pelati': 'pelati', 'aglio': 'spicchio di aglio;spicchi di aglio;spicchio d aglio', 'parmigiano': 'parmigiano grattugiato;grana grattugiato;formaggio parmigiano', 'pepe': 'pepe bianco;pepe macinato', 'burro': 'noce di burro', 'zucchero': 'zucchero bianco;zucchero semolato', 'limoni': 'scorza di limone;buccia di limone;succo di un limone', 'arance': "scorza d'arancia;scorza di arancia", 'sedano': 'costa di sedano;gambo di sedano;coste di sedano', 'vitello': 'carne di vitello', 'manzo': 'carne di manzo;polpa di manzo;carne bovina', 'lonza': 'carne di maiale;filetto di maiale;polpa di maiale', 'agnello': 'carne di agnello;cosciotto di agnello', 'peperoncino': 'pepe di cayenna;peperoncino rosso;peperoncino piccante', 'panna': 'panna liquida;crema di latte', 'pecorino': 'pecorino sardo;pecorino grattugiato;caciocavallo;canestrato;ricotta salata;cacioricotta', 'pangrattato': 'pane grattato;pan grattato;mollica di pane;mollica', 'acqua': 'acqua tiepida;acqua calda;acqua fredda;acqua bollente', 'fagioli-secchi': 'fagioli', 'lenticchie': 'lenticchie rosse', 'noce-moscata': 'noce moscata', 'dragoncello': 'erbe aromatiche;odori;aromi', 'liquore': 'maraschino;amaretto;kirsch;sambuca;alchermes;cointreau;strega', 'cannella': 'cannella in polvere', 'mandorle': 'farina di mandorle;mandorle pelate;pasta di mandorle', 'cacao': 'cacao in polvere;cacao amaro in polvere', 'zucca': 'polpa di zucca;fiori di zucca', 'finocchi': 'finocchi', 'aneto': 'finocchietto selvatico', 'vino-bianco': 'bicchiere di vino bianco', 'brodo': 'brodo vegetale;dado da brodo;acqua o brodo', 'cime-rapa': 'broccoletti di rapa', 'caffe-bevanda': 'caffe amaro;caffe forte', 'pancetta': 'lardo di colonnata;guanciale di maiale', 'strutto': 'sugna'}
for i, a in EXTRA.items():
    for x in a.split(';'): IT[norm(x)] = i
for bad in ('strutto', 'olio', 'more', 'alici'): pass
IT.update({'carne macinata': 'macinato', 'carne trita': 'macinato', 'latte': 'latte', 'fagioli': 'fagioli-secchi', 'ceci': 'ceci-secchi', 'riso': 'riso', 'soda': 'bicarbonato', 'coriandolo': 'coriandolo', 'finocchio': 'finocchi', 'lievito': 'lievito-dolci', 'vino': 'vino-rosso', 'te': 'te', 'brodo': 'brodo', 'pesce': 'pesce-bianco', 'sugo': 'ragu-pronto', 'formaggio': 'cheddar', 'formaggio grattugiato': 'parmigiano', 'gelatina': 'gelatina', 'cotto': None, 'crudo': None, 'polenta': 'polenta', 'prosciutto': 'prosciutto-crudo', 'acciughe': 'acciughe', 'alici': 'alici-fresche', 'olio': 'olio', 'olio di oliva': 'olio', 'olio oliva': 'olio', 'cavolo': 'verza', 'lauro': 'alloro', 'rosso uovo': 'tuorlo', 'rossi uovo': 'tuorlo', 'tuorlo uovo': 'tuorlo', 'tuorli uovo': 'tuorlo', 'chiara uovo': 'albume', 'pescespada': 'pesce-spada', 'gherigli di noce': 'noci', 'pennette': 'pasta', 'crema pasticcera': 'budino', 'cola': None, 'ali': None})
for k, i in list(IT.items()):
    if i and len(k) > 4 and k[-1] in 'aeo' and ' ' not in k:
        for v in {'a': 'e', 'e': 'i', 'o': 'i'}[k[-1]]: IT.setdefault(k[:-1] + v, i)
MAXW = 5
def find(text, D):
    """Il nome più lungo vince; a parità, quello che compare prima."""
    w = norm(text).split(); best = None
    for n in range(min(MAXW, len(w)), 0, -1):
        for i in range(len(w) - n + 1):
            k = ' '.join(w[i:i + n])
            if D.get(k): return D[k], i, n
    return None
# Misure casalinghe dal dataset USDA: grammi per tazza, cucchiaio e pezzo medio.
base = next(p.parent for p in U.rglob('food_portion.csv')); by = {str(v[0]): k for k, v in nutr.items()}; same = collections.defaultdict(list)
for k, v in nutr.items(): same[str(v[0])].append(k)
CUP, TB, PC = {}, {}, {}
for r in csv.DictReader(open(base / 'food_portion.csv', encoding='utf-8')):
    if r['fdc_id'] not in same: continue
    m = r['modifier'].lower(); a = float(r['amount'] or 1); g = float(r['gram_weight']) / (a or 1)
    for i in same[r['fdc_id']]:
        if m.startswith('cup'): CUP.setdefault(i, g)
        elif m.startswith(('tbsp', 'tablespoon')): TB.setdefault(i, g)
        elif m.startswith(('tsp', 'teaspoon')): TB.setdefault(i, g * 3)
        elif re.match(r'(medium|fruit|clove|large|pepper|potato|onion|leaf|whole|stalk, medium|egg)', m) and (i not in PC or m.startswith('medium')): PC[i] = g
PC.update(aglio=4, uova=55, limoni=90, cipolla=110, carote=70, sedano=40, patate=170, pomodori=120, zucchine=200, melanzane=350, peperoni=160, alloro=.2, peperoncino=8, albume=33, tuorlo=17, salsiccia=90, pane=80, **{'petto-pollo': 200, 'pollo-intero': 1300, 'cosce-pollo': 150, 'lievito-dolci': 16, 'lievito-fresco': 25, 'lievito-birra': 7, 'chiodi-garofano': .1, 'cannella': 3, 'brodo': 10, 'cipollotti': 15, 'porri': 90, 'cetrioli': 250, 'vaniglia': 3, 'burro': 113, 'acciughe': 4, 'pasta-sfoglia': 230, 'pasta-frolla': 230, 'finocchi': 230, 'carciofi': 120, 'verza': 900, 'insalata': 300, 'salvia': .5, 'basilico': .5, 'menta': .5})
LIQ = lambda i: foods[i]['unit'] == 'ml'
FILL = {'spezie': 60, 'formaggi': 110, 'latticini': 225, 'condimenti': 230, 'dolci': 200, 'verdura': 130, 'frutta': 150, 'cereali': 160, 'legumi': 180, 'frutta secca': 130, 'pane': 100, 'conserve': 220, 'carne': 140, 'salumi': 140, 'pesce': 150, 'uova': 240}
def cup(i): return CUP.get(i) or (TB[i] * 16 if i in TB else 240 * foods[i]['g'] if LIQ(i) else FILL.get(foods[i]['cat']))
FR = {'½': .5, '⅓': 1/3, '⅔': 2/3, '¼': .25, '¾': .75, '⅛': .125, '⅜': .375, '⅝': .625, '⅞': .875, '⅙': 1/6, '⅕': .2}
def num(s):
    s = s.strip(); t = 0; ok = False
    for x in FR:
        if x in s: t += FR[x]; s = s.replace(x, ' '); ok = True
    s = s.replace('⁄', '/')
    for m in re.finditer(r'(\d+)\s*/\s*(\d+)', s):
        if int(m[2]): t += int(m[1]) / int(m[2]); ok = True
    s = re.sub(r'\d+\s*/\s*\d+', ' ', s); m = re.search(r'\d+(?:[.,]\d+)?', s)
    if m: t += float(m[0].replace(',', '.')); ok = True
    return t if ok else None
N = r'(\d+\s*[/⁄]\s*\d+|\d+(?:[.,]\d+)?(?:\s*[½⅓⅔¼¾⅛⅜⅝⅞])?(?:\s+\d+\s*[/⁄]\s*\d+)?|\d+\s*[/⁄]\s*\d+|[½⅓⅔¼¾⅛⅜⅝⅞⅙⅕])'; R = N + r'(?:\s*(?:-|–|—|to|or|o|a)\s*' + N + ')?'
UN = [(r'kilograms?|kilos?|kg|chili|chilo|kilogrammi|kilogrammo', 1000, 'g'), (r'grams?|grammi|grammo|gr|g', 1, 'g'), (r'etti|etto|hg', 100, 'g'), (r'pounds?|lbs?', 453.6, 'g'), (r'fluid ounces?|fl\.? ?oz', 29.6, 'v'), (r'ounces?|oz', 28.35, 'g'), (r'millilit(?:er|re)s?|millilitri|ml|cc', 1, 'v'), (r'centilit(?:er|re)s?|centilitri|cl', 10, 'v'), (r'decilit(?:er|re)s?|decilitri|dl', 100, 'v'), (r'lit(?:er|re)s?|litri|litro|l|lt', 1000, 'v'), (r'quarts?|qt', 946, 'v'), (r'pints?|pt', 473, 'v'), (r'gallons?', 3785, 'v'), (r'cups?|c\.', 240, 'c'), (r'tazzine|tazzina', 60, 'c'), (r'tazze|tazza', 240, 'c'), (r'bicchieri|bicchiere', 200, 'c'), (r'bicchierini|bicchierino', 40, 'c'), (r'tablespoons?|tbsps?|tbs|tb|cucchiai|cucchiaio', 15, 'c'), (r'teaspoons?|tsps?|cucchiaini|cucchiaino', 5, 'c'), (r'pinch(?:es)?|dash(?:es)?|pizzichi|pizzico', .4, 'g'), (r'handfuls?|manciate|manciata', 15, 'g')]
def grams(t, i):
    """Prima le misure metriche, poi peso, poi volume, infine i pezzi."""
    L = re.sub(r"\b(?:un|uno|una|a|an|one)\s+(?=(?:heaping |level |large |small |scant |generous |abbondante |piccolo )?(?:cup|tablespoon|teaspoon|tbsp|tsp|pinch|dash|handful|pound|pint|quart|cucchia|pizzico|manciata|bicchier|tazz|litro|etto|chilo))", '1 ', t.lower()); L = re.sub(r'\b(heaping|level|scant|generous|rounded|packed|abbondanti|abbondante|colmi|colmo|rasi|raso)\s+', '', L); L = re.sub(r'\bmezzo\b|\bmezza\b|\bhalf an?\b', '1/2', L); hit = []
    for u, k, kind in UN:
        for m in re.finditer(r'(?<![\w])' + R + r'\s*-?\s*(?:' + u + r')(?![a-zà-ù])', L):
            a, b = num(m[1]), num(m[2]) if m[2] else None
            if a is None: continue
            v = (a + b) / 2 if b and b > a else a; pr = 0 if kind == 'g' and k in (1, 1000, 100) else 1 if kind == 'g' and k > 1 else 2 if kind == 'v' else 3
            q = v * k if kind == 'g' else (v * k * foods[i]['g'] if LIQ(i) else None if cup(i) is None else v * k / 240 * cup(i))
            if q: hit.append((pr, m.start(), q))
    if hit: return min(hit)[2]
    m = re.match(r'\s*(?:circa|about|n\.|n°)?\s*' + R, L)
    if m and i in PC:
        a, b = num(m[1]), num(m[2]) if m[2] else None
        if a and a <= 40:
            v = (a + b) / 2 if b and b > a else a
            return v * PC[i]
    m = re.search(r'(?:juice|zest|rind|peel|succo|scorza|buccia|grated|white|whites|yolks?)[^\d½¼]{0,14}' + N + r'\s', L)
    if m and i in PC and (num(m[1]) or 99) <= 12: return num(m[1]) * PC[i]
    m = re.match(r"\s*(?:a|an|one|un|uno|una|un')\s", L)
    if m and i in PC: return PC[i]
    return None
def conv(m):
    p = [x.strip() for x in m[1].split('|')]; a = [x for x in p[1:] if '=' not in x]
    if not a: return ''
    if m[1].lower().startswith('convert') and len(a) >= 2:
        v, u = num(a[0]), a[1].upper()
        if u in ('F', '°F') and v: return f'{round((v - 32) / 1.8 / 5) * 5} °C'
        if u in ('OZ', 'LB') and v: return f"{round(v * (28.35 if u == 'OZ' else 453.6))} g"
        return f'{a[0]} {a[1]}'
    return '' if p[0].lower() in ('recipe', 'recipesummary', 'recipe summary', 'libro di cucina', 'avanzamento', 'interprogetto', 'nutritionsummary', 'nutrition summary') else (a[-1] if len(a[-1]) < 40 and p[0].lower() in ('nowrap', 'frac', 'nutrition') else '')
def frac(m):
    p = m[1].split('|')[1:]; return (f'{p[0]} {p[1]}/{p[2]}' if len(p) == 3 else f'{p[0]}/{p[1]}' if len(p) == 2 else p[0] if p else '')
def clean(s):
    s = re.sub(r'<ref[^>/]*/>|<ref.*?</ref>|<!--.*?-->', '', s, flags=re.S); s = re.sub(r'\{\{(frac(?:\|[^{}]*))\}\}', frac, s, flags=re.I)
    for _ in range(4): s = re.sub(r'\{\{([^{}]*)\}\}', conv, s)
    s = re.sub(r'\[\[(?:File|Image|Immagine|Category|Categoria)[^\[\]]*(?:\[\[[^\]]*\]\][^\[\]]*)*\]\]', '', s, flags=re.I); s = re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]*)\]\]', r'\1', s); s = re.sub(r'\[https?://\S+\s*([^\]]*)\]', r'\1', s)
    s = re.sub(r'<br\s*/?>', ' ', s); s = re.sub(r'<[^>]+>', '', s); s = html.unescape(s).replace('\u2044', '/').replace("'''", '').replace("''", ''); s = re.sub(r'(\d{3})\s*(?:°|degrees?|º)\s*F(?:ahrenheit)?\b', lambda m: f'{round((int(m[1]) - 32) / 1.8 / 5) * 5} °C', s)
    return re.sub(r'\s+', ' ', re.sub(r'\(\s*\)', '', s)).strip(' .;:')
def every(text, D, main):
    """Tutti gli altri alimenti nominati nella riga: servono per allergie e diete."""
    w = norm(text).split(); used = set(); out = []
    for n in range(min(MAXW, len(w)), 0, -1):
        for i in range(len(w) - n + 1):
            k = D.get(' '.join(w[i:i + n]))
            if k and not used & set(range(i, i + n)):
                used |= set(range(i, i + n))
                if k != main and k not in out: out.append(k)
    return out
def sections(w): 
    p = re.split(r'\n(==+)\s*([^=\n]+?)\s*\1[^\n]*', '\n' + w); out = [('', 0, p[0])]
    for i in range(1, len(p) - 2, 3): out.append((p[i + 1].lower().strip(), len(p[i]), p[i + 2]))
    return out
DROP = re.compile(r'cannabis|marijuana|space cake|drug|insect|placenta|pet food|dog biscuit|dog food|cat food|homebrew|wine making|spice mix$|baby formula', re.I)
TYPES_EN = [('bevanda', r'beverage|cocktail|drink|smoothie'), ('dolce', r'dessert|cake|cookie|candy|pie recipes|sweet|pudding|ice cream|frosting|brownie|chocolate recipes|confection|muffin|pastr'), ('salsa', r'sauce|dip|condiment|spice mix|salad dressing|marinade|jam|stock|spread|seasoning|gravy|chutney|pickle'), ('pane', r'bread|dough|pancake|waffle|biscuit'), ('primo', r'soup|pasta|noodle|rice recipes|stew|porridge|risotto'), ('contorno', r'side dish|salad|vegetable recipes|potato recipes'), ('antipasto', r'appetizer|snack|sandwich'), ('secondo', r'meat|chicken|beef|pork|fish|seafood|egg recipes|lamb|turkey|shrimp|sausage|bacon|main course|casserole|bean')]
TYPES_IT = [('bevanda', r'bevande|cocktail'), ('dolce', r'dolc|biscott|gelat|marmellat|torte dolci'), ('salsa', r'salse|impasti di base'), ('pane', r'pane e focacce|pizza'), ('primo', r'primi piatti|risotti|paste ripiene|spaghetti'), ('secondo', r'secondi'), ('contorno', r'contorni|insalate'), ('antipasto', r'antipasti|panini'), ('piatto unico', r'piatti unici|torte salate'), ('secondo', r'uova')]
IC = {'bevanda': '🥤', 'dolce': '🍰', 'salsa': '🥣', 'pane': '🥖', 'primo': '🍝', 'secondo': '🍳', 'contorno': '🥗', 'antipasto': '🥪', 'piatto unico': '🍲'}
EMO = {'riso': '🍚', 'pesce': '🐟', 'gamberi': '🍤', 'uova': '🍳', 'manzo': '🥩'}
def minutes(s):
    t = 0; s = s.lower()
    for m in re.finditer(R + r'\s*(hours?|hrs?|h|ore|ora|days?|giorni|minutes?|mins?|min|minuti|m)\b', s):
        a = num(m[1]); b = num(m[2]) if m[2] else None
        if a is None: continue
        v = b if b and b > a else a; t += v * (1440 if m[3][0] in 'g' or m[3].startswith('day') else 60 if m[3][0] in 'ho' else 1)
    return round(t)
def build(p, lang):
    w = p['w'].replace('\r', ''); title = re.sub(r'^(?:Cookbook:|Libro di cucina/Ricette/)', '', p['t']); title = re.sub(r'\s+[IVX]+$', '', title) if False else title
    if '/' in title and lang == 'it': title = title.split('/')[-1]
    cats = re.findall(r'\[\[(?:Category|Categoria):([^\]|]+)', w); box = re.search(r'\{\{\s*recipe ?summary(.*?)\n\}\}', w, re.S | re.I) or re.search(r'\{\{\s*recipe ?summary([^{}]*)\}\}', w, re.S | re.I); b = box[1] if box else ''
    f = lambda k: (re.search(r'\|\s*' + k + r'\s*=\s*([^\n|]*(?:\|[^\n|=]*)?)', b, re.I) or [None, ''])[1].strip()
    if DROP.search(title + ' ' + ' '.join(cats)): return None, 'escluso'
    ing, steps, sub = [], [], None; mode = None; IH = r'ingredient' if lang == 'en' else r'ingredient'; PH = r'procedure|preparation|directions|method|instructions|steps' if lang == 'en' else r'preparazione|procedimento|esecuzione|preparare'
    for h, lv, body in sections(w):
        if re.search(IH, h): mode = 'i'; ilv = lv
        elif re.search(PH, h): mode = 's'; ilv = lv
        elif mode and lv > ilv: pass
        else: mode = None
        if not mode: continue
        for l in body.split('\n'):
            r = l.strip()
            if mode == 'i' and re.match(r'^[*#]', r):
                c = clean(re.sub(r'^[*#:]+', '', r))
                if 1 < len(c) < 160: ing.append((r, c))
            elif mode == 's':
                bullet = re.match(r'^[*#]', r); c = clean(re.sub(r'^[*#:;]+', '', r))
                if len(c) > 12 and not re.match(r'^[{|!}]', r): steps.append(c)
    if len(ing) < 2 or not steps: return None, 'incompleto'
    if len(ing) > 32 or sum(map(len, steps)) > 6000: return None, 'troppo lungo'
    D = EN if lang == 'en' else IT; out = []; known = 0; need = 0
    for raw, c in ing:
        opt = bool(re.search(r'optional|facoltativ|a piacere|se gradit|garnish|to serve|per guarnire|per decorare|to taste', c, re.I)); body = re.sub(r'\([^)]*\)', ' ', c); hit = find(re.split(r'\b(?:or|oppure|plus)\b|,', body)[0], D) or find(body, D) or find(c, D); links = re.findall(r'\[\[(?:Cookbook:)?([^\]|#]+)', raw)
        if not hit and lang == 'en':
            for x in links: hit = hit or (find(x, D) if find(x, D) and norm(x) not in ('cup', 'gram') else None)
        x = {'x': c}
        if hit:
            i = hit[0]; g = grams(c, i); u = foods[i]; x['f'] = i
            if g:
                q = g / u['g']; q = round(q, 2 if q < 10 else 0)
                if u['unit'] == 'pz' and u['g']: q = round(g / u['g'], 1) or .1
                x['q'] = q
        a = every(c, D, x.get('f'))
        if a: x['a'] = a
        if opt: x['o'] = 1
        out.append(x)
        if not opt: need += 1; known += 'f' in x
    s = f('servings') or f('yield'); sv = num(s) if s and not re.search(r'cookie|muffin|piece|loaf|loaves|dozen|cup|slice|cake|jar|liter|oz|pancake|roll|biscuit|ball|bar', s, re.I) else None
    if s and sv and re.search(r'\d\s*[-–to]+\s*\d', s): a = re.findall(r'\d+', s); sv = (int(a[0]) + int(a[-1])) / 2
    if lang == 'it': m = re.search(r"(?:per|dosi per|ingredienti per)\s*'*\s*(\d+)(?:\s*[-/o]\s*(\d+))?\s*'*\s*(?:person|porzion|commensal)", w, re.I); sv = (int(m[1]) + int(m[2] or m[1])) / 2 if m else None
    t = minutes(f('time')) if lang == 'en' else 0; tg = 0
    if not t or t > 2880: t2 = minutes(' '.join(steps)); t = min(t2 + 15, 600) if t2 else 0; tg = 1
    text = '|'.join(cats).lower() + '|' + f('category').lower(); ty = next((k for k, rx in (TYPES_EN if lang == 'en' else TYPES_IT) if re.search(rx, text)), None)
    kc = 0; miss = 0; fl = collections.Counter()
    for x in out:
        if 'f' not in x: continue
        v = nutr.get(x['f'])
        if 'q' in x:
            g = x['q'] * foods[x['f']]['g']; fl[foods[x['f']]['cat']] += g
            if v and v[1]: kc += v[1] * g / 100
        elif foods[x['f']]['cat'] not in ('spezie',) and not x.get('o') and x['f'] not in ('olio', 'olio-semi', 'acqua'): miss += 1
    if not ty: ty = 'secondo' if fl['carne'] + fl['pesce'] + fl['uova'] > 250 else 'primo' if fl['cereali'] > 200 else 'dolce' if fl['dolci'] > 120 else 'contorno' if fl['verdura'] > 200 else 'secondo'
    if ty in ('primo', 'secondo') and fl['cereali'] >= 180 and fl['carne'] + fl['pesce'] + fl['legumi'] + fl['uova'] >= 250: ty = 'piatto unico'
    sg = 0
    if not sv or not 1 <= sv <= 24: sv = 4; sg = 1
    k = kc / sv; mainish = ty in ('primo', 'secondo', 'piatto unico', 'contorno'); diff = num(f('difficulty')) if lang == 'en' else None; lvl = 1 if diff and diff <= 2 else 3 if diff and diff >= 4 else 2 if diff else (1 if len(steps) <= 6 else 2)
    grade = int(need >= 2 and known >= need - (need > 6) and miss <= (2 if need > 5 else 1) and t and mainish and t <= 180 and (60 if ty == 'contorno' else 180) <= k <= (600 if ty == 'contorno' else 950))
    raw = 1 if any(x.get('f') in ('uova', 'tuorlo', 'albume') for x in out) and not re.search(r'cook|bake|fry|boil|simmer|heat|oven|cuoc|cott|forno|frigg|boll|scald|fuoco|cuoce', ' '.join(steps), re.I) else 0
    slug = re.sub(r'[^a-z0-9]+', '-', norm(p['t'].split(':')[-1].split('/')[-1] if lang == 'en' else p['t'].replace('Libro di cucina/Ricette/', ''))).strip('-')
    return dict(id=f'w{lang}-{slug}', n=title, y=ty, m=t, tg=tg, l=lvl, s=sv, sg=sg, g=grade, i=out, p=steps, u=p['t'], r=p['r'], w=lang, k=round(k), e=IC[ty], **({'c': 1} if raw else {})), 'ok'
if __name__ == '__main__':
    R_, C = [], collections.Counter(); ids = set(); un = collections.Counter()
    for lang in ('it', 'en'):
        for p in json.load(open(W / f'{lang}.json')):
            r, why = build(p, lang); C[lang + ' ' + why] += 1
            if r and r['id'] not in ids: ids.add(r['id']); R_.append(r); C[lang + ' grado'] += r['g']; [un.update([norm(re.sub(r'\d+', '', x['x']))[:40]]) for x in r['i'] if 'f' not in x]
    al = [x for r in R_ for x in r['i']]; print(dict(C)); print('righe', len(al), 'riconosciute', round(sum('f' in x for x in al) / len(al), 3), 'con quantità', round(sum('q' in x for x in al) / len(al), 3)); print(collections.Counter(r['y'] for r in R_)); print(un.most_common(70)); json.dump(R_, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':')); print(pathlib.Path(OUT).stat().st_size)
