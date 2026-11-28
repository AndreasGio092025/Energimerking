# API-kontrakt

Andre API-er: `api/bygg` (`CoordinateController`) og `api/bydel-stats` (`BydelStatsController`). `/tiles` står under.

Endrer du et felt: oppdater denne filen først, og skriv det i rapporten din.

## Bygg-oversikt (`api/bygg-oversikt`)
Status: godkjent av eieren 2026-11-15.

Ruter (`ByggOversiktController`), begge returnerer rå JSON fra SQL-funksjoner i
`Backend/Docker/db-init/07_bygg_oversikt.sql`:

- `GET api/bygg-oversikt/fra-attest/{attestnummer}` -> `bygg_fra_attest(attestnummer)`
- `GET api/bygg-oversikt/{bygningsnummer}` -> `bygg_oversikt_json(bygningsnummer)`

Ukjent attestnummer eller bygningsnummer gir HTTP 404. Grunnlaget er `mv_siste_attest_per_enhet`
(siste attest per enhet og ordning) og `byggeaar_kohort()`, etter reglene i `CLAUDE.md`.

**Personvern:** API-et gir aldri bruksenhetsnummer, attestnummer eller `enhet_id`. Tallene er summer eller
medianer over enhetene i bygget. Har bygget bare én eller to enheter (de fleste småhus), er tallene i praksis
den ene boligens karakter og beregnede leverte energi. Det er bevisst (eieren 2026-11-16): energiattestene er
offentlige hos Enova og vises allerede per attest i kartet. `andel_enheter_bedre_enn_lignende` vises likevel
bare fra 3 enheter, fordi den beskriver spredning i bygget.

**Energitall** (`median_kwh_m2` og andelene) er *beregnet* levert energi fra attesten, ikke målt forbruk.
Grensesnittet skal si «beregnet levert energi» (kWh/m² per år), ikke «energibehov», «bruker» eller «forbruk».

### `fra-attest`
| Felt | Type | Enhet | Betydning |
|------|------|-------|-----------|
| `bygningsnummer` | tekst | – | Bygget attesten hører til. |

### Bygg-oversikt: toppnivå
| Felt | Type | Enhet | Betydning |
|------|------|-------|-----------|
| `bygningsnummer` | tekst | – | Byggets nasjonale id. |
| `adresser` | liste av tekst | – | Alle adresser (innganger) i bygget, sortert. |
| `bygningskategori` | tekst eller null | – | F.eks. "Boligblokker", "Småhus". Fra siste attest. |
| `byggeaar` | heltall eller null | år | Byggeår. Null hvis ukjent (0 eller før 1800). |
| `kohort` | tekst eller null | – | Byggeårsgruppe fra `byggeaar_kohort()`, f.eks. "1949–1969". Null hvis byggeår er ukjent. |
| `minimum_lignende` | heltall | enheter | Minste antall lignende enheter før sammenligning vises (10). |
| `ordninger` | liste | – | Én rad per ordning bygget har attester i: først "gammel", så "ny". Tom liste hvis ingen. |

### Bygg-oversikt: hver rad i `ordninger`
Ordningene blandes aldri; hver rad gjelder bare attester i den ordningen.

| Felt | Type | Enhet | Betydning |
|------|------|-------|-----------|
| `ordning` | tekst | – | "gammel" (utstedt før 2026-01-01) eller "ny". |
| `periode` | tekst | – | Klar tekst for grunnlaget, f.eks. "attester utstedt i 2025" eller "attester utstedt i 2026". Vises i grensesnittet. |
| `antall_enheter` | heltall | enheter | Enheter i bygget med siste attest i denne ordningen. |
| `antall_attester` | heltall | attester | Alle attester i bygget i denne ordningen (kan være flere enn enheter). |
| `karakterfordeling` | objekt | enheter | Antall enheter per energikarakter: `{"A": 0, "B": 3, ..., "G": 1}`. Alle sju nøkler er med. |
| `median_kwh_m2` | desimaltall eller null | kWh/m² per år | Median beregnet levert energi over enhetene, rundet til én desimal. |
| `oppvarmingsfordeling` | objekt eller null | enheter | Antall enheter per oppvarmingskarakter (`Green`, `LightGreen`, `Yellow`, `Orange`, `Red`). Null for ny ordning, som ikke har oppvarmingskarakter. |
| `lignende` | objekt | – | Sammenligning med lignende bygg, se under. |

