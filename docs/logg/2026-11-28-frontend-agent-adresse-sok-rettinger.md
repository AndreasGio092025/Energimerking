# 2026-11-28 frontend-agent: rettinger i adressesøket etter review

Gren: `fiks-frontend-adresse-sok` (bygget på `adresse-sok`, 4cfb1f2).

## Hva
Søkelisten viser nå skrivefeiltreff under «Mente du …?», har tastaturnavigasjon (piltaster, Enter, Escape) med ARIA, og
rekkefølgen bydel/adresse følger regelen fra eieren. Raske adressevalg flytter ikke lenger kartet til et gammelt valg, og
popupen stjeler ikke lenger fokus fra søkefeltet.

## Hvorfor
- **Forslag:** treff med `forslag: true` skilles fra vanlige treff og står etter dem under egen overskrift. Meldingen
  «Det er flere treff (N adresser)» vises bare når `avkortet` er true og bruker `antall_treff` (som ikke teller forslag).
  Eksempeldataene (`src/dev/adresse-sok-eksempel.js`) har nå `forslag`, `antall_bygg`, én linje per adresse og enkle
  skrivefeiltreff; to oppdiktede Frognerveien-adresser er lagt til i `enheter-eksempel.js` for «fro»-testen.
- **Kappløp:** `App.jsx` har en teller (`adresseValgRef`). Hvert adressevalg (og bydelsvalg) øker den; et svar fra et
  eldre valg forkastes før det rører kartet, popupen eller feilmeldingen. Forkastet: `AbortController` på
  enhetshentingen, fordi telleren også dekker svaret etter at hentingen er ferdig og er enklere.
- **Tastatur/ARIA:** søkefeltet er `role="combobox"` med `aria-controls`, `aria-expanded` og `aria-activedescendant`;
  listen er `role="listbox"` med `role="option"` (div, ikke knapp). Markeringen nullstilles når søket eller svaret endres.
  Enter uten markering velger første rad slik listen vises. Rekkefølge: bydeler først bare når teksten passer starten av
  et bydelsnavn og ingen vanlige adresser starter med teksten (sammenligning uten æøå, med `normaliserSok`); ellers
  adresser først. Escape lukker listen uten å fjerne fokus, så man kan skrive videre.
- **Fokus (feil i appen, rettet):** MapLibre `Popup` har `focusAfterOpen: true` som standard og flytter fokus til
  popupens lukkeknapp når den åpnes. Popupen åpnes etter at enhetene er hentet, altså etter at brukeren har begynt å
  skrive nytt søk, og da forsvant tastetrykkene. Satt `focusAfterOpen: false` i `openPopup` (`MapView.jsx`). Listen
  bruker også `onMouseDown`-preventDefault, så klikk i listen ikke flytter fokus.
- Panelet har fått `max-height` og rulling, så ti rader ikke går utenfor lave vinduer.

## Testet
- `npm run build` grønt (bare den vanlige advarselen om store filer). `Frontend/dist` satt tilbake.
- Nettleser, eksempeldata (`?eksempel=enheter`): «tøyengata 15» gir Tøyengata 15B og under «Mente du …?» Tøyengata 30;
  «fro» gir Frognerveien 10/22 først og Frogner (bydel) etter; ArrowDown ×2 + Enter valgte nr. 2 (Frognerveien 22), kartet
  fløy dit og popup åpnet; fokus lå fortsatt i søkefeltet, og et nytt søk («bogstad») kom rett fram.
- Nettleser mot ekte backend (`http://127.0.0.1:5288`): «tøyengata 15» (15A og 15B, «Mente du» med 17A, 17B …), «fro»
  (Frodes vei og Frognerseterveien først, Frogner til slutt, melding om 80 adresser), «storgata» (melding om 24 adresser).
- Kappløp mot ekte backend: første enhetshenting ble kunstig forsinket 3 s, andre valg gjort etter 0,3 s. Popupen viste
  det andre valget og ble stående også etter at det første svaret kom.
- Ikke testet: utskrift/mobil av bygg-siden (ikke berørt), skjermleser (bare attributtene er sjekket).

## Usikkert
- Kappløpet er bevist mot ekte backend med et forsinket kall, men ikke mot gammel kode for sammenligning.
- Ved et adressevalg med flere bygg på samme adresse åpnes popupen for enhetene på det stedet; vi har ikke et eget valg
  for «det andre bygget». Se `antall_bygg` i kontrakten.
