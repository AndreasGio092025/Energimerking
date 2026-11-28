-- 11_adresse_sok.sql
-- Adressesøk over hele Oslo (GET api/sok). Feltnavn og regler følger docs/api-kontrakt.md,
-- seksjonen «Adressesøk (`GET api/sok`)». API-et (C#) skal bare videresende JSON fra
-- adresse_sok_json(); all søkelogikk ligger her.
--
-- Kjøres etter 08 (mv_enhet_punkt) og 10. Kan kjøres på nytt: viewet droppes og bygges om,
-- funksjonene er CREATE OR REPLACE.
-- Kjører du 05, 07 eller 08 på nytt, må du først droppe dette viewet (de dropper sine views uten
-- CASCADE, og mv_adresse_sok bygger på dem):
--   DROP MATERIALIZED VIEW IF EXISTS mv_adresse_sok;
-- og deretter kjøre filene på nytt i rekkefølge (… 08, 10, 11).
--
-- VIKTIG: kommandoen etter import er fortsatt   SELECT refresh_enheter_kart();   Den er utvidet
-- under (del 3) til å oppdatere søkeviewet også. Den redefinerer funksjonen fra 10, så 11 må
-- kjøres etter 10 (navnerekkefølgen sørger for det ved første oppstart).
--
-- Bygger på:
--   mv_enhet_punkt             ett punkt per enhet og ordning (08); adresse, bygningsnummer, lat/lon
--   mv_siste_attest_per_enhet  siste attest per enhet og ordning (05); gir attestnummer og tidspunkt
--   enova_raw / energiattester postnummer og poststed (v_attester har dem ikke, og kolonnerekkefølgen
--                              i v_attester kan ikke endres uten å bryte views som bygger på den)
--
-- Personvern: svaret har aldri bruksenhetsnummer, attestnummer eller enhet_id. Adresse og
-- bygningsnummer er offentlige; id er en hash av kommune og adresse.

-- ---------------------------------------------------------------------------------------------
-- 0. Hjelpefunksjon: «folding» av adressetekst til søk
-- ---------------------------------------------------------------------------------------------
-- Hvorfor: brukere skriver «toyengata» uten ø, og store/små bokstaver skal ikke spille noen rolle.
-- Samme funksjon brukes på adressene (lagret i viewet) og på søketeksten, så de alltid er
-- sammenlignbare. Bindestrek og flere mellomrom blir ett mellomrom, så «7. juni-plassen» også
-- matches på ordet «plassen». IMMUTABLE fordi den brukes i et materialisert view og i indekser.
-- Merk: dette gjør treff mer rause enn «bare store/små bokstaver» (ø = o, å = a, æ = ae).
CREATE OR REPLACE FUNCTION adresse_sok_fold(t text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
    SELECT btrim(regexp_replace(
               replace(translate(lower(t), 'øåäöüéèêáàóòñ', 'oaaoueeeaaoon'), 'æ', 'ae')
               , '[\s-]+', ' ', 'g'))
$$;

-- ---------------------------------------------------------------------------------------------
-- 1. mv_adresse_sok: én rad per adresse (kommune + adresse), bare med kartpunkt
-- ---------------------------------------------------------------------------------------------
-- Hvorfor et materialisert view: søket skal ta under 50 ms, og å gruppere 121k enheter til
-- ca. 26k adresser (med postnummer-oppslag i to tabeller) per tastetrykk er ikke mulig. Her gjøres det én
-- gang per import; søket blir en indeksert spørring mot ca. 26k rader.
--
-- Én rad per ADRESSE, ikke per bygg (eierens svar 2026-11-28): samme adresse kan ligge på flere
-- bygningsnumre («Torggata 11» har seks), og linjer som ser like ut for brukeren kan ikke skilles.
-- Nøkkelen er derfor kommune + normalisert adresse (små bokstaver, ett mellomrom, samme
-- normalisering som enhet_id i 04). Enhetene summeres over alle bygg med adressen.
--
-- Hva som telles: antall_enheter_gammel / _ny er DISTINCT enhet_id på adressen med siste attest i den
-- ordningen (samme tall som kartet gir for adressen). En enhet med både 2025- og 2026-attest telles i
-- begge tall, slik som i mv_enhet_punkt. Tallene legges ikke sammen noe sted: ordningene blandes
-- aldri. Alle enhetene på adressen telles, også de uten eget kartpunkt; kravet er bare at adressen har
-- minst ett punkt.
--
-- Tåler duplikater i enova_raw: enhetene telles fra mv_enhet_punkt (en rad per enhet og ordning) med
-- count(DISTINCT enhet_id), og postnummer slås opp i egne CTE-er (pr, pe) med nøyaktig én rad per
-- attestnummer (DISTINCT ON). Koblingen mot dem kan dermed aldri multiplisere radene, selv om en
-- import skulle bli kjørt to ganger. Alternativet «tell før koblingen» ville krevd en egen
-- tellerunde; DISTINCT ON gir i tillegg en fast regel for hvilken duplikatrad som brukes (den med
-- gyldig postnummer først, ellers lavest verdi), så resultatet er det samme fra kjøring til kjøring.
--
-- Bygg, lat og lon: bygget med flest enheter på adressen (blant bygg som har minst ett punkt; likt antall:
-- laveste bygningsnummer, så to kjøringer gir samme fasit). Punktet er det flest enheter i DET bygget
-- har (modus; likt antall: laveste lat, så lon). Hvorfor ikke gjennomsnitt: et snitt av to ulike punkter
-- kan havne midt i et bygg som ikke har noen inngang der. Bygg og punkt kommer fra samme sted, så
-- «Vis bygget» og kartflyvningen peker på samme bygning. Verdiene er allerede rundet til 6 desimaler i
-- mv_enhet_punkt. antall_bygg er antall bygningsnumre med adressen (også de uten punkt).
--
-- Visningsadresse og postnummer: fra siste attest på adressen (høyeste utstedelsestidspunkt,
-- attestnummer som tie-break). Postnummer/poststed leses fra enova_raw (2025: col9, col10, koblet på
-- col19 = attestnummer) eller energiattester (2026). Hvis siste attest mangler postnummer, brukes
-- siste attest som HAR det (samme adresse, så samme postnummer); finnes ingen, blir det NULL.
-- Postnummer godtas bare som fire siffer.
--
-- Sortering (kontrakten): gatenavn, husnummer som tall, bokstav. Adressen deles ved siste tall:
--   «Tøyengata 15B»  -> gate «Tøyengata», 15, «b»
--   «Tverrvei 3 6A»  -> gate «Tverrvei 3», 6, «a»
--   «Bygdøy allé»    -> gate «Bygdøy allé», ingen nummer (sorteres sist innen gaten)
-- gate_sort er sorteringsnøkkelen: små bokstaver med æ, ø, å flyttet bak z ({ | }) slik at norsk
-- rekkefølge gjelder, og leses med COLLATE "C" så den ikke avhenger av databasens kollasjon.
DROP MATERIALIZED VIEW IF EXISTS mv_adresse_sok;

CREATE MATERIALIZED VIEW mv_adresse_sok AS
WITH pr AS (
    -- 2025-attester (enova_raw): én rad per attestnummer. Raden med gyldig postnummer går først.
    SELECT DISTINCT ON (col19) col19 AS attestnummer, btrim(col9) AS postnummer, btrim(col10) AS poststed
    FROM enova_raw
    ORDER BY col19, (btrim(col9) ~ '^\d{4}$') DESC, col9, col10
),
pe AS (
    -- 2026-attester (energiattester, Oslo): samme regel.
    SELECT DISTINCT ON (attestnummer) attestnummer, btrim(postnummer) AS postnummer, btrim(poststed) AS poststed
    FROM energiattester
    WHERE knr = '0301'
    ORDER BY attestnummer, (btrim(postnummer) ~ '^\d{4}$') DESC, postnummer, poststed
),
rader AS (
    -- Alle enheter (siste attest per ordning) med adresse, nøkkel og postnummer fra attesten.
    SELECT
        p.enhet_id,
        p.bygningsnummer,
        lower(regexp_replace(btrim(p.adresse), '\s+', ' ', 'g')) AS adr_n,
        regexp_replace(btrim(p.adresse), '\s+', ' ', 'g')        AS adresse,
        p.ordning,
        p.lat, p.lon,
        m.attestnummer,
        m.utstedt_tidspunkt,
        CASE WHEN coalesce(nullif(pe.postnummer, ''), nullif(pr.postnummer, '')) ~ '^\d{4}$'
             THEN coalesce(nullif(pe.postnummer, ''), nullif(pr.postnummer, '')) END AS postnummer,
        coalesce(nullif(pe.poststed, ''), nullif(pr.poststed, '')) AS poststed
    FROM mv_enhet_punkt p
    JOIN mv_siste_attest_per_enhet m ON m.enhet_id = p.enhet_id AND m.ordning = p.ordning
    LEFT JOIN pr ON pr.attestnummer = m.attestnummer
    LEFT JOIN pe ON pe.attestnummer = m.attestnummer
    WHERE p.bygningsnummer IS NOT NULL AND nullif(btrim(p.adresse), '') IS NOT NULL
),
telling AS (
    SELECT adr_n,
           count(DISTINCT enhet_id) FILTER (WHERE ordning = 'gammel')::int AS antall_enheter_gammel,
           count(DISTINCT enhet_id) FILTER (WHERE ordning = 'ny')::int     AS antall_enheter_ny,
           count(DISTINCT bygningsnummer)::int                              AS antall_bygg
    FROM rader
    GROUP BY adr_n
),
-- Bygget med flest enheter (blant bygg med minst ett punkt).
bygg AS (
    SELECT DISTINCT ON (adr_n) adr_n, bygningsnummer
    FROM (
        SELECT adr_n, bygningsnummer, count(DISTINCT enhet_id) AS n
        FROM rader
        GROUP BY adr_n, bygningsnummer
        HAVING count(lat) > 0
    ) z
    ORDER BY adr_n, n DESC, bygningsnummer
),
-- Punktet flest enheter i det bygget har. Enheter uten punkt (lat NULL) teller ikke her.
punkt AS (
    SELECT DISTINCT ON (z.adr_n) z.adr_n, z.bygningsnummer, z.lat, z.lon
    FROM (
        SELECT r.adr_n, r.bygningsnummer, r.lat, r.lon, count(DISTINCT r.enhet_id) AS n
        FROM rader r
        JOIN bygg b ON b.adr_n = r.adr_n AND b.bygningsnummer = r.bygningsnummer
        WHERE r.lat IS NOT NULL
        GROUP BY r.adr_n, r.bygningsnummer, r.lat, r.lon
    ) z
    ORDER BY z.adr_n, z.n DESC, z.lat, z.lon
),
siste AS (
    SELECT DISTINCT ON (adr_n) adr_n, adresse
    FROM rader
    ORDER BY adr_n, utstedt_tidspunkt DESC, attestnummer DESC
),
siste_post AS (
    SELECT DISTINCT ON (adr_n) adr_n, postnummer, poststed
    FROM rader WHERE postnummer IS NOT NULL
    ORDER BY adr_n, utstedt_tidspunkt DESC, attestnummer DESC
),
samlet AS (
    SELECT
        '0301'::text AS kommunenummer,
        t.adr_n,
        s.adresse,
        sp.postnummer, sp.poststed,
        pk.bygningsnummer, pk.lat, pk.lon,
        t.antall_enheter_gammel, t.antall_enheter_ny, t.antall_bygg,
        -- Siste tall (1-6 siffer) med valgfri bokstav, evt. fulgt av «-14»-slutt som ignoreres.
        regexp_match(s.adresse, '^(.*\S)\s+(\d{1,6})\s*([A-Za-z]?)(?:\s*[-–/]\s*\S+)?$') AS d
    FROM telling t
    JOIN punkt pk USING (adr_n)                          -- bare adresser med kartpunkt
    JOIN siste s USING (adr_n)
    LEFT JOIN siste_post sp USING (adr_n)
)
SELECT
    -- 16 hex-tegn (64 bit) holder for 26k adresser uten kollisjon; unik indeks under fanger det uansett.
    -- Hash av kommune og adresse (ikke bygningsnummer: én linje per adresse).
    left(md5(kommunenummer || '|' || adr_n), 16) AS id,
    adresse,
    postnummer,
    poststed,
    kommunenummer,
    bygningsnummer,
    antall_bygg,
    lat,
    lon,
    antall_enheter_gammel,
    antall_enheter_ny,
    -- Sortering
    coalesce(d[1], adresse)                          AS gatenavn,
    translate(lower(coalesce(d[1], adresse)), 'æøå', '{|}') AS gate_sort,
    d[2]::int                                        AS husnummer,
    lower(coalesce(d[3], ''))                        AS bokstav,
    -- Søk: adresse uten store/små bokstaver og æøå-forskjell (se adresse_sok_fold).
    adresse_sok_fold(adresse)                        AS sok_adresse
FROM samlet;

-- Unik nøkkel: kreves for REFRESH ... CONCURRENTLY, og gir oppslag per id.
CREATE UNIQUE INDEX ux_mv_adresse_sok_id ON mv_adresse_sok (id);
-- Trigramindeks: gir rask «inneholder», «starter med» og likhet (skrivefeil) på hele adressen.
CREATE INDEX ix_mv_adresse_sok_trgm ON mv_adresse_sok USING gin (sok_adresse gin_trgm_ops);
-- Postnummer-søk (fire siffer): eksakt oppslag.
CREATE INDEX ix_mv_adresse_sok_postnummer ON mv_adresse_sok (kommunenummer, postnummer);
ANALYZE mv_adresse_sok;

-- ---------------------------------------------------------------------------------------------
-- 2. adresse_sok_json(q, kommune): funksjonen API-et kaller
-- ---------------------------------------------------------------------------------------------
-- Vanlige treff (forslag = false), i denne rekkefølgen (kontrakten):
--   gruppe 1  adressen starter med q
--   gruppe 2  et ord i adressen starter med q (også «tøyengata 15» midt i teksten)
-- Innen gruppen: gatenavn, husnummer som tall, bokstav. «tøyengata 15» treffer derfor
-- 15, 15A, 15B, 150 ... i den rekkefølgen (15 før 150, fordi nummeret sammenlignes som tall).
-- Fire siffer = postnummer-søk: alle adresser i postnummeret, sortert på gatenavn og nummer.
--
-- Forslag (forslag = true, «Mente du …»): skrivefeiltreff via likhet (pg_trgm). De tas bare med når
-- det er færre enn 10 vanlige treff, kommer etter dem med inntil 5 (aldri mer enn 10 linjer til sammen), og sorteres på likhet (avrundet til én
-- desimal, så nesten like treff faller sammen og alfabetet avgjør). De telles ALDRI i antall_treff
-- og gir aldri avkortet = true: ellers ville «tøyengata 15» (to vanlige treff) meldt om 68 treff
-- fordi skrivefeilstøy ble talt med. Har brukeren skrevet noe som finnes, er forslagene bare støy
-- (og likhetssøket er dyrest), derfor hoppes de over når det er 10 vanlige treff eller mer.
--
-- Feil: ugyldig q eller kommune gir SQLSTATE 22023 med norsk tekst (som enkel_bygg_tile i 10).
-- Minstelengde måles ETTER forenkling (adresse_sok_fold), bare bokstaver og sifre telles: «---»,
-- «a--» og «%%%» er tomme søk som ellers ville truffet nesten alt eller ingenting.
-- LIKE-tegn (% _ \) i q escapes, så de søkes som vanlige tegn.
-- Likhetsterskelen settes i funksjonen så resultatet ikke avhenger av sesjonens innstilling.
-- JIT av: for korte spørringer koster JIT-kompilering mer enn den sparer.
CREATE OR REPLACE FUNCTION adresse_sok_json(q text, kommune text DEFAULT '0301')
RETURNS json
LANGUAGE plpgsql
STABLE
PARALLEL SAFE
SET jit = off
SET pg_trgm.similarity_threshold = 0.3
AS $$
DECLARE
    v_q   text := btrim(q);
    v_f   text;
    v_esc text;
    v_res json;
    v_n   int;
BEGIN
    IF v_q IS NULL OR char_length(v_q) > 100 THEN
        RAISE EXCEPTION 'Søketeksten kan ikke være lengre enn 100 tegn.' USING ERRCODE = '22023';
    END IF;
    v_f := adresse_sok_fold(v_q);
    -- Bare bokstaver og sifre teller; alt annet (tegnsetting, mellomrom, _) fjernes før lengden måles.
    IF char_length(regexp_replace(v_f, '[\W_]', '', 'g')) < 3 THEN
        RAISE EXCEPTION 'Søketeksten må ha minst 3 bokstaver eller sifre.' USING ERRCODE = '22023';
    END IF;
    IF kommune IS NULL OR kommune !~ '^\d{4}$' THEN
        RAISE EXCEPTION 'Kommunenummer må være fire siffer, for eksempel 0301.' USING ERRCODE = '22023';
    END IF;

    IF v_q ~ '^\d{4}$' THEN
        -- Postnummer-søk: alle adresser i postnummeret. Alle er vanlige treff (ingen forslag).
        SELECT json_build_object(
                   'q', v_q, 'kommune', kommune,
                   'treff', coalesce(json_agg(json_build_object(
                       'id', t.id, 'forslag', false, 'adresse', t.adresse,
                       'postnummer', t.postnummer, 'poststed', t.poststed,
                       'kommunenummer', t.kommunenummer, 'bygningsnummer', t.bygningsnummer,
                       'antall_bygg', t.antall_bygg, 'lat', t.lat, 'lon', t.lon,
                       'antall_enheter_gammel', t.antall_enheter_gammel,
                       'antall_enheter_ny', t.antall_enheter_ny) ORDER BY t.rn) FILTER (WHERE t.rn <= 10), '[]'::json),
                   'antall_treff', coalesce(max(t.n), 0),
                   'avkortet', coalesce(max(t.n), 0) > 10)
        INTO v_res
        FROM (
            SELECT a.*, count(*) OVER ()::int AS n,
                   row_number() OVER (ORDER BY a.gate_sort COLLATE "C", a.husnummer NULLS LAST, a.bokstav, a.id) AS rn
            FROM mv_adresse_sok a
            WHERE a.kommunenummer = kommune AND a.postnummer = v_q
        ) t;
        RETURN v_res;
    END IF;

    v_esc := replace(replace(replace(v_f, '\', '\\'), '%', '\%'), '_', '\_');
    -- Antall vanlige treff avgjør om forslag tas med.
    SELECT count(*) INTO v_n FROM mv_adresse_sok a
    WHERE a.kommunenummer = kommune
      AND (a.sok_adresse LIKE v_esc || '%' OR a.sok_adresse LIKE '% ' || v_esc || '%');

    SELECT json_build_object(
               'q', v_q, 'kommune', kommune,
               'treff', coalesce(json_agg(json_build_object(
                   'id', t.id, 'forslag', t.forslag, 'adresse', t.adresse,
                   'postnummer', t.postnummer, 'poststed', t.poststed,
                   'kommunenummer', t.kommunenummer, 'bygningsnummer', t.bygningsnummer,
                   'antall_bygg', t.antall_bygg, 'lat', t.lat, 'lon', t.lon,
                   'antall_enheter_gammel', t.antall_enheter_gammel,
                   'antall_enheter_ny', t.antall_enheter_ny) ORDER BY t.rn) FILTER (WHERE t.rn <= 10 AND (NOT t.forslag OR t.rn <= v_n + 5)), '[]'::json),
               -- Bare vanlige treff telles; forslag er aldri med.
               'antall_treff', v_n,
               'avkortet', v_n > 10)
    INTO v_res
    FROM (
        SELECT g.*,
               row_number() OVER (
                   ORDER BY g.forslag,
                            g.gruppe,
                            CASE WHEN g.forslag THEN round(g.lik::numeric, 1) END DESC NULLS LAST,
                            g.gate_sort COLLATE "C", g.husnummer NULLS LAST, g.bokstav, g.id) AS rn
        FROM (
            SELECT a.*,
                   CASE WHEN a.sok_adresse LIKE v_esc || '%' THEN 1
                        WHEN a.sok_adresse LIKE '% ' || v_esc || '%' THEN 2
                        ELSE 3 END AS gruppe,
                   NOT (a.sok_adresse LIKE v_esc || '%' OR a.sok_adresse LIKE '% ' || v_esc || '%') AS forslag,
                   CASE WHEN v_n < 10 THEN similarity(a.sok_adresse, v_f) END AS lik
            FROM mv_adresse_sok a
            WHERE a.kommunenummer = kommune
              AND (a.sok_adresse LIKE v_esc || '%'
                   OR a.sok_adresse LIKE '% ' || v_esc || '%'
                   OR (v_n < 10 AND a.sok_adresse % v_f))
        ) g
    ) t;
    RETURN v_res;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- 3. refresh_enheter_kart: oppdater alt bak kartet og søket
-- ---------------------------------------------------------------------------------------------
-- Hvorfor redefinert her og ikke endret i 10: 10 kjører før 11, så der finnes ikke mv_adresse_sok ennå.
-- Funksjonen heter det samme som i 08/10, så kommandoen etter import er uendret. mv_adresse_sok må
-- komme sist fordi den bygger på mv_enhet_punkt (og mv_siste_attest_per_enhet, som
-- refresh_bygg_oversikt() oppdaterer først).
-- Kjører du 08 eller 10 på nytt, må 11 kjøres etter dem, ellers er funksjonen stilt tilbake.
CREATE OR REPLACE FUNCTION refresh_enheter_kart()
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
    v_ut text;
    v_n bigint;
    v_b bigint;
    v_a bigint;
BEGIN
    v_ut := refresh_bygg_oversikt();
    REFRESH MATERIALIZED VIEW mv_enhet_punkt;
    REFRESH MATERIALIZED VIEW mv_enhet_punkt_oversikt;
    REFRESH MATERIALIZED VIEW mv_enhet_bygg_punkt;
    REFRESH MATERIALIZED VIEW mv_adresse_sok;
    SELECT count(*) INTO v_n FROM mv_enhet_punkt;
    SELECT count(*) INTO v_b FROM mv_enhet_bygg_punkt;
    SELECT count(*) INTO v_a FROM mv_adresse_sok;
    RETURN v_ut || ', mv_enhet_punkt: ' || v_n || ' rader, mv_enhet_bygg_punkt: ' || v_b
           || ' rader, mv_adresse_sok: ' || v_a || ' rader';
END
$$;
