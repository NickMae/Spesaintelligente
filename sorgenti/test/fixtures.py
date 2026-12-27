"""Immagini inventati per le prove: scontrino, scaffale con etichette, codice a barre. Nessun dato reale."""
import sys, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter
out = sys.argv[1]; random.seed(4)
mono = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'; bold = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
R = ['            ESSELUNGA S.P.A.', '         VIA DI PROVA 1 - MILANO', '         DOCUMENTO COMMERCIALE', '       di vendita o prestazione', '', 'DESCRIZIONE              IVA   Prezzo(€)', 'PASTA PENNE 500G          4%       0,99', 'LATTE PS UHT 1L           4%       1,19', 'MOZZARELLA 3X125G         4%       2,79', 'SCONTO FIDATY                     -0,80', 'ZUCCHINE                  4%       1,49', '   0,745 kg x 2,00', 'UOVA FRESCHE X6          10%       1,89', 'PASSATA POMODORO 700G     4%       1,05', 'TONNO OLIO OLIVA 240G    10%       3,49', 'DETERSIVO PIATTI         22%       1,25', '', 'TOTALE COMPLESSIVO                13,34', 'di cui IVA                         1,02', 'Pagamento elettronico             13,34', '', '20-12-2026 18:42', 'DOC. N. 0123-0045']
f = ImageFont.truetype(mono, 25); w, h = 700, 60 + 36 * len(R); im = Image.new('L', (w, h), 246); d = ImageDraw.Draw(im)
for i, l in enumerate(R): d.text((38, 26 + i * 36), l, font=f, fill=45)
bg = Image.new('L', (w + 160, h + 160), 70); bg.paste(im, (80, 80)); bg = bg.rotate(0.8, resample=Image.BICUBIC, fillcolor=70)
px = bg.load()
for y in range(bg.height):
    s = 1 - 0.28 * (y / bg.height)
    for x in range(bg.width): px[x, y] = max(0, min(255, int(px[x, y] * (s - 0.1 * x / bg.width) + random.gauss(0, 5))))
bg.filter(ImageFilter.GaussianBlur(0.6)).save(out + '/scontrino.jpg', quality=88)
im = Image.new('RGB', (1500, 1100), (214, 220, 226)); d = ImageDraw.Draw(im)
for (x, y, bw, bh, c, t, fg) in [(60, 90, 330, 380, (250, 250, 250), 'LATTE', (20, 60, 150)), (450, 150, 420, 300, (30, 90, 170), 'MOZZARELLA', (255, 255, 255)), (930, 120, 460, 330, (240, 210, 90), 'PARMIGIANO\nREGGIANO', (110, 50, 10)), (70, 640, 420, 300, (255, 238, 238), 'YOGURT', (180, 20, 50)), (560, 640, 480, 320, (190, 30, 40), 'PASSATA DI\nPOMODORO', (255, 255, 255)), (1100, 660, 330, 280, (245, 245, 240), 'BURRO', (30, 100, 60))]:
    d.rounded_rectangle((x, y, x + bw, y + bh), 18, fill=c); d.multiline_text((x + bw / 2, y + bh / 2), t, font=ImageFont.truetype(bold, 52), fill=fg, anchor='mm', align='center')
im.rotate(1.5, fillcolor=(180, 186, 192)).filter(ImageFilter.GaussianBlur(0.8)).save(out + '/ripiano.jpg', quality=88)
E = '8076800195057'; L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011']; P = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'][int(E[0])]
g = lambda c: ''.join('10'[int(x)] for x in L[c])[::-1]; bits = '101' + ''.join(L[int(c)] if P[i] == 'L' else g(int(c)) for i, c in enumerate(E[1:7])) + '01010' + ''.join(''.join('10'[int(x)] for x in L[int(c)]) for c in E[7:]) + '101'
im = Image.new('L', (900, 600), 235); d = ImageDraw.Draw(im)
for i, x in enumerate(bits):
    if x == '1': d.rectangle((160 + i * 6, 150, 165 + i * 6, 430), fill=20)
im.rotate(2, fillcolor=235).save(out + '/codice.png')
