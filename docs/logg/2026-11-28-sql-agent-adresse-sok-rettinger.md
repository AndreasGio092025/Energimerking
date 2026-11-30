# 2026-11-28 sql-agent: rettinger i adressesøket etter review

Gren: `fiks-sql-adresse-sok` (bygget på `adresse-sok`, 4cfb1f2). Endrede filer: `Backend/Docker/db-init/11_adresse_sok.sql` og kommentaren i `05_siste_attest_per_enhet.sql`.

## Hva
`mv_adresse_sok` har nå én rad per adresse (enhetene summert over alle bygg), `adresse_sok_json` skiller vanlige treff fra forslag (`forslag`, bare vanlige treff telles), og minstelengden måles etter forenkling. Postnummer-oppslaget tåler duplikater i `enova_raw`, og kommentaren i 05 beskriver filrekkefølgen riktig.

## Hvorfor
- **Én linje per adresse.** Nøkkel = kommune + normalisert adresse (samme normalisering som `enhet_id`). `id` = `left(md5('0301|' || adresse_normalisert), 16)`. Enhetene telles med `count(DISTINCT enhet_id)` over alle bygg på adressen. Bygget er det med flest enheter blant bygg som har minst ett kartpunkt; ved likhet laveste bygningsnummer. Punktet er modus av enhetenes punkt *i det bygget* (ved likhet laveste lat, så lon), så bygg og punkt peker på samme bygning. Forkastet: modus over hele adressen (kunne gitt punkt i ett bygg og bygningsnummer fra et annet). Nytt felt `antall_bygg` (alle bygg med adressen, også uten punkt).
- **Forslag.** Vanlige treff = starter med / ord starter med. Forslag (likhet, pg_trgm) hentes bare når det er under 10 vanlige treff, sorteres på likhet (avrundet til én desimal, så alfabet/nummer avgjør ved nesten like), fyller listen til 10, og telles aldri i `antall_treff`/`avkortet`. Vanlige treff kommer alltid før forslag (`ORDER BY forslag, gruppe, ...`).
- **Minstelengde etter forenkling.** `adresse_sok_fold(q)` først, så fjernes alt som ikke er bokstav/siffer (`[\W_]`), og det må være minst 3 igjen. Gir SQLSTATE 22023 med «Søketeksten må ha minst 3 bokstaver eller sifre.» Maks 100 tegn måles fortsatt på den trimmede råteksten.
- **Duplikater i `enova_raw`.** Valgte DISTINCT ON per attestnummer i egne CTE-er (`pr` for `enova_raw`, `pe` for `energiattester`) *pluss* `count(DISTINCT enhet_id)`. Grunn: DISTINCT ON stopper at koblingen multipliserer rader og velger duplikatraden etter fast regel (gyldig postnummer først), og DISTINCT-tellingen er et ekstra sikkerhetsnett. Alternativet «tell før koblingen» alene hadde latt postnummer/poststed bli tilfeldig fra duplikatene. I dag har `enova_raw` primærnøkkel på `col19`, så duplikater kan bare oppstå i en kopi uten nøkkelen.
- **Kommentar i 05.** Rekkefølgen er 05, 06, 07, 08, 09, 10, 11 (09 er uavhengig av 05; 10 og 11 bygger på 08); «00-09» er fjernet.
- Beholdt: ø=o, å=a, æ=ae i `adresse_sok_fold`; `refresh_enheter_kart()` oppdaterer alt som før.
- **Kontrakten:** ingen endring i `docs/api-kontrakt.md`; feltene `forslag` og `antall_bygg` står der fra før (4cfb1f2).

## Testet
Mot `energimerke-db` (Postgres i Docker). Fila kjørt to ganger uten feil, deretter `SELECT refresh_enheter_kart();`.

| Mål | Før | Etter |
|---|---|---|
| Rader i `mv_adresse_sok` | 26 173 | 26 053 (120 færre: bygg slått sammen) |
| Sum enheter gammel ordning | 108 055 | 108 055 |
| Sum enheter ny ordning | 13 368 | 13 370 |
| Unike `id` | – | 26 053 (ingen kollisjon), ingen adresse to ganger |
| Adresser med `antall_bygg` > 1 | – | 97 |

Kjøretid: fila 16,4 s (første kjøring) og 9,4 s (andre); `refresh_enheter_kart()` 33 s totalt.

**Ny ordning 13 370 mot 13 368:** forskjellen på 2 enheter er riktig, ikke en feil. Før lå en enhet utenfor tellingen når *bygget* hennes manglet kartpunkt, selv om adressen hadde punkt i et annet bygg. Nå teller alle enheter på adressen (kontrakten: «alle bygg»). Kontrollert direkte mot `mv_enhet_punkt`: enheter på adresser med minst ett punkt = 108 055 og 13 370.

**Søk** (kall til `adresse_sok_json`, `treff` maks 10):

| q | Vanlige / avkortet | Resultat | Tid |
|---|---|---|---|
| `tøyengata 15` | 2 / false | 15A, 15B, deretter 8 forslag (17A, 17B, Totengata 15, 20 ...) | 5,5 ms (varm), 56 ms første kall |
| `Tøyengata` | 33 / true | 10 første i husnummerrekkefølge, ingen forslag | 6-14 ms |
| `Bogstadveien` | 37 / true | Bogstadveien 1, 7A, 9B, 12 ... | 15 ms |
| `Karl Johans gate` | 15 / true | ... Karl Johans gate 3 er én linje med `antall_bygg` 2 | 10 ms |
| `Torggata 11` | 1 / false | én linje (`antall_bygg` 6, 6 enheter gammel), resten forslag | 6 ms (varm), 58 ms første kall |
| `0557` (postnummer) | 80 / true | alle `forslag: false`, gate/nummer-sortert | 6,5 ms |
| `toyengata` | 33 / true | samme som «Tøyengata» | 6 ms |
| `veien 1` | 0 / false | 10 forslag (Vendomveien 1, Liaveien 1 ...) | ca. 45 ms i snitt (35-48), 400 ms på kaldt første kall |

