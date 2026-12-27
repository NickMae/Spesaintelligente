# Mercato e fattibilità (dicembre 2026)

Le app non sono state installate: il confronto si basa su recensioni e schede pubbliche. "n.v." significa non verificato.

| App | Punto forte | Dispensa | Menu | Prezzi e offerte | Costo indicato dalle fonti |
|---|---|---|---|---|---|
| Samsung Food | ricette dal web, menu, 23 negozi collegati | con foto e AI | sì | consegna, non confronto | gratis; Food+ 39,99 $/anno |
| Mealime | menu semplici e diete | n.v. | sì | consegna in USA | gratis; Pro 49,99 $/anno |
| Paprika | archivio di ricette | sì | manuale | no | gratis fino a 50 ricette; 14,99 $/anno |
| AnyList | lista condivisa | n.v. | manuale | no | gratis; 9,99 $, famiglia 14,99 $/anno |
| Bring! | lista condivisa, comandi vocali | n.v. | n.v. | n.v. | n.v. |
| Cooklist | acquisti dalle tessere fedeltà | sì | parte dalle ricette | solo catene USA | gratis; circa 7,99 $/mese |
| SuperCook | ricette da ciò che hai | elenco ingredienti | n.v. | n.v. | n.v. |
| Yuka | punteggio dal codice a barre | no | no | no | gratis con opzioni a pagamento |
| Cronometer | 84 nutrienti, dati controllati | no | n.v. | no | gratis; 49,99-59,99 $/anno secondo la fonte |
| MyFitnessPal | archivio molto ampio | no | premium | no | gratis; 79,99 $/anno, codice a barre a pagamento |
| NoWaste | scadenze, scontrini, foto | sì | n.v. | no | 6,99 $/anno |
| Fridge Manager (IT) | scadenze e codici a barre | sì | n.v. | no | gratis |
| Svuotafrigo (IT) | ricette da ingredienti | elenco | no | no | n.v. |
| DoveConviene, PromoQui (IT) | volantini vicini | no | no | volantini | gratis |

**Spazio libero**: tra queste, nessuna unisce menu, dispensa, prezzi italiani e nutrizione individuale senza account e senza inviare dati.

**Idee riprese**: suggerire da ciò che c'è (SuperCook), tutto parte dalla dispensa (Cooklist), scadenze e scontrino (NoWaste), dati nutrizionali verificati (Cronometer).

## Fattibilità
| Tema | Verifica | Scelta |
|---|---|---|
| Notifiche locali | lo standard non prevede notifiche programmate; su iOS servono push e installazione | file per il Calendario e promemoria interno |
| Conservazione dati | l'app installata non segue la regola dei 7 giorni di Safari | richiesta di archivio persistente e backup |
| Volantini | Prezzi in Vista: API pubblica senza chiave, leggibile da una pagina web | integrata, verificata a dicembre 2026 |
| Open Food Facts | API pubblica; vede solo il codice a barre | tolta nella 1.3: i codici a barre non servono più |
| Dati CREA | condizioni di riuso non trovate | USDA, pubblico dominio |
| Riconoscimento visivo | Google Lens non offre un'API; SigLIP 2 base gira nel browser, 63 MB, Apache 2.0 | SigLIP 2 sul telefono, etichette con OCR, condivisione manuale con Lens |

Le condizioni d'uso delle singole catene non sono state verificate una per una: l'app non contatta i loro siti. Le condizioni di Prezzi in Vista chiedono di citare la fonte con un link accanto ai dati.

## Fonti
- [Fortune](https://fortune.com/article/best-meal-planning-apps/), [Macaron](https://macaron.im/blog/best-meal-planning-apps), [FoodiePrep](https://www.foodieprep.ai/blog/revolutionize-your-diet-ai-for-meal-planning), [NerdWallet](https://www.nerdwallet.com/finance/learn/best-grocery-list-apps)
- [MyNetDiary](https://www.mynetdiary.com/best-free-calorie-tracking-apps.html), [Nutrola](https://nutrola.app/en/blog/calorie-tracker-pricing-guide-free-vs-premium-comparison-2026): concorrenti, quindi di parte
- [NoWaste](https://apps.apple.com/app/id926211004), [Fridge Manager](https://apps.apple.com/app/id6754450560), [QuiFinanza](https://quifinanza.it/green/vivere-green/app-risparmiare-cibo/903135/), [DoveConviene](https://apps.apple.com/it/app/doveconviene-volantini-offerte/id446366839)
- [Forum Apple sulle notifiche programmate](https://developer.apple.com/forums/thread/735402), [WebKit sull'archiviazione](https://webkit.org/?p=14403)