- Under søk (før svaret kommer) kan en bydel stå først og byttes ut av adresser når svaret kommer; Enter i det øyeblikket
  velger det som står øverst nå.
- «Tøyengata 15A» valgt i ekte data ga popup for «Tøyengata 15B» i ett tilfelle (15A har bare en enhet i ny ordning mens
  kartet viste gammel ordning; kartet henter da nærmeste enhet innen 30 m). LØST: avstands-fallbacken er fjernet, se tillegget under.

## Lær dette
**Kappløp (race condition) og «siste valg vinner»:** når et valg starter en asynkron jobb, kan et tidligere valg bli
ferdig sist og overstyre det nyeste. Løsningen her er en teller: hvert valg tar et nummer, og etter at svaret kommer
sjekker vi om nummeret fortsatt er det nyeste. Er det ikke det, kastes svaret.

## Tillegg: adressevalg åpner aldri popup for en annen adresse
- **Årsak:** `handleAdresseSelect` falt tilbake til nærmeste enhet innen 30 m. Tøyengata 15A har bare 1 enhet i ny ordning,
  så med gammel ordning aktiv ble 15B (15 m unna) valgt.
- **Rettet:** avstands-fallbacken er fjernet; popup åpnes bare for en enhet med nøyaktig samme adresse. Finnes ingen,
  flyr kartet likevel til adressen, en gammel popup lukkes (`setSearchSelection(null)`, `MapView.jsx` lukker popupen), og
  en rolig melding (`toast-empty`, ikke rød feil) vises: «Tøyengata 15A har ingen enheter i gammel ordning (1 enhet i ny
  ordning). Bytt ordning for å se den.» Tallene kommer fra `antall_enheter_gammel`/`antall_enheter_ny` i søketreffet.
  Meldingen forsvinner ved neste adresse- eller bydelsvalg og når ordningen byttes.
- **Testet mot ekte backend:** «Tøyengata 15A» med gammel ordning gir melding og ingen popup; med ny ordning åpnes popup
  for 15A (tar noen sekunder); «Bogstadveien 1» gir popup som før. `npm run build` grønt, `Frontend/dist` satt tilbake.
- **Usikkert:** er den valgte adressen ikke i ordningen og tellene i treffet er 0 for begge, står en nøytral tekst
  om at ingen enheter ble funnet i kartet.

## Tillegg 2: mellomrom, beskjed, gammelt valg, skjermleser, antall bygg
1. **Mellomrom:** adresser sammenlignes med `normaliserAdresse` (ett mellomrom mellom ordene, trim, små bokstaver), som SQL. «Jacob Aalls gate  1A» (to mellomrom) skal da få popup.
2. **Riktig beskjed:** «har ingen enheter i X ordning» sies bare når treffets tall for X er 0. Er det over 0 uten at adressen ble funnet blant de hentede enhetene, står «Fant ikke enhetene på {adresse} i kartet.»
3. **Gammelt valg:** uten popup nullstilles `selectedFeature`, og `searchSelection` får et nytt objekt med `featureId: null` hver gang, slik at `MapView` lukker alle åpne popuper (også fra kartklikk), også ved to slike valg på rad.
4. **Skjermleser:** «Søker …», «Fant ingen adresser …», meldingen om flere treff og «Mente du»-hintet leses opp via en `aria-live="polite"`-region (`role="status"`, skjult for øyet) utenfor listboksen. De synlige meldingene er `aria-hidden`. Regionen finnes hele tiden, så endringer leses opp.
5. **Antall bygg:** `antall_bygg` over 1 vises sist på raden, f.eks. «0557 Oslo · 6 enheter (gammel ordning) · 2 bygg».
Eksempeldata: maks 5 forslag, og «Sannergata 12» ligger i to bygg (`antall_bygg` 2).

**Testet (eksempeldata):** «Sannergata 12» viser «2 bygg»; «Tøyengata 30» i ny ordning gir riktig beskjed uten popup; popup fra kartklikk lukkes ved et valg uten treff; `npm run build` grønt.
**Ikke testet mot ekte backend:** `http://127.0.0.1:5288` svarte ikke (alle kall tidsavbrudd etter 15–20 s, porten lyttet), så «Jacob Aalls gate 1A» og «Torggata 11» i ekte data gjenstår. Koden for mellomrom er ikke kjørt mot ekte data.
