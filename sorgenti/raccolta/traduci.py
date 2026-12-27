"""Traduzione automatica inglese-italiano dei testi delle ricette: modello OPUS-MT (Helsinki-NLP, CC BY 4.0), eseguito in locale con CTranslate2."""
import json, os, pathlib, re, subprocess, time, ctranslate2, sentencepiece as spm
from huggingface_hub import snapshot_download
M = 'Helsinki-NLP/opus-mt-tc-big-en-it'; d = snapshot_download(M); subprocess.run(['ct2-transformers-converter', '--model', d, '--output_dir', 'ct2', '--quantization', 'int8', '--force'], check=True)
T = json.load(open('sorgenti/raccolta/testi.json')); split = lambda s: [x for x in re.split(r'(?<=[.!?])\s+(?=[A-Z(])', s) if x]; S = sorted({x for t in T.values() for x in split(t)}, key=len)
a, b = spm.SentencePieceProcessor(f'{d}/source.spm'), spm.SentencePieceProcessor(f'{d}/target.spm'); tr = ctranslate2.Translator('ct2', device='cpu', compute_type='int8', inter_threads=max(1, os.cpu_count() // 2), intra_threads=2); t0 = time.time(); D = {}; N = 4096
for i in range(0, len(S), N):
    c = S[i:i + N]; o = tr.translate_batch([a.encode(x, out_type=str)[:480] + ['</s>'] for x in c], beam_size=4, max_batch_size=4096, batch_type='tokens', max_decoding_length=400, no_repeat_ngram_size=6)
    D.update(zip(c, [b.decode([p for p in r.hypotheses[0] if p != '</s>']) for r in o])); print(i, len(S), round(time.time() - t0), flush=True)
pathlib.Path('sonda').mkdir(exist_ok=True); json.dump({k: ' '.join(D[x] for x in split(t)) for k, t in T.items()}, open('sonda/traduzioni.json', 'w'), ensure_ascii=False)
