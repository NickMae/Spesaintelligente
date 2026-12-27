# Spesa Intelligente: documentazione tecnica

## Avvio
- `npm ci`, poi `npm run dev`
- `npm run typecheck`, `npm test`
- `npm run build` crea `dist`; `npm run pubblica` lo copia nella cartella principale, da cui GitHub Pages serve l'app
- `python3 test/fixtures.py test/tmp` crea scontrini, scaffale e confezione finti (serve anche una foto di frutta in `test/tmp/frutta.jpg`)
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

### Rete
Un solo modulo esce in rete, `core/net.ts`, e la Content-Security-Policy blocca tutto il resto. Nessuna chiave, nessuna telemetria. Le prove falliscono se parte una richiesta non prevista.

| Fonte | Cosa si invia | Quando | Senza rete |
|---|---|---|---|
| Prezzi in Vista `/api/v1/offers` | nome del prodotto, comune, raggio | prodotti in lista o fotografati, ogni 12 ore al massimo, 2 richieste al secondo | ultime offerte salvate, con la data |
| Prezzi in Vista `/api/v1/offers` | fino a 3 parole, le più grandi lette sulla confezione | dopo una foto, per trovare marca, formato e prezzo | si legge solo l'etichetta |
| Prezzi in Vista `/api/v1/prices` | nome del prodotto | prezzo tipico in Italia, ogni 3 giorni al massimo | ultimo valore salvato |
| Google | ingredienti o nome del prodotto | solo se tocchi il collegamento | non disponibile |
| Google Lens o altra app | la foto | solo se premi il pulsante e scegli l'app | non disponibile |
| Google Drive `/drive/v3` | un file cifrato con i dati della famiglia, senza foto | solo se colleghi lo spazio di famiglia: apertura, rientro, ogni minuto, dopo ogni modifica | si allinea al ritorno della rete |

Le fonti vedono anche l'indirizzo di rete del telefono, come ogni sito. Condizioni di Prezzi in Vista: citare la fonte con un link accanto ai dati, massimo 120 richieste al minuto, niente copie in blocco.

### Riconoscimento delle foto
1. Le foto si leggono una alla volta in un processo separato (`src/core/vision.worker.ts`): lo schermo resta utilizzabile e ci si può fermare
2. Si guardano la foto intera e una griglia di zone; con una o due foto anche riquadri a cavallo
3. SigLIP 2 base (4 bit, 63 MB) confronta ogni zona con le descrizioni in `src/data/vision.txt`
4. Tesseract legge le etichette
5. Marca e nome della confezione si cercano online (`core/etichetta.ts`), solo con una o due foto alla volta
6. L'utente conferma. Toccando la foto si guarda un solo punto; una correzione salva 768 numeri in `visual`, non la foto

Misura su 648 foto reali di supermercato (GroceryStoreDataset, un prodotto per foto): vedi "Stato".

### Ricettario
`raccolta/` contiene il percorso completo: `ricette.py` interpreta le pagine di Wikibooks, `artusi.py` aggiunge le ricette dell'Artusi, `prepara.py` e `traduci.py` traducono con OPUS-MT, `componi.py` scrive `public/ricette.json`. Una traduzione che cambia i numeri viene scartata.
- Quantità assente nella fonte: vale "quanto basta", non entra nelle calorie e la stima è segnata
- Ingrediente non riconosciuto: la ricetta è bloccata per chi ha allergie o una dieta
- Il menu automatico usa solo le ricette complete; le altre si trovano con la ricerca

### Convivenza con altre app sullo stesso dominio
Su GitHub Pages tutte le app di un utente hanno la stessa origine. Qui:
- cache con prefisso `spesa-`; il service worker cancella solo le proprie
- database `spesa-intelligente`; `id` del manifest `spesa-intelligente`, diverso da quello di AnalisiMov
- la cancellazione dati dell'app tocca solo il suo database
- **attenzione**: cancellare dal browser i dati del sito `github.io` può eliminare quelli di tutte le app

## Modello dati (versione 2)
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
| learned, visual, photos, settings | abbinamenti ricordati, impronte visive corrette, foto delle ricette, opzioni | foods |
| local | PIN e data dell'ultimo backup: mai esportati | |

Regola: una versione pubblicata dello schema non si modifica, se ne aggiunge un'altra.