Før: «tøyengata 15» ga 68 treff og avkortet, «Torggata 11» 6 linjer, «Karl Johans gate 3» 2 linjer. Nå 2 vanlige treff + forslag (avkortet false), og 1 linje for hver av de to adressene.

**Feilsøk (SQLSTATE 22023, norsk tekst):** `---`, `- - -`, `a--`, `%%%`, `___`, `ab` og `  a b  ` avvises alle.

**Duplikattest:** i en transaksjon (rullet tilbake, ingenting endret) droppet jeg primærnøkkelen på `enova_raw` og doblet alle 276 680 rader (553 360, hvorav 276 680 unike attestnumre), og kjørte fila på nytt: 26 053 rader, 108 055 / 13 370. Altså uendret. Radantall i `enova_raw` etter rollback: 276 680.

**Stikkprøver mot rådata** (`enova_raw` for gammel, `energiattester` for ny; distinkte enheter per adresse):

| Adresse | Viewet (gammel / ny) | Rådata (gammel / ny) |
|---|---|---|
| Torggata 11 | 6 / 0 (6 bygg) | 6 / 0 (6 bygningsnumre) |
| Karl Johans gate 3 | 0 / 2 (2 bygg) | 0 / 2 |
| Tøyengata 15A | 0 / 1 | 0 / 1 |
| Vestlisvingen 104 | 18 / 0 | 18 / 0 |

## Usikkert
- **«veien 1» er på grensen til 50 ms.** Varm kjøring 35-48 ms (snitt 45), første kall 400 ms. Årsaken er likhetssøket: de få trigrammene i «veien 1» gir 13 388 kandidater fra GIN-indeksen, og kontrollen på radene tar ca. 27 ms uansett terskel. Det er ikke et regresjonsproblem (samme mønster fantes før), men målkravet < 50 ms er knapt oppfylt. Mulig tiltak om det er for tregt: hopp over forslag for forenklede søketekster under 8 tegn. Det endrer hva som foreslås («Vendomveien 1» ville ikke dukket opp), så det er eierens valg. «tøyengata 15» og «Torggata 11» tok 56-58 ms på første (kalde) kall og ca. 6 ms varme.
- Ved «Torggata 11» kommer det 9 forslag etter den ene vanlige linjen (nabohusnumre). Det følger regelen, men kan oppleves som mye støy; frontend kan velge å vise færre.
- Ny-tallet 13 370 avviker fra den oppgitte fasiten 13 368 av grunnen over; sjekk at eieren aksepterer at «alle enheter på adressen» teller også enheter i bygg uten kartpunkt.
- Ikke testet: å bygge hele db-init på en tom database fra scratch (kun mot den kjørende databasen).

## Lær dette
**`DISTINCT ON` i en CTE foran en `LEFT JOIN`** er en billig måte å garantere «høyst én rad per nøkkel» før en kobling. Uten det multipliserer koblingen radene hvis oppslagstabellen har duplikater, og alle tellinger bak blir for høye uten at noe feiler. Her har `pr` og `pe` nøyaktig én rad per attestnummer, og `ORDER BY` i CTE-en bestemmer hvilken duplikatrad som vinner, så resultatet er det samme hver gang. Å telle `count(DISTINCT enhet_id)` i tillegg er belte og bukseseler.

## Tillegg: maks 5 forslag
Kontrakten (0fc608c) sier inntil 5 forslag, aldri mer enn 10 linjer til sammen. Eneste endring i `adresse_sok_json`: forslag tas bare med når `rn <= v_n + 5` (i tillegg til `rn <= 10`), og kommentaren er rettet. Kandidatene og rekkefølgen er uendret, så `antall_treff`/`avkortet` er som før.

Testet mot `energimerke-db`:

| q | Vanlige | Forslag | Linjer | avkortet |
|---|---|---|---|---|
| `Torggata 11` | 1 | 5 | 6 | false |
| `tøyengata 15` | 2 | 5 | 7 | false |
| `Bogstadveien` | 10 (av 37) | 0 | 10 | true |
| `veien 1` | 0 | 5 | 5 | false |

**Kjøretid «veien 1»: ikke målt rent.** Mens jeg testet, kjørte en annen økts verifiseringsspørring (pid 894, et korrelert delspørring mot `mv_enhet_punkt` per adresse) i over en time mot databasen. Den holdt lås på `mv_adresse_sok` og tok CPU: mine målinger ble ca. 77 ms per kall for «veien 1» og ca. 7 ms for «Torggata 11» under den lasten (før: 45 og 6 ms). Endringen gjør ikke søket dyrere (den fjerner bare rader fra svaret), men tallet bør måles på nytt når spørringen er ferdig.

**Fila ble ikke kjørt i sin helhet denne gangen.** Min `DROP MATERIALIZED VIEW mv_adresse_sok` ventet på låsen fra den samme spørringen og blokkerte søkekall (også API-et) i flere minutter, så jeg avbrøt den (bare min egen økt). Jeg kjørte i stedet bare `CREATE OR REPLACE FUNCTION adresse_sok_json` fra fila. Viewet er uendret fra forrige kjøring. Kjør hele fila på nytt når låsen er borte.