### `lignende` (inne i hver ordning)
"Lignende" = enheter i *andre* bygg i samme ordning, valgt i to trinn (se `CLAUDE.md`):
1. samme `bygningskategori` og `kohort`;
2. har trinn 1 under `minimum_lignende` enheter, eller bygget mangler kohort: samme `bygningskategori`, uansett byggeår.

| Felt | Type | Enhet | Betydning |
|------|------|-------|-----------|
| `grunnlag` | tekst eller null | – | `"kategori og byggeår"` (trinn 1), `"bare kategori"` (trinn 2), eller null hvis byggets kategori er ukjent. Grensesnittet skal si hva bygget sammenlignes med. |
| `antall_enheter` | heltall | enheter | Enheter i grunnlaget som ble brukt. 0 hvis byggets kategori er ukjent. |
| `antall_bygg` | heltall | bygg | Antall lignende bygg. |
| `nok_data` | sann/usann | – | `true` hvis `antall_enheter` ≥ `minimum_lignende`. Er den `false`, er feltene under null, og grensesnittet skal si at det er for få lignende bygg. |
| `karakterfordeling` | objekt eller null | andel 0–1 | Andel av lignende enheter per energikarakter, A–G. Summerer til 1. |
| `median_kwh_m2` | desimaltall eller null | kWh/m² per år | Median for lignende enheter, rundet til én desimal. |
| `andel_med_hoyere_energibruk` | desimaltall eller null | andel 0–1 | Andel av lignende enheter med høyere beregnet levert energi per m² enn byggets median. 0,7 betyr at bygget har lavere beregnet levert energi enn 70 % av lignende enheter. |
| `andel_enheter_bedre_enn_lignende` | desimaltall eller null | andel 0–1 | Andel av *byggets* enheter med lavere beregnet levert energi per m² enn `median_kwh_m2` for lignende. Viser spredning i bygget ("6 av 10 enheter har lavere beregnet levert energi enn vanlig"). Null hvis bygget har under 3 enheter i ordningen, eller hvis `nok_data` er `false`. |
| `antall_enheter_bedre_enn_lignende` | heltall eller null | enheter | Antall av byggets enheter (med energitall) som har lavere beregnet levert energi enn `median_kwh_m2` for lignende. Null i de samme tilfellene som andelen over. Frontend viser "X av N enheter" med dette tallet, så ingenting regnes ut i nettleseren. |
| `antall_enheter_med_energitall` | heltall eller null | enheter | N i "X av N": byggets enheter i ordningen som har beregnet levert energi. Null når feltet over er null. |

Frontend skal vise byggets `karakterfordeling` (antall enheter per karakter) synlig sammen med medianen, så spredningen i bygget ikke skjules.

## Vektor-tiles for «Enkel bygg», per enhet og per bygg (`GET /tiles/{z}/{x}/{y}.pbf`)
Status: godkjent av eieren 2026-11-17, levert 2026-11-19. Erstatter den gamle attest-kontrakten for tiles.

Kilde: `enkel_bygg_tile(z, x, y, visning, ordning)` i `Backend/Docker/db-init/10_enkel_bygg_tiles.sql`, bygget på
`mv_enhet_punkt` (siste attest per enhet og ordning, samme kartpunkt som `api/enheter`).

Query-parametre (samme rute som før):

| Parameter | Type | Betydning |
|-----------|------|-----------|
| `visning` | tekst | `enheter` (standard) eller `bygg`. |
| `ordning` | tekst | `gammel` (standard) eller `ny`. Ingen `alle`: ordningene blandes aldri i samme kart. |

- Format: Mapbox Vector Tile (`application/vnd.mapbox-vector-tile`). Ett lag per svar, med samme navn som `visning`: `enheter` eller `bygg`.
- Zoom: tom tile (HTTP 204) under zoom 10. Ugyldig `z/x/y`, `visning` eller `ordning` gir HTTP 400 med norsk tekst.
- Tak: maks 8000 punkter per tile (5000 under zoom 13), som før.
- **Personvern:** ingen attestnummer, bruksenhetsnummer eller `enhet_id`, verken her eller i popup.

