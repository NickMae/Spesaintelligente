"""Pellegrino Artusi, La scienza in cucina e l'arte di mangiar bene: 790 ricette, pubblico dominio (Project Gutenberg 59047).
Elenchi e passaggi ricostruiti da mcanever/artusi-scienza-cucina-ai-augmented (MIT). Le quantità arrivano solo dal testo.
python3 raccolta/artusi.py CARTELLA_WIKI CARTELLA_USDA artusi.json USCITA.json"""
import collections, json, re, sys
SRC, DEST = sys.argv[3], sys.argv[4]; sys.argv = [sys.argv[0], sys.argv[1], sys.argv[2], '/dev/null']
import pathlib; exec(open(pathlib.Path(__file__).with_name('ricette.py'), encoding='utf-8').read().split("if __name__ == '__main__':")[0])
# Conserve, liquori e sciroppi restano fuori: tecniche dell'Ottocento non sicure per conservare in casa.
SKIP = {'CONSERVE', 'LIQUORI', 'SIROPPI', 'COSE DIVERSE'}
TY = {'UMIDI': 'secondo', 'TORTE E DOLCI AL CUCCHIAIO': 'dolce', 'ERBAGGI E LEGUMI': 'contorno', 'PASTICCERIA': 'dolce', 'PIATTI DI PESCE': 'secondo', 'FRITTI': 'secondo', 'Minestre asciutte e di magro': 'primo', 'MINESTRE IN BRODO': 'primo', 'ARROSTI': 'secondo', 'TRAMESSI': 'antipasto', 'GELATI': 'dolce', 'SALSE': 'salsa', 'RIFREDDI': 'secondo', 'UOVA': 'secondo', 'PRINCIPII': 'antipasto', 'PASTE E PASTELLE': 'pane', 'BRODI, GELATINA E SUGHI': 'salsa', 'RIPIENI': 'salsa', 'LESSO': 'secondo'}
W0 = {'mezza dozzina': 6, 'una dozzina': 12, 'uno': 1, 'una': 1, 'un': 1, 'due': 2, 'mezza': .5, 'mezzo': .5, 'tre': 3, 'quattro': 4, 'cinque': 5, 'sei': 6, 'sette': 7, 'otto': 8, 'nove': 9, 'dieci': 10, 'dodici': 12}
IT.update({'maccheroni': 'pasta', 'vermicelli': 'pasta', 'spaghetti': 'pasta', 'capellini': 'pasta', 'zibibbo': 'uvetta', 'uva passolina': 'uvetta', 'lardone': 'strutto', 'lardo': 'strutto', 'petonciani': 'melanzane', 'zucchini': 'zucchine', 'odor di noce moscata': 'noce-moscata', 'spezie': 'pepe', 'vitella': 'vitello', 'vitella di latte': 'vitello', 'baccala': 'baccala', 'popone': 'melone', 'conserva di pomodoro': 'concentrato', 'sugo di pomodoro': 'passata', 'brodo': 'brodo-carne', 'arselle': 'vongole', 'telline': 'vongole', 'pollastro': 'pollo-intero', 'pollo': 'pollo-intero', 'castrato': 'agnello', 'filetto': 'manzo', 'magro di manzo': 'manzo', 'carne': 'manzo', 'midolla di pane': 'pane', 'formaggio': 'parmigiano', 'rossi': 'tuorlo', 'chiare': 'albume', 'torlo': 'tuorlo', 'torli': 'tuorlo', 'rhum': 'liquore', 'rosolio': 'liquore', 'marsala': 'vino-bianco', 'cipolline': 'cipolla', 'carota': 'carote', 'marroni': 'castagne', 'sparagi': 'asparagi', 'cedrato candito': None, 'odore di vainiglia': 'vaniglia', 'vainiglia': 'vaniglia', 'balsamella': 'besciamella', 'ramerino': 'rosmarino', 'cioccolata': 'cioccolato', 'carnesecca': 'pancetta', 'acquavite': 'liquore', 'animelle': 'fegato', 'cremor di tartaro': 'cremor-tartaro', 'acciuga': 'acciughe', 'bietola': 'bietole', 'cacio': 'pecorino', 'gruiera': 'emmental', 'gruviera': 'emmental', 'crostini': 'pane', 'fagiuolini': 'fagiolini', 'triglie': 'pesce-bianco', 'anguille': 'pesce-bianco', 'palombo': 'pesce-bianco', 'tinche': 'pesce-bianco', 'fagiuoli': 'fagioli-secchi', 'fagiuoli sgranati': 'fagioli', 'fagiuoli bianchi': 'cannellini', 'rigaglie': 'fegato', 'muscolo': 'manzo', 'lesso': 'manzo', 'gamberi': 'gamberi', 'pepolino': 'timo', 'ovoli': 'funghi'})
def metric(s):
    s = re.sub(r"grammi\s+(\d+(?:[.,]\d+)?)(?:\s*(?:a|o|ai)\s*(\d+))?", lambda m: f"{m[1]}{'-' + m[2] if m[2] else ''} g", s.lower()); s = re.sub(r'chilogramm[oi]\s+(\d+(?:[.,]\d+)?)', r'\1 kg', s); s = re.sub(r'\bun chilogrammo\b|\bchilogrammi uno\b', '1 kg', s); s = re.sub(r'\bmezzo chilogrammo\b', '500 g', s)
    s = re.sub(r'decilitri\s+(\d+(?:[.,]\d+)?|uno|due|tre|quattro|cinque|sei|sette|otto)', lambda m: f"{float(W0.get(m[1]) or m[1].replace(',', '.')) * 100:g} ml", s); s = re.sub(r'\bun litro\b|\blitri uno\b', '1000 ml', s); s = re.sub(r'\bmezzo litro\b', '500 ml', s); s = re.sub(r'\bmezzo bicchiere\b', '100 ml', s); s = re.sub(r'\bun bicchiere\b', '200 ml', s)
    m = re.search(r'\bn\.\s*(\d+)', s)
    if m: s = f'{m[1]} ' + s
    for k, v in W0.items():
        n = re.match(rf'\s*{k}\b(?!\s+(?:odore|pizzico|presa|pezzo|po))', s)
        if n: s = str(v) + s[n.end():]; break
    return s
