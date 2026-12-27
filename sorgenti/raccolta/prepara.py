"""Prepara l'inglese delle ricette per il traduttore: termini di cucina che traduce male, frazioni, titoli in minuscolo.
python3 raccolta/prepara.py base.json raccolta/testi.json"""
import json, re, sys, unicodedata
W = [(r'\bset aside\b', 'put to one side'), (r'\bfold in\b', 'gently mix in'), (r'\bfold(?=.{0,60}\b(into|together)\b)', 'gently mix'), (r'\btoss(ed)?\b', r'mix\1'), (r'\bcast[- ]iron skillet\b', 'cast iron pan'), (r'\bskillets?\b', 'pan'), (r'\bdutch oven\b', 'large casserole pot'), (r'\bstock ?pot\b', 'large pot'), (r'\bsauce ?pans?\b', 'small pot'), (r'\bbroiler\b', 'oven grill'), (r'\bbroil(ed|ing)?\b', 'grill'), (r'\bheavy (whipping )?cream\b', 'fresh liquid cream'), (r'\bwhipping cream\b', 'fresh liquid cream'), (r'\bhalf[- ]and[- ]half\b', 'light cream'), (r'\ball[- ]purpose (white |wheat )?flour\b', 'flour'), (r'\bbread flour\b', 'strong flour'), (r'\bconfectioners?[’\']? ?s? sugar\b|\bpowdered sugar\b|\bicing sugar\b', 'icing sugar'), (r'\bgranulated (white )?sugar\b|\bcaster sugar\b|\bwhite sugar\b', 'sugar'), (r'\bcilantro\b', 'fresh coriander'), (r'\bscallions?\b|\bgreen onions?\b', 'spring onions'), (r'\bbell peppers?\b', 'sweet peppers'), (r'\bzucchinis?\b', 'courgettes'), (r'\beggplants?\b', 'aubergines'), (r'\btenderloin\b', 'fillet'), (r'\bground (beef|pork|lamb|turkey|chicken|veal)\b', r'minced \1'), (r'\bbouillon\b', 'stock'), (r'\bbroth\b', 'stock'), (r'\bstiff peaks( form)?\b', 'very stiff'), (r'\bsoft peaks( form)?\b', 'softly whipped'), (r'\bwhisk (?=\w)', 'beat with a whisk '), (r'\bwhisk together\b', 'mix with a whisk'), (r'\bplastic wrap\b|\bsaran wrap\b|\bcling ?film\b', 'transparent film'), (r'\bparchment paper\b|\bwax(ed)? paper\b', 'baking paper'), (r'\b(cookie|baking) sheets?\b', 'baking tray'), (r'\bcooking spray\b', 'oil'), (r'\bmixing bowl\b', 'bowl'), (r'\bpastry (?=leaves|sheets)', 'phyllo '), (r'\bfilo\b|\bphyllo dough\b', 'phyllo'), (r'\bpie (shell|crust)\b', 'tart base'), (r'\bseeded\b', 'without seeds'), (r'\bto taste\b', 'as desired'), (r'\bwedges\b', 'segments'), (r'\bdash of\b', 'pinch of'), (r'\bshortening\b', 'lard'), (r'\bcornstarch\b|\bcorn starch\b', 'corn starch'), (r'\bpatties\b', 'meatballs'), (r'\bdredge\b', 'coat'), (r'\bsear\b', 'brown'), (r'\bcoarsely\b', 'roughly'), (r'\bshredded\b', 'grated'), (r'\btender\b', 'soft'), (r'\bdollop\b', 'spoonful'), (r'\bgarnish\b', 'decorate')]
T = [(r'\bchowder\b', 'soup'), (r'\bstew\b', 'stew'), (r'\bfudge\b', 'chocolate sweets'), (r'\bcookies?\b', 'biscuits'), (r'\bstir[- ]fr(y|ied)\b', 'pan-fried'), (r'\bdeep[- ]fried\b', 'fried'), (r'\bpies?\b', 'pie'), (r'\bdip\b', 'dipping sauce'), (r'\bfries\b', 'fried potatoes'), (r'\bgravy\b', 'meat sauce'), (r'\bdumplings\b', 'ravioli'), (r'\bcasserole\b', 'baked dish')]
def plain(s):
    s = re.sub(r'(\d)\s*([¼-¾⅐-⅞])', r'\1 \2', s); s = re.sub(r'[¼-¾⅐-⅞]', lambda m: unicodedata.normalize('NFKC', m[0]).replace('\u2044', '/'), s)
    s = s.replace('–', '-').replace('—', ' - ').replace('×', 'x').replace('’', "'").replace('“', '"').replace('”', '"').replace('…', '...').replace('\u2044', '/')
    return ''.join(c if c in '°€' or ord(c) < 128 else unicodedata.normalize('NFD', c)[0] if unicodedata.normalize('NFD', c)[0].isascii() else c for c in s)
def pre(s, title=False):
    s = plain(s); s = re.sub(r'(\d+) ?°C \(\1 ?°C\)', r'\1 °C', s)
    for a, b in W: s = re.sub(a, b, s, flags=re.I)
    if title:
        s = s.lower()
        for a, b in T: s = re.sub(a, b, s)
    return s[:1].upper() + s[1:] if not title else s
if __name__ == '__main__':
    D = {}
    for r in json.load(open(sys.argv[1])):
        if r['w'] != 'en': continue
        D['T ' + r['n']] = pre(r['n'], True)
        for x in [i['x'] for i in r['i']] + r['p']: D[x] = pre(x)
    json.dump(D, open(sys.argv[2], 'w'), ensure_ascii=False); print(len(D))