### Lag `enheter`: ett punkt per enhet med siste attest i valgt ordning
| Felt | Type | Enhet | Betydning |
|------|------|-------|-----------|
| `id` | tekst | – | Samme ikke-personlige nøkkel (hash) som i `api/enheter/punkter`. |
| `ordning` | tekst | – | "gammel" eller "ny". |
| `bygningsnummer` | tekst | – | Brukes til «Vis bygget». |
| `adresse` | tekst | – | Enhetens adresse. |
| `bygningskategori` | tekst eller null | – | F.eks. "Boligblokker". |
| `byggeaar` | heltall eller null | år | Null hvis ukjent (0 eller før 1800). |
| `kohort` | tekst eller null | – | Fra `byggeaar_kohort()`. Null hvis byggeår er ukjent. |
| `energikarakter` | tekst | A–G | Siste attests energikarakter. |
| `oppvarmingskarakter` | tekst eller null | farge | `Green`, `LightGreen`, `Yellow`, `Orange`, `Red`. Null for ny ordning. |
| `energi_kwh_m2` | desimaltall eller null | kWh/m² per år | Beregnet levert energi, én desimal. |
| `utstedelsesdato` | tekst (ÅÅÅÅ-MM-DD) | – | Siste attests dato. |
| `antall_enheter_samme_punkt` | heltall | enheter | Enheter i samme ordning på identisk koordinat. |

### Lag `bygg`: ett punkt per bygning, over byggets enheter i valgt ordning
Punktet er midtpunktet av byggets enhetspunkter. Bygg uten enheter i ordningen er ikke med.

| Felt | Type | Enhet | Betydning |
|------|------|-------|-----------|
| `bygningsnummer` | tekst | – | Byggets id; klikk åpner bygg-siden. |
| `ordning` | tekst | – | "gammel" eller "ny". |
| `adresse` | tekst | – | Første adresse alfabetisk. |
| `antall_adresser` | heltall | – | Antall adresser (innganger) i bygget, så frontend kan skrive «og N andre». |
| `antall_enheter` | heltall | enheter | Enheter i bygget med siste attest i ordningen. |
| `median_karakter` | tekst | A–G | Midterste energikarakter når enhetene sorteres A→G; ved partall antall den dårligste av de to midterste. |
| `median_kwh_m2` | desimaltall eller null | kWh/m² per år | Median beregnet levert energi over enhetene, én desimal. |
| `bygningskategori` | tekst eller null | – | Fra byggets siste attest **innen valgt ordning** (eieren 2026-11-19). |
| `byggeaar` | heltall eller null | år | Som `bygningskategori`: siste attest innen ordningen. Null hvis ukjent. |
| `kohort` | tekst eller null | – | Fra `byggeaar_kohort()`. Samme gruppe som byggets enheter i laget `enheter` (samme ordning). |

Frontend viser `antall_enheter` i popup («Median for N enheter»), så det er tydelig at tallet gjelder enheter og ikke én attest.

Kategori og byggeår i laget `bygg` kan avvike fra bygg-siden (`bygg_oversikt_json`), som bruker siste attest på tvers av ordningene.

Den gamle tile-kontrakten (`custom_ST_GetPoints`, laget `points` med én rad per attest og popup fra
`GetTilePointDetails`) er fjernet 2026-11-19; se git-historikken. `GetTilePointDetails` og `GetBoundsDeNormGeoJson`
finnes fortsatt i `CoordinateController.cs`, men brukes ikke av frontend og fjernes som egen jobb.

## Enheter i kartet (`api/enheter`)
Status: godkjent av eieren 2026-11-17.

Erstatter `GetNearbyDeNormGeoJson` i bydelsvisningen (kart og statistikkpanel). «Enkel bygg» (`/tiles`) og bygg-siden
er urørt. Ruter i `EnheterController`; begge returnerer rå JSON fra SQL-funksjoner i
`Backend/Docker/db-init/08_enheter_kart.sql`, bygget på `mv_siste_attest_per_enhet` (siste attest per enhet og ordning).

Felles parametre (query):

| Parameter | Type | Betydning |
|-----------|------|-----------|
| `lat`, `lon` | desimaltall | Midtpunkt (WGS84). |
| `radius` | heltall, meter | 1–20 000. Området er en sirkel, ikke en ekte bydelsgrense. |
| `ordning` | tekst | Bare for `punkter`: `gammel`, `ny` eller `alle` (standard `gammel`). |

Ugyldige parametre gir HTTP 400. Ingen bruksenhetsnummer, attestnummer eller `enhet_id` i utdata.

### `GET api/enheter/punkter`
GeoJSON `FeatureCollection` med ett `Point` per enhet (siste attest i ordningen) som har kartpunkt. Ved `ordning=alle`
kan samme enhet gi to punkter, ett per ordning; `ordning` i egenskapene skiller dem. Maks 50 000 punkter; feltet
`avkortet` sier om taket ble nådd.