R_, C = [], collections.Counter(); un = collections.Counter()
for a in json.load(open(SRC))['ricette']:
    if a['capitolo'] in SKIP or not a.get('passi') or not a.get('ingredienti'): C['scartate'] += 1; continue
    out, need, known, miss = [], 0, 0, 0; kc = 0; seen = set()
    for i in a['ingredienti']:
        txt = i['nome'] + (f", {i['quantita']}" if i.get('quantita') and i['quantita'] not in i['nome'] else ''); hit = find(i['nome'], IT); x = {'x': txt[:1].upper() + txt[1:]}
        if hit:
            f = hit[0]
            if f in seen and not i.get('quantita'): continue
            seen.add(f); x['f'] = f; g = grams(metric(i.get('quantita') or i['nome']), f) or grams(metric((i.get('quantita') or '') + ' ' + i['nome']), f); u = foods[f]
            if g and g < 4000:
                q = g / u['g']; x['q'] = round(q, 1) or .1 if u['unit'] == 'pz' else round(q, 2 if q < 10 else 0)
                v = nutr.get(f); kc += (v[1] or 0) * g / 100 if v else 0
            elif u['cat'] != 'spezie' and f not in ('olio', 'olio-semi', 'acqua', 'sale', 'burro', 'strutto', 'brodo-carne', 'parmigiano') and not i['opzionale']: miss += 1
        al = every(txt, IT, x.get('f'))
        if al: x['a'] = al
        if i['opzionale']: x['o'] = 1
        else: need += 1; known += 'f' in x; 'f' in x or un.update([norm(i['nome'])[:40]])
        out.append(x)
    t = re.sub('<[^>]+>', ' ', a['testo_html']); m = re.search(r'(?:per|a)\s+(?:circa\s+)?(\d+|due|tre|quattro|cinque|sei|sette|otto|dieci|dodici)(?:\s+o\s+(\d+|cinque|sei|sette|otto|dieci))?\s+persone', t); nm = lambda s: W0.get(s) or int(s)
    sv = (nm(m[1]) + nm(m[2] or m[1])) / 2 if m else 0; st = [p['testo'] for p in a['passi']]; ty = TY[a['capitolo']]; mi = minutes(re.sub(r'\bun[’\']?\s*ora\b', '1 ora', re.sub(r"\bmezz['’]?\s*ora\b", '30 minuti', ' '.join(st).lower())))
    k = kc / (sv or 4); main = ty in ('primo', 'secondo', 'contorno'); T = min(mi + 25, 600) if mi else 0  # senza un tempo nel testo non se ne inventa uno
    grade = int(bool(main and mi and a['confidenza'] != 'bassa' and not a['ereditati_da'] and not a['da_rivedere'] and not a['rimandi'] and need >= 2 and known == need and miss <= 1 and T <= 180 and (60 if ty == 'contorno' else 180) <= k <= (600 if ty == 'contorno' else 950)))
    R_.append(dict(id=f"art-{a['numero']}", n=a['titolo'], y=ty, m=T, tg=1, l=2, s=sv or 4, sg=0 if sv else 1, g=grade, i=out, p=st, u=str(a['numero']), r=0, w='art', e=IC[ty])); C['ok'] += 1; C['menu'] += grade
al = [x for r in R_ for x in r['i']]; print(dict(C), 'righe', len(al), 'riconosciute', round(sum('f' in x for x in al) / len(al), 3), 'con quantità', round(sum('q' in x for x in al) / len(al), 3)); print(un.most_common(50)); print([(r['n'], r['y'], r['m'], r['s']) for r in R_ if r['g']]); json.dump(R_, open(DEST, 'w'), ensure_ascii=False)
