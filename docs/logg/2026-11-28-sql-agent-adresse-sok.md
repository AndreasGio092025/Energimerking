# 2026-11-28 sql-agent: adressesøk (`11_adresse_sok.sql`)

## Hva
Ny fil `Backend/Docker/db-init/11_adresse_sok.sql` med det materialiserte viewet `mv_adresse_sok` (én rad per adresse), funksjonen `adresse_sok_json(q, kommune)` som gir JSON etter kontrakten «Adressesøk (`GET api/sok`)», og en utvidet `refresh_enheter_kart()`. Kommentarlinjer i 05 og 10 er oppdatert med at 11 må kjøres etter dem. Ingen endring i JSON-formatet, så `docs/api-kontrakt.md` er urørt.

## Hvorfor
- **Én rad per adresse** = kommune + bygningsnummer + normalisert adresse (samme normalisering som `enhet_id`). Bygger på `mv_enhet_punkt` (siste attest per enhet og ordning, samme grunnlag som kartet). Bare adresser der minst én enhet har kartpunkt. Gammel og ny ordning telles hver for seg (`antall_enheter_gammel` / `_ny`); en enhet med attest i begge ordninger telles i begge, som i kartet. Ingen karakterer i viewet.
- **Kartpunkt = modus**: punktet flest enheter har (likt antall: laveste lat/lon). Forkastet: gjennomsnitt, fordi to ulike punkter kan gi et snitt midt i et bygg uten inngang der.
- **Postnummer/poststed** hentes ved å koble `mv_siste_attest_per_enhet.attestnummer` mot `enova_raw` (col9/col10 på col19) og `energiattester` (2026). `v_attester` er uendret. Fra siste attest på adressen; har den ikke postnummer, brukes siste som har det (se Usikkert).
- **Sortering**: adressen deles ved siste tall til gatenavn, husnummer (heltall) og bokstav (`Tverrvei 3 6A` gir gate «Tverrvei 3», 6, A). Gatenavn sorteres med `COLLATE "C"` på en nøkkel der æ, ø, å er flyttet bak z, så norsk rekkefølge gjelder uavhengig av databasens kollasjon (den er `en_US.utf8`, som setter å sammen med a).
- **Søk**: `adresse_sok_fold()` gjør små bokstaver, ø/å/æ til o/a/ae og bindestrek til mellomrom, på både adresse og søketekst. Dermed gir «toyengata» vanlig prefiks-treff. Dette er litt rausere enn kontrakten («bare store/små bokstaver»), men gir akkurat det eieren ba om for «toyengata». Gruppe 1 = adressen starter med q, gruppe 2 = et ord starter med q, gruppe 3 = pg_trgm-likhet.
- **Likhetstreff bare når få treff**: gruppe 3 tas med bare hvis gruppe 1+2 gir under 10 adresser. Forkastet: alltid ta den med. Det ga 218 treff for «Bogstadveien» (mange er støy) og søk på 25-30 ms; nå 2 ms og `antall_treff` 37 (bare adresser som faktisk heter Bogstadveien).
- **Indekser**: GIN `gin_trgm_ops` på `sok_adresse` (LIKE og `%`), btree på (kommunenummer, postnummer), unik på `id` (kreves for `REFRESH ... CONCURRENTLY`).
- **`refresh_enheter_kart()`** er redefinert i 11, ikke endret i 10: 10 kjører før 11, så `mv_adresse_sok` finnes ikke der. Samme mønster som 10 brukte overfor 08. Følge: kjører noen 08 eller 10 på nytt, må 11 kjøres etter. Det står i headeren.
- `id` er `left(md5(kommune|bygningsnummer|adr_n), 16)`, usaltet: adresse og bygningsnummer er offentlige og bruksenhetsnummer er ikke med, så saltet i 08 (som beskytter H0101-nummer) trengs ikke her.

## Testet
Mot `energimerke-db` (PostgreSQL 17.5). Filen ble kjørt tre ganger (første gang og to omkjøringer), uten feil.

| Mål | Resultat |
|---|---|
| Rader i `mv_adresse_sok` | 26 173 (alle id-er unike) |
| Adresser uten postnummer | 0 (og 0 uten poststed, 0 uten husnummer) |
| Bygging av viewet (fila i sin helhet) | ca. 4,8 s |
| `REFRESH MATERIALIZED VIEW mv_adresse_sok` | 4,2 s |
| `refresh_enheter_kart()` totalt | 23,8 s |
| Adresser uten kartpunkt (ikke med) | 53 |
| Sum enheter i viewet vs `mv_enhet_punkt` | gammel 108 055 av 108 107, ny 13 368 av 13 429 (differansen er enhetene på de 53 adressene uten punkt og på adresser uten tekst) |

Søk (snitt og maks av 20 kall i en løkke, kjørt etter at cachen var varm, tid inne i databasen):

