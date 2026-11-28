# 2026-11-28 hovedsesjon: backend for adressesøk (`GET api/sok`)

**Hva:** Ny `SokController` og `SokService` som kaller `adresse_sok_json(q, kommune)` fra `11_adresse_sok.sql` og gir svaret videre uendret, pluss registrering i `Program.cs`. Helsesjekken i `Backend/Docker/docker-compose.yaml` venter nå på fil 11 og kobler til over TCP.

**Hvorfor:**
- Samme mønster som `EnheterController`: SQL lager ferdig JSON, C# sjekker parametre og sender videre. Da står reglene for søket ett sted (SQL).
- Parametrene sjekkes i C# før databasen kalles, så klienten får norsk 400-tekst uten et unødvendig databasekall. SQL sjekker de samme reglene (SQLSTATE 22023), så funksjonen er trygg også når den kalles direkte.
- Minstelengden teller bokstaver og sifre (`char.IsLetterOrDigit`), ikke tegn, så «---» og «a--» stoppes, som i kontrakten.
- Søkefeltet avbryter forrige søk ved hvert tastetrykk. Avbrutte kall fanges i kontrolleren og logges ikke som serverfeil.
- Helsesjekken: under init kjører Postgres en midlertidig server som bare svarer på lokal socket. Med `-h 127.0.0.1` lykkes sjekken først når den ekte serveren er oppe, og den ser etter `mv_adresse_sok` fra fil 11 (siste fil) i stedet for fil 09.
- Forkastet: egen C#-klasse for treffene. Det ville gitt to steder å holde i takt med kontrakten.

**Testet** (backend bygget til egen mappe og kjørt på http://localhost:5288 mot `energimerke-db`):
- `dotnet build`: 0 feil (11 advarsler som fantes fra før).
- `q=tøyengata 15`: 2 vanlige treff og 8 forslag, `antall_treff` 2, `avkortet` false.
- `q=Torggata 11`: én linje, `antall_bygg` 6, 6 enheter i gammel ordning.
- `q=Karl Johans gate 3`: én linje med 2 bygg.
- `q=Bogstadveien`: 10 vanlige treff, `antall_treff` 37, `avkortet` true.
- `q=0557`: treff med postnummer 0557. `q=toyengata`: samme treff som «Tøyengata».
- `q=xx`, `q=---`, `q=a--`: 400 «q må ha minst 3 bokstaver eller sifre og høyst 100 tegn.» `kommune=abc`: 400.
- Ende-til-ende i nettleseren (Vite på 5174 med proxy til 5288): «Bogstadveien» med Gamle Oslo valgt ga treff, og valg av «Bogstadveien 1» hentet 300 m rundt og viste popup med 6 enheter.
- Helsesjekk-spørringen kjørt i containeren over TCP: svarer `1`.

**Usikkert:**
- At avbrutte søk ikke logges, er ikke testet direkte (krever å avbryte et kall midt i).
- Svaret har `Content-Type: application/json` uten `charset`. Nettlesere leser JSON som UTF-8 uansett, og `EnheterController` gjør det samme, men PowerShell 5 viser æøå feil.
- Helsesjekken er ikke prøvd på en helt ny database fra tomt volum.

**Lær dette:** *Avbrutt forespørsel (`CancellationToken`).* Når nettleseren avbryter et kall (søkefeltet gjør det ved hvert tastetrykk), får ASP.NET beskjed via `CancellationToken`, og databasekallet stoppes. Det er ikke en feil, men uten egen håndtering havner det i loggen som en 500-feil. Derfor fanges det i `SokController`.
