# Spesa Intelligente: documentazione tecnica

## Avvio
- `npm ci`, poi `npm run dev`
- `npm run typecheck`, `npm test`
- `npm run build` crea `dist`; `npm run pubblica` lo copia nella cartella principale, da cui GitHub Pages serve l'app
- `python3 test/fixtures.py test/tmp` crea scontrino, scaffale e volantino finti (serve anche una foto di frutta in `test/tmp/frutta.jpg`)
- `CHROMIUM=percorso npm run e2e`: percorso completo in Chromium
- `MINIBROWSER=percorso xvfb-run -a node test/webkit.mjs`: percorso su WebKitGTK
- `ALTRA=cartella-AnalisiMov V1=dist V2=dist-2 CHROMIUM=percorso node test/convivenza.mjs`: due app sullo stesso dominio
- `python3 scripts/nutrienti.py CARTELLA_CSV` rigenera i valori nutrizionali dal dataset USDA SR Legacy

## Architettura
Stesse scelte di AnalisiMov: React, TypeScript, Vite, Dexie su IndexedDB, Tesseract locale, service worker generato, nessun backend.

- `src/data`: alimenti, ricette, nutrienti
- `src/core`: motori senza interfaccia, provati da soli
- `src/ui`: schermate
- `core/actions.ts`: ogni operazione che tocca più archivi è una sola transazione

Rete: la Content-Security-Policy consente solo il sito dell'app. Nessuna chiave, nessuna telemetria. Le prove falliscono se parte una richiesta verso altri domini.

### Convivenza con altre app sullo stesso dominio
Su GitHub Pages tutte le app di un utente hanno la stessa origine. Qui:
- cache con prefisso `spesa-`; il service worker cancella solo le proprie
- database `spesa-intelligente`; `id` del manifest `spesa-intelligente`, diverso da quello di AnalisiMov
- la cancellazione dati dell'app tocca solo il suo database
- **attenzione**: cancellare dal browser i dati del sito `github.io` può eliminare quelli di tutte le app

## Modello dati (versione 1)
Ogni riga ha `id` globale e `upd` (ultima modifica). Le cancellazioni lasciano un segno in `dead`. Così due archivi si uniscono: vince la modifica più recente.

| Tabella | Contenuto | Collegata a |
|---|---|---|
| people | profili, allergie, gusti, porzione, obiettivi, promemoria | plan, diary, prefs |
| foods, recipes | alimenti e ricette personali, sopra quelli dell'app | tutto |
| prefs, rules | voti e preferiti; scorte minime e acquisti periodici | recipes, foods |
| stock, moves | scorte (crudo, tagliato, cotto, sugo, avanzo) e movimenti | foods, recipes |
| plan, menus, diary | menu, menu salvati, pasti mangiati | recipes, people |
| shop | lista della spesa | foods |
| stores, prices, receipts | negozi, prezzi e offerte, scontrini | foods |
| preps | programmi di meal prep | plan, stock |
| learned, photos, settings | abbinamenti ricordati, foto delle ricette, opzioni | |
| local | PIN e data dell'ultimo backup: mai esportati | |

Regola: una versione pubblicata dello schema non si modifica, se ne aggiunge un'altra.

## Come decide
- **Compatibilità**: principale 1, secondario 0,4, facoltativo 0,12, di base 0,1; un sostituto vale 0,9
- **Menu**: esclude allergie e diete, poi assegna un punteggio a scorte, scadenze, gusti, varietà, ripetizioni in 21 giorni, tempo e budget, simulando il consumo della dispensa
- **Spesa**: fabbisogno meno scorte, pasto per pasto; una scorta scaduta prima del pasto non conta
- **Negozi**: prova tutte le combinazioni fino al massimo scelto e aggiunge il viaggio
- **Conservazione**: limite più prudente tra le fonti citate in `core/storage.ts`

## Stato
Provato in automatico (Chromium con schermo da iPhone e WebKitGTK), **non ancora su iPhone reale**.

| Funzione | Stato |
|---|---|
| Profili, menu, ricette, cosa cucino oggi, sostituzioni, diario | completa |
| Dispensa, scadenze, avanzi, congelati, scorte minime, sprechi | completa |
| Lista della spesa, acquisto, QR, confronto negozi | completa |
| Scontrini con OCR | funziona su uno scontrino di prova; con quelli veri serve controllo |
| Volantini PDF e foto | proposta da confermare; su un PDF di prova; layout reali più difficili |
| Foto di frigo e dispensa | legge le etichette; riconosce la forma di mele, banane, arance, broccoli, carote |
| Meal prep, nutrizione, analisi, backup, unione, PIN | completa |
| Promemoria | tramite Calendario |

Il budget e il costo delle ricette entrano in gioco solo con prezzi registrati.

### Mancante
- Codici a barre e catalogo Open Food Facts
- Dati CREA: licenza di riuso non trovata, quindi non inclusi
- Valori di gnocchi, prosciutto crudo, pancetta, impasto pizza, latte di cocco: si possono aggiungere dall'etichetta
- Quantità, marca e stato del prodotto dalla fotografia
- Scarico automatico dei volantini

## Limiti
- **Notifiche**: una web app su iOS non programma notifiche locali. Riceve solo push da un server, escluso dal progetto
- **Sincronizzazione**: tra iPhone non è automatica. Si passa un file con AirDrop e si sceglie "Unisci". Il secondo telefono deve partire dal file del primo, altrimenti i profili si duplicano
- **Rete locale**: il browser non può scoprire altri dispositivi né fare da server
- **PIN**: protegge l'apertura, non cifra il database
- **Allergie**: l'app conosce l'ingrediente, non la marca né le contaminazioni
- **Nutrizione**: valori USDA a crudo; alcune voci italiane sono accostate alla più simile e segnate come stima

## Uso, backup e ripristino
1. Apri l'indirizzo in Chrome o Safari, Condividi, "Aggiungi alla schermata Home", poi usa sempre l'icona
2. Impostazioni, "Crea file cifrato": password di almeno 12 caratteri, non recuperabile
3. "Ripristina o unisci": "Sostituisci tutto" per tornare a un backup, "Unisci" per lo scambio tra telefoni

## Componenti inclusi
react, react-dom, qrcode-generator, tesseract.js, fflate, dexie, jsqr, pdfjs-dist, TensorFlow.js: licenze MIT o Apache 2.0.
`public/vision`: SSD MobileNet v2 lite allenato su COCO, Apache 2.0. `public/ocr`: Tesseract e lingua italiana, Apache 2.0.
Valori nutrizionali: USDA FoodData Central, SR Legacy 2018, pubblico dominio.
