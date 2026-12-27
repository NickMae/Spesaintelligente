"""Immagini e PDF inventati per le prove: scontrino, scaffale con etichette, volantino. Nessun dato reale."""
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
from reportlab.pdfgen import canvas
c = canvas.Canvas(out + '/volantino.pdf', pagesize=(595, 842))
for (x, y, n, s, p, k) in [(40, 700, 'Mozzarella di latte', '3x125 g', '1,99 €', 'al kg 5,31 €'), (320, 700, 'Petto di pollo a fette', '500 g', '3,95 €', 'al kg 7,90 €'), (40, 520, 'Passata di pomodoro', '700 g', '0,79 €', 'al kg 1,13 €'), (320, 520, 'Pasta di semola', '500 g', '0,65 €', 'al kg 1,30 €')]:
    c.setFont('Helvetica-Bold', 13); c.drawString(x, y, n); c.setFont('Helvetica', 10); c.drawString(x, y - 16, s); c.setFont('Helvetica-Bold', 26); c.drawString(x, y - 48, p); c.setFont('Helvetica', 9); c.drawString(x, y - 64, k)
for i in range(8): c.drawString(40, 200 - i * 14, 'Offerte di prova, testo inventato per i test dell\'applicazione numero %d' % i)
c.showPage(); c.save()