Toppnivå: `type` ("FeatureCollection"), `features`, `avkortet` (sann/usann), `antall` (heltall, antall punkter).

| Egenskap per punkt | Type | Enhet | Betydning |
|--------------------|------|-------|-----------|
| `id` | tekst | – | Stabil, ikke-personlig nøkkel for punktet (hash), brukes bare til React/kart. |
| `ordning` | tekst | – | "gammel" eller "ny". |
| `bygningsnummer` | tekst | – | Byggets nasjonale id (brukes til «Vis bygget»). |
| `adresse` | tekst | – | Adressen til enheten. |
| `bygningskategori` | tekst eller null | – | F.eks. "Boligblokker". |
| `byggeaar` | heltall eller null | år | Null hvis ukjent (0 eller før 1800). |
| `kohort` | tekst eller null | – | Fra `byggeaar_kohort()`. |
| `energikarakter` | tekst | A–G | Siste attests energikarakter. |
| `oppvarmingskarakter` | tekst eller null | farge | Som oppslagstabellen (`LightGreen`). Null for ny ordning. |
| `energi_kwh_m2` | desimaltall eller null | kWh/m² per år | Beregnet levert energi, én desimal. |
| `utstedelsesdato` | dato (ÅÅÅÅ-MM-DD) | – | Siste attests dato. |
| `antall_enheter_samme_punkt` | heltall | enheter | Enheter i samme ordning med identisk koordinat (f.eks. en blokk), så frontend kan vise «N enheter her». |

### `GET api/enheter/statistikk`
Regnet i SQL over *alle* enheter i sirkelen, ikke bare de som vises.

Toppnivå:

| Felt | Type | Enhet | Betydning |
|------|------|-------|-----------|
| `omrade` | objekt | – | `{ "lat", "lon", "radius_m" }` som brukt. |
| `ordninger` | liste | – | Én rad per ordning, "gammel" før "ny". Ordningene blandes aldri. |

Hver rad i `ordninger`:

| Felt | Type | Enhet | Betydning |
|------|------|-------|-----------|
| `ordning` | tekst | – | "gammel" eller "ny". |
| `periode` | tekst | – | F.eks. "attester utstedt i 2025". |
| `antall_enheter` | heltall | enheter | Enheter med kartpunkt i sirkelen. |
| `antall_attester` | heltall | attester | Alle attester for disse enhetene i ordningen. |
| `antall_bygg` | heltall | bygg | Distinkte bygningsnumre. |
| `enheter_uten_kartpunkt` | heltall | enheter | Enheter i ordningen i hele Oslo som ikke har koordinat og derfor ikke kan telles i noe område. Samme tall uansett sirkel. |
| `karakterfordeling` | objekt | enheter | Antall enheter per energikarakter, alle sju nøkler A–G. |
| `oppvarmingsfordeling` | objekt eller null | enheter | Antall per oppvarmingskarakter; null for ny ordning. |
| `median_kwh_m2` | desimaltall eller null | kWh/m² per år | Median beregnet levert energi over enhetene. |
| `gjennomsnitt_kwh_m2` | desimaltall eller null | kWh/m² per år | Gjennomsnitt, én desimal. |
| `gjennomsnitt_byggeaar` | heltall eller null | år | Over enheter med gyldig byggeår. |
| `kohortfordeling` | objekt | enheter | Antall enheter per kohort fra `byggeaar_kohort()`, pluss nøkkelen `"ukjent"`. Erstatter «Før 1980». |

Har en ordning 0 enheter i sirkelen, er den med med `antall_enheter: 0` og null-tall.

## Adressesøk (`GET api/sok`)
Status: godkjent av eieren 2026-11-28; endret etter review samme dag (eierens svar: skrivefeiltreff som «Mente du»,
æøå-likestilling beholdes, én linje per adresse; se `docs/beslutninger.md`).

Søker i alle adresser med enheter i Oslo, uavhengig av hvilken bydel som er valgt i kartet. Rute i `SokController`;
returnerer rå JSON fra SQL-funksjonen `adresse_sok_json` i `Backend/Docker/db-init/11_adresse_sok.sql`, bygget på
siste attest per enhet (som `mv_enhet_punkt`). Ingen karakterer i svaret, bare antall enheter per ordning, så ordningene
blandes ikke. Stedsnavn (f.eks. «Majorstuen») er ikke med; bydelsnavn matches i frontend.

Parametre (query):

