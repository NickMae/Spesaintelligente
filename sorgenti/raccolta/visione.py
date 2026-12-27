"""Prepara il riconoscimento: vettori dei nomi (SigLIP2 base, Apache 2.0) e modello visivo compresso in versione ONNX."""
import base64, json, pathlib, urllib.request, numpy as np, torch
from transformers import AutoModel, AutoTokenizer
M = 'google/siglip2-base-patch16-224'; out = pathlib.Path('sonda'); out.mkdir(exist_ok=True)
rows = [l.split('|') for l in open('sorgenti/src/data/vision.txt', encoding='utf-8').read().splitlines() if l and l[0] != '#']
tok = AutoTokenizer.from_pretrained(M); mod = AutoModel.from_pretrained(M).eval(); ids, vec = [], []
T = ['a photo of {}.', 'a close-up photo of {}.', '{} in a kitchen.', 'this is a photo of {} for sale in a grocery store.']
def emb(texts):
    x = tok(texts, padding='max_length', max_length=64, truncation=True, return_tensors='pt')
    with torch.no_grad(): f = mod.get_text_features(**x)
    f = getattr(f, 'pooler_output', f); return torch.nn.functional.normalize(f, dim=-1)
for i, l in rows:
    for d in l.split(';'):
        v = emb([t.format(d) for t in T]).mean(0); ids.append([i, d]); vec.append((v / v.norm()).numpy())
V = np.stack(vec).astype('float32'); (out / 'vettori.json').write_text(json.dumps({'ids': ids, 'dim': V.shape[1], 'scale': float(mod.logit_scale.exp()), 'bias': float(mod.logit_bias), 'f16': base64.b64encode(V.astype('float16').tobytes()).decode()}))
for f in ('vision_model_q4.onnx', 'vision_model_int8.onnx'):
    b = urllib.request.urlopen(f'https://huggingface.co/onnx-community/siglip2-base-patch16-224-ONNX/resolve/main/onnx/{f}').read(); n = 20_000_000
    for k in range(0, len(b), n): (out / f'{f}.{k // n:02d}').write_bytes(b[k:k + n])
(out / 'pre.json').write_bytes(urllib.request.urlopen('https://huggingface.co/onnx-community/siglip2-base-patch16-224-ONNX/resolve/main/preprocessor_config.json').read()); print(V.shape)
