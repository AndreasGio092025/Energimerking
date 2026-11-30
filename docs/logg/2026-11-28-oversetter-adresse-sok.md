# Oversetter: adressesøk (2026-11-28)

Gren: `oversetter-adresse-sok` (bygget på `adresse-sok`, 8d9f332).

## Hva
Gikk gjennom brukertekstene i adressesøket (`SearchBar.jsx`, `App.jsx`, `MapView.jsx`, `osloBydeler.js`) og strammet inn fire formuleringer i `SearchBar.jsx`. Ingen logikk er endret. Resten var allerede naturlig bokmål.

## Hvorfor
- «Ingen enheter i ny ordning – 6 i gammel» mangler ordet «ordning» og «enheter» i andre ledd. Nå står det tydelig at tallet er enheter (ikke attester) og hvilken ordning.
- «Ingen enheter» kunne leses som at adressen ikke har noen enheter; «registrert» sier at det gjelder energimerkedata.
- «Fant ingen adresser» er gjort likt det eldre «Fant ingen bygg som passer».
- «Det finnes flere treff … snevre inn» er stivt; «begrense søket» er mer vanlig.
- Beholdt: «enhet/enheter» (ikke attester), «Bydel i Oslo», «Skriv minst 3 tegn …», «Søker …», feilmeldingen og placeholder. Bydelsnavn med æøå (Grünerløkka, Østensjø, Søndre Nordstrand) var allerede rettet av frontend-agenten.
- Rørte ikke «Alle viste Oslo-punkter» (eldre tekst, ikke del av adressesøket) eller `src/dev/`.

## Før / etter
| Fil | Før | Etter |
|---|---|---|
| `components/SearchBar.jsx` | Ingen enheter i ny ordning – 6 i gammel | Ingen enheter i ny ordning – 6 enheter i gammel ordning |
| `components/SearchBar.jsx` | Ingen enheter | Ingen enheter registrert |
| `components/SearchBar.jsx` | Fant ingen adresser. | Fant ingen adresser som passer. |
| `components/SearchBar.jsx` | Det finnes flere treff (107 adresser). Skriv mer av adressen for å snevre inn. | Det er flere treff (107 adresser). Skriv mer av adressen for å begrense søket. |

Uendret etter gjennomgang: `App.jsx` («Kunne ikke hente enhetene på adressen.»), `MapView.jsx` (ingen nye tekster i søkepopupen), `osloBydeler.js`.

## Testet
- `npm ci` og `npm run build` i `Frontend`: grønt (kun vanlig advarsel om chunk-størrelse). `dist/` ble tilbakestilt etter bygget.
- Ikke sjekket visuelt i nettleser (kun strengendringer).

## Usikkert
- Linjen «Ingen enheter i ny ordning – 6 enheter i gammel ordning» er lengre enn før; sjekk at den ikke brytes stygt i smal søkeliste.

## Lær dette
**Konsekvent ordbruk i UI:** Tall i brukergrensesnittet skal alltid si hva de teller («enheter», ikke «treff» eller «attester») og hvilken ordning de gjelder, siden gammel og ny ordning ikke kan blandes. Derfor står «ordning» nå begge steder i meldingen over.