| q | treff (`antall_treff`) | snitt / maks | Resultat |
|---|---|---|---|
| Tøyengata | 33 | 1,5 / 5,0 ms | Tøyengata 15A, 15B, 17A, 17B, 20, 22, 24, ... |
| tøyengata 15 | 68 | 5,2 / 7,9 ms | 15A, 15B først (gruppe 1), så likhetstreff (17A, 17B, Totengata 15, ...) |
| Bogstadveien | 37 | 1,9 / 5,3 ms | Bogstadveien 1, 7A, 9B, 12, 13, ..., avkortet = true |
| 0557 | 80 | 0,4 / 1,2 ms | Christies gate 7, 9, 11, 13, 15, 19A ... (postnummer 0557) |
| toyengata | 33 | 1,0 / 1,3 ms | Samme treff som «Tøyengata» |
| xx | – | – | `ERROR: Søketeksten må være mellom 3 og 100 tegn.` (SQLSTATE 22023) |
| Karl Johans gate | 16 | 1,6 / 3,2 ms | Karl Johans gate 1, 2, 3, 3, 5, 8, ... |
| (kommune `12`) | – | – | `ERROR: Kommunenummer må være fire siffer, ...` (22023) |

Første kall rett etter omkjøring kan ta lengre (målt opptil ca. 60 ms én gang før likhetstreffene ble begrenset); alle søk over er under 50 ms også i maks. Tidene er målt inne i databasen; round trip fra C# kommer i tillegg.

Tre stikkprøver mot rådata (`v_attester`, `enova_raw`, `energiattester`):
1. **Bogstadveien 1** (bygg 81042535): view 6 gamle / 3 nye enheter, postnummer 0355 OSLO. Rådata: siste attest per enhet gir 6 gammel / 3 ny (9 attester), 0355 OSLO. Stemmer.
2. **Christies gate 19C** (bygg 80554613): view 11 / 8, 0557 OSLO. Rådata: 11 / 8 (19 attester), 0557 OSLO. Stemmer.
3. **Tøyengata 17B** (bygg 80589166): view 1 / 1, 0190 OSLO. Rådata: 1 / 1 (2 attester), 0190 OSLO. Stemmer.
I tillegg: ingen adresse har to ulike postnummer på tvers av attestene (0 funnet), så valget av «siste attest» betyr ingenting for dagens data. Søk med mellomrom rundt («  tøyengata 15B  ») gir riktig treff og `q` returneres trimmet.

## Usikkert
- **Gruppe 3 sorteres på likhet først** (avrundet til én desimal), ikke på gatenavn. Kontrakten sier «innen hver gruppe: gatenavn …». Alfabetisk sortering av skrivefeiltreff ville latt de beste treffene falle utenfor de 10 når listen avkortes. Eieren bør si ifra hvis kontrakten skal tolkes bokstavelig.
- **Likhetstreff bare når grupper 1 og 2 gir under 10 adresser** (terskel 10, likhetsterskel 0,3). `antall_treff` teller dermed ikke likhetstreff når det finnes 10 eller flere vanlige treff. Kontrakten sier «alle adresser som passer»; jeg tolket skrivefeil som «passer ikke» når noe annet finnes.
- **ø/å/æ-folding** er en utvidelse av «uavhengig av store/små bokstaver». Konsekvens: «tøyengata» og «toyengata» gir samme treff, men «Aas» og «Ås» er ulike (æ blir `ae`, å blir `a`, men «aa» matches ikke som å).
- **Postnummer fra siste attest som har det**, ikke strengt siste attest. Ingen forskjell i dagens data (se over). Kontrakten sier «null hvis Enova mangler det»; det skjer for ingen adresse i dag.
- **To adresser kan se like ut**: «Karl Johans gate 3» står to ganger fordi to ulike bygningsnumre har samme adresse; hver er en egen rad (kommune + bygningsnummer + adresse). Frontend får samme visningstekst på to treff; skillet er `bygningsnummer`/kartpunkt.
- Adresser uten tall på slutten (ingen i dagens data) sorteres sist innen gaten; ikke testet med data.
- `SET pg_trgm.similarity_threshold` som funksjonsattributt virker her, men er ikke prøvd mot en helt fersk database med bare `00_extensions.sql` (filene er kjørt mot den eksisterende databasen).
- Ikke prøvd `REFRESH ... CONCURRENTLY` (den unike indeksen er på plass).
- 53 adresser med enheter har ikke kartpunkt og kan ikke søkes opp; det følger av kontrakten.

## Lær dette
**`pg_trgm` og trigramindeks (GIN).** Postgres deler tekst i tretegnsbiter («tøy», «øye», «yen» ...). En GIN-indeks lagrer hvilke rader som har hvilke biter, så `LIKE '%tøyeng%'` (vanligvis en full skanning) og likhetsoperatoren `%` (skrivefeil) kan slå opp i indeksen i stedet. Her ligger indeksen på `sok_adresse`, en ferdig «folded» kopi av adressen i det materialiserte viewet, så søket ikke må regne om 26 000 adresser per tastetrykk. Prisen er at kopien må oppdateres med `refresh_enheter_kart()` etter hver import.