| Parameter | Type | Betydning |
|-----------|------|-----------|
| `q` | tekst | Søketekst, høyst 100 tegn etter trimming, og minst 3 bokstaver eller sifre (tegnsetting og mellomrom teller ikke, så «---» og «a--» er ugyldige). Del av adresse («tøyeng», «tøyengata 15») eller postnummer («0557»). Store og små bokstaver er likegyldig, og ø=o, å=a, æ=ae i både søk og adresse («toyengata» finner «Tøyengata»). |
| `kommune` | tekst | Kommunenummer, fire siffer. Standard `0301` (Oslo), som er den eneste med data i dag. Står her så andre kommuner kan legges til uten ny kontrakt. |

Ugyldige parametre (for kort eller for lang `q`, `kommune` som ikke er fire siffer) gir HTTP 400 med norsk tekst.
Ingen bruksenhetsnummer, attestnummer eller `enhet_id` i utdata.

Toppnivå:

| Felt | Type | Enhet | Betydning |
|------|------|-------|-----------|
| `q` | tekst | – | Søketeksten som brukt (trimmet). |
| `kommune` | tekst | – | Kommunenummeret som brukt. |
| `treff` | liste | – | Maks 10 adresser. Først *vanlige treff*: adressen starter med søketeksten, så adresser der et ord starter med den; innen hver gruppe gatenavn alfabetisk, så husnummer som tall (2 før 10), så bokstav. Postnummer-søk sorteres på gatenavn og nummer. Er det færre enn 10 vanlige treff, kommer det etter dem inntil 5 *forslag* (skrivefeil, `forslag: true`), men aldri mer enn 10 linjer til sammen. Forslagene sorteres på likhet med søketeksten, mest lik først. |
| `antall_treff` | heltall | adresser | Alle *vanlige treff*, også de som ikke kom med. Forslag telles aldri. |
| `avkortet` | sann/usann | – | `true` hvis `antall_treff` > 10 (det finnes vanlige treff som ikke kom med). |

Hvert element i `treff` (én adresse, ikke én enhet og ikke ett bygg: har flere bygningsnumre samme adresse, er det én
linje med enhetene summert):

| Felt | Type | Enhet | Betydning |
|------|------|-------|-----------|
| `id` | tekst | – | Stabil, ikke-personlig nøkkel (hash av kommune og adresse), brukes bare til React. |
| `forslag` | sann/usann | – | `true` for skrivefeiltreff (vises som «Mente du …»), `false` for vanlige treff. |
| `adresse` | tekst | – | F.eks. "Tøyengata 15B". |
| `postnummer` | tekst eller null | – | Fire siffer fra siste attest; null hvis Enova mangler det. |
| `poststed` | tekst eller null | – | Som hos Enova, f.eks. "OSLO". |
| `kommunenummer` | tekst | – | "0301". |
| `bygningsnummer` | tekst | – | Byggets nasjonale id (til «Vis bygget» og «Enkel bygg»). Har adressen flere bygg: bygget med flest enheter på adressen blant byggene med kartpunkt (ved likhet laveste bygningsnummer). |
| `antall_bygg` | heltall | bygg | Antall bygningsnumre med denne adressen (oftest 1). |
| `lat`, `lon` | desimaltall | grader (WGS84) | Kartpunkt for adressen: punktet flest av enhetene i bygget over (`bygningsnummer`) har, så punkt og bygg peker på samme bygning. Adresser der ingen bygg har kartpunkt er ikke med. |
| `antall_enheter_gammel` | heltall | enheter | Enheter på adressen (alle bygg, også bygg uten kartpunkt) med siste attest i gammel ordning (før 2026). 0 hvis ingen. Kan derfor være litt høyere enn det kartet viser ved punktet (godkjent av eieren 2026-11-28). |
| `antall_enheter_ny` | heltall | enheter | Enheter på adressen (alle bygg) med siste attest i ny ordning (fra 2026). 0 hvis ingen. |

Ingen treff gir `treff: []`, `antall_treff: 0` og HTTP 200.

Eksempel (forkortet):

```json
{
  "q": "tøyengata 15",
  "kommune": "0301",
  "treff": [
    {
      "id": "a1b2c3d4",
      "forslag": false,
      "adresse": "Tøyengata 15B",
      "postnummer": "0578",
      "poststed": "OSLO",
      "kommunenummer": "0301",
      "bygningsnummer": "80123456",
      "antall_bygg": 1,
      "lat": 59.9152,
      "lon": 10.7721,
      "antall_enheter_gammel": 12,
      "antall_enheter_ny": 2
    }
  ],
  "antall_treff": 1,
  "avkortet": false
}
```
