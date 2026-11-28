# 2026-11-28 frontend-agent: adressesøk i kartet

**Hva:** Søkefeltet i kartet spør nå `GET api/sok` (hele Oslo) i stedet for å lete i de lastede enhetene. Forslagslisten viser én linje per adresse med antall enheter i aktiv ordning, bydelsnavn matches lokalt, og valg av adresse flyr kartet dit (og henter enhetene i 300 m og åpner popup i «Bydeler i Oslo»).

**Hvorfor:**
- `services/api.js`: `fetchAdresseSok(q, { signal })` mot `/api/sok?q=...` (kommune utelatt = Oslo). Med `?eksempel=enheter` brukes `src/dev/adresse-sok-eksempel.js`, som bygges av de samme oppdiktede eksempelenhetene som kartet bruker. Jeg la til seks faste testadresser (Tøyengata 15B/30, Bogstadveien 12/34, Sannergata 8/12) i `dev/enheter-eksempel.js` så søket har kjente gatenavn og adressene faktisk har enheter i kartet.
- `SearchBar.jsx`: API-kall først fra 3 tegn, 250 ms pause, forrige forespørsel avbrytes (`AbortController`). Bydeler matches fra 2 tegn med `sokBydeler` i `utils/osloBydeler.js` (normaliserer æøå/ü, så «grunerlokka», «grünerløkka» og «østensjø» treffer; også på ord inne i navnet, f.eks. «hanshaugen»). Valg av bydel kaller samme `setSelectedBydelId` som nedtrekksmenyen. Teksten på linjene: «12 enheter (gammel ordning)» og «Ingen enheter i ny ordning – 12 i gammel». Meldinger: «Søker …», «Fant ingen adresser.», «Kunne ikke søke akkurat nå. Prøv igjen om litt.», og ved `avkortet` «Det finnes flere treff (N adresser). Skriv mer av adressen for å snevre inn.» «Sted ikke registrert» er borte. Søkefeltet er ikke lenger deaktivert når ingen enheter er lastet. Plassholder: «Søk på adresse, postnummer eller bydel».
- `App.jsx`: `handleAdresseSelect`. I «Enkel bygg»: bare fly til adressen på zoom 17. I bydelsvisningen: fly, hent `fetchEnhetPunkter` i 300 m i aktiv ordning, legg til med `mergeFeaturesById`, velg en enhet på adressen (helst samme adressetekst, ellers nærmeste innen 30 m) og åpne popupen. Har adressen ingen enheter i aktiv ordning, flyr kartet dit uten popup. Svaret forkastes hvis brukeren byttet ordning eller visning mens vi hentet, så ordningene ikke blandes. Radius-søket og bydelslasting er uendret.
- `MapView.jsx`: ny prop `flyTarget` (flyTo zoom 17). Popup-effekten for søkevalg venter nå på at kartet er «idle» hvis det er midt i oppdatering; uten det kom popupen aldri når nye enheter ble lagt til samtidig.
- Fjernet `getSearchSuggestions` i `utils/filtering.js` (ubrukt). `searchText` i `utils/enheter.js` er latt stå (ufarlig).
- Visningsnavnene på bydeler fikk riktige tegn: «Grünerløkka», «Østensjø», «Søndre Nordstrand» (id-ene er uendret). Det var nødvendig for at søket skal vise riktig navn; sjekk gjerne at du er enig.
- Forkastet: å regne ut treff lokalt mot lastede enheter (dekker bare sirkelen rundt bydelen), og å la bydelsvalget hoppe tilbake til «Alle».

**Testet:**
- `npm run build` grønt (kun den vanlige advarselen om store chunks).
- Nettleser med `?eksempel=enheter` (backend `/api/sok` svarte ikke, 500 via proxy):
  - «Tøyengata»: to adresser, «0578 Oslo · 12 enheter (gammel ordning)». Valgt: kartet flyr til zoom 17, enheten markeres.
  - «Bogstadveien» med Gamle Oslo valgt: begge adresser finnes; valg flyr til Frogner-området og åpner popup «Enheter på stedet, Bogstadveien 12, 9 enheter» (skjermbilde tatt).
  - «0557»: postnummertreff vises. «grunerlokka»: én linje «Grünerløkka, Bydel i Oslo»; klikk setter nedtrekksmenyen til Grünerløkka og flytter kartet.
  - «xx»: «Skriv minst 3 tegn …». Mot ekte nettverk (uten eksempel) ble det bare sendt ett kall, `/api/sok?q=xxx`, og ingen for «xx». Feilen vises på norsk.
  - Ny ordning valgt, «tøyengata»: «2 enheter (ny ordning)» og «Ingen enheter i ny ordning – 6 i gammel» (linjen brytes over to linjer). Valg av den siste flyr dit uten popup.
  - «eksempelveien 1»: ti adresser og avkortet-teksten nederst.
  - «Enkel bygg» + «Bogstadveien 12»: flyr til zoom 17, ingen ekstra henting.
- Ikke testet mot ekte backend (endepunktet fantes ikke ennå), ikke testet i utskrift (søkefeltet er ikke del av bygg-siden) og ikke på telefonbredde.

**Usikkert:**
- Ekte `/api/sok` er ikke prøvd; svarformatet følger kontrakten, men sjekk når backend finnes. Kontrakten er ikke endret.
- Når et bydelsvalg via Enter-tasten kom rett etter at kartet nettopp hadde fløyet, ble kartet ikke flyttet (valgt bydel ble satt riktig). Samme effekt i `MapView.jsx` hopper over flytting hvis kartet ikke er ferdig lastet; gjaldt også før. Klikk på forslaget virket. Bør sees på som egen jobb.
- Teksten i listen sier «ordning» for aktiv ordning; i «Oppgraderingsprioritet» regnes gammel ordning som aktiv, som resten av appen.
- Popupen i kartet kan som kjent bli stor/havne over sidepanelet i smale vinduer (kjent åpent punkt, ikke rørt).
- Klyngetall etter radius-/adressetreff: adressesøket legger til enheter utenfor bydelssirkelen på samme måte som radius-søket, så det kjente problemet med voksende klyngetall kan også oppstå her.

**Lær dette:** Avbrytbar forespørsel med debounce. Hvert tastetrykk starter en 250 ms timer; skriver brukeren videre, ryddes timeren og en `AbortController` avbryter forrige forespørsel. Da blir det få kall til serveren, og et sent svar for gammel tekst kan aldri overskrive det nye.