## Come decide
- **Proposte** (`pantryUse` in `core/match.ts`): prima ciò che c'è in casa e ciò che scade, poi le abitudini d'acquisto dagli scontrini (`core/abitudini.ts`, dimezzano di peso ogni 180 giorni), poi quanto manca. Solo ricette italiane; quelle tradotte si trovano con la ricerca
- **Siti di ricette**: GialloZafferano blocca i programmi automatici e le condizioni di Fatto in casa da Benedetta vietano l'estrazione, quindi l'app apre una ricerca su Google con gli ingredienti e importa solo ciò che l'utente incolla o fotografa (`core/importa.ts`)
- **Prezzi**: per un negozio valgono offerta in corso e scontrino; dove mancano si usa il prezzo tipico online, sempre indicato come stima. Gli scontrini non sono obbligatori
- **Scontrini in blocco** (`core/massa.ts`): PDF, foto o ZIP. Si salvano solo quelli con negozio, data e totale coerenti. Provato con un PDF Esselunga vero; per Conad non è stato ancora provato un file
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
| Scontrini | foto con OCR: da controllare; PDF Esselunga: letto uno vero, totale esatto; ZIP e gruppi provati con file inventati |
| Offerte dei supermercati | da API; provate sul sito pubblicato (Milano, 27 dicembre 2026: 322 offerte per 60 prodotti, circa 65 abbinamenti sbagliati poi esclusi con regole); qualche errore resta possibile; coprono solo i prodotti in volantino |
| Foto di frigo e dispensa | da confermare. Su 648 foto reali di frutta, verdura e cartoni, un prodotto per foto: giusto al primo posto 80%, tra i primi 5 99%. Copre 356 alimenti su 394; con molti prodotti sovrapposti qualcosa sfugge |
| 15 foto insieme | 181 s su un computer a 2 core, schermata ferma al massimo 157 ms. Su iPhone non misurato |
| Inventario rapido | provato in Chrome; regole di durata nei test |
| Ricettario | 5164 ricette: 72 dell'app, 658 di Wikibooks italiano, 742 dell'Artusi, 3.692 tradotte in automatico (solo nella ricerca) |
| Meal prep, nutrizione, analisi, backup, unione, PIN | completa |
| Promemoria | tramite Calendario |

Il budget e il costo delle ricette entrano in gioco solo con prezzi registrati.

### Mancante
- Dati CREA: licenza di riuso non trovata, quindi non inclusi
- Valori di gnocchi, prosciutto crudo, pancetta, impasto pizza, latte di cocco: si possono aggiungere dall'etichetta
- Peso e stato del prodotto dalla fotografia
- Prezzi pieni di scaffale: nessuna fonte pubblica trovata, si ricavano dagli scontrini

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
pdfjs-dist, react, react-dom, qrcode-generator, tesseract.js, fflate, dexie, jsqr, onnxruntime-web: licenze MIT o Apache 2.0.
`public/vision`: SigLIP 2 base di Google in versione ONNX, Apache 2.0. `public/ocr`: Tesseract e lingua italiana, Apache 2.0.
Valori nutrizionali: USDA FoodData Central, SR Legacy 2018, pubblico dominio.
Ricette: autori di Wikibooks, CC BY-SA 4.0; Pellegrino Artusi, pubblico dominio (Project Gutenberg 59047), elenchi e passaggi da mcanever/artusi-scienza-cucina-ai-augmented, MIT. Traduzione: OPUS-MT, Helsinki-NLP, CC BY 4.0.

## Inventario rapido

`src/core/inventario.ts`. Propone ciò che dovrebbe esserci in casa: ultimo acquisto negli scontrini, confrontato con quanto dura quel tipo di alimento (`HOLD`, regola pratica nostra; per carne e pesce il limite in frigorifero di `storage.ts`) e con il ritmo d'acquisto della famiglia. Si tocca solo ciò che non torna.
Senza peso noto la riga è `rough`: usa una confezione tipica e nell'app compare sempre come stimata. Senza una data d'acquisto vera non si stima nessuna scadenza e l'app chiede di guardare la data.

## Spazio di famiglia

`src/core/famiglia.ts`. Un solo file, `spesa-famiglia.json`, su Google Drive. È lo stesso formato del backup cifrato (AES-256-GCM, chiave da password con PBKDF2): in caso di bisogno si scarica da Drive e si apre da “Ripristina da un file”. Sul telefono resta la chiave non esportabile, mai la password.
- Per ogni voce vince la modifica più recente, cancellazioni comprese. Se due telefoni scrivono nello stesso momento il file può perdere per poco le modifiche di uno: quel telefono le ha ancora e le rimette al giro successivo
- Permesso `drive.file`: solo i file creati o scelti con l'app. Dura circa un'ora e resta fuori dal backup; poi serve un tocco su “Collega Drive”
- L'accesso avviene sulla pagina di Google, senza caricare codice di Google nell'app
- Il secondo account sceglie il file condiviso con il selettore di Google (`trigger_onepick`), così non serve una chiave API. La documentazione lo descrive per app desktop e mobili: **va provato con un Client ID vero**. Se non funzionasse, i due telefoni possono usare lo stesso account Google
- Il codice dell'app si scrive in `public/famiglia.json`. È un Client ID di tipo “Applicazione web”, pubblico per natura; nessuna chiave segreta

Provato con due telefoni simulati e un Google finto. **Non ancora provato con Google vero.**
