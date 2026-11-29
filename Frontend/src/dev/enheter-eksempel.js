// TESTDATA etter kontrakten «Enheter i kartet» i docs/api-kontrakt.md.
// Oppdiktede adresser (Eksempelveien). Brukes bare med ?eksempel=enheter
// (eller ?eksempel=enheter-avkortet for å se meldingen om at taket er nådd).
// Aldri en reserve for ekte data.

const CELLE_LAT = 0.0016;
const CELLE_LON = 0.0032;
const KATEGORIER = ['Boligblokker', 'Småhus', 'Kontorbygg', 'Barnehager'];
const FARGER = ['Green', 'LightGreen', 'Yellow', 'Orange', 'Red'];
const KARAKTERER = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
// Kohort-tekstene står ferdige, slik API-et leverer dem fra byggeaar_kohort() i SQL.
// Nettleseren regner ikke ut grenser: hver eksempelrad trekker bare en av tekstene.
const KOHORTER = ['før 1949', '1949–1969', '1970–1986', '1987–1996', '1997–2006', '2007–2016', '2017 og senere'];

// Enkel, fast tilfeldighet slik at samme sted gir samme punkter hver gang.
function hash(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function meterFra(lat, lon, lat2, lon2) {
  const dLat = (lat2 - lat) * 111320;
  const dLon = (lon2 - lon) * 111320 * Math.cos((lat * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
}

function lagEnheter(ordning) {
  const enheter = [];
  const latStart = Math.floor(59.80 / CELLE_LAT);
  const latSlutt = Math.ceil(60.05 / CELLE_LAT);
  const lonStart = Math.floor(10.55 / CELLE_LON);
  const lonSlutt = Math.ceil(11.00 / CELLE_LON);
  const ordningTall = ordning === 'ny' ? 2 : 1;
  const andel = ordning === 'ny' ? 0.22 : 0.7;

  for (let i = latStart; i < latSlutt; i += 1) {
    for (let j = lonStart; j < lonSlutt; j += 1) {
      if (hash(i, j, 1) > andel) continue;
      const lat = (i + 0.15 + hash(i, j, 2) * 0.7) * CELLE_LAT;
      const lon = (j + 0.15 + hash(i, j, 3) * 0.7) * CELLE_LON;
      const kategori = KATEGORIER[Math.floor(hash(i, j, 4) * KATEGORIER.length)];
      const harByggeaar = hash(i, j, 5) > 0.06;
      const byggeaar = harByggeaar ? 1900 + Math.floor(hash(i, j, 6) * 123) : null;
      // Eksempeldata: kohort-teksten trekkes for seg og er ikke utledet av byggeåret. Uten byggeår er den null.
      const kohort = harByggeaar ? KOHORTER[Math.floor(hash(i, j, 14) * KOHORTER.length)] : null;
      const antallSamme = kategori === 'Boligblokker' ? 1 + Math.floor(hash(i, j, 7) * 6) : 1;
      const husnr = 1 + Math.floor(hash(i, j, 8) * 90);

      for (let k = 0; k < antallSamme; k += 1) {
        const seed = i * 7919 + j * 104729 + k * 13;
        // Gammel ordning: bedre karakterer jo nyere bygget er. Ny ordning: litt jevnere.
        const alder = byggeaar === null ? 0.5 : 1 - (byggeaar - 1900) / 123;
        const karakterIndeks = Math.min(6, Math.floor((alder * 0.7 + hash(seed, 9, ordningTall) * 0.5) * 7));
        const energi = hash(seed, 10, ordningTall) > 0.05
          ? Math.round((90 + karakterIndeks * 45 + hash(seed, 11, ordningTall) * 40) * 10) / 10
          : null;
        const maaned = ordning === 'ny' ? 1 + Math.floor(hash(seed, 12, 2) * 10) : 1 + Math.floor(hash(seed, 12, 1) * 12);
        enheter.push({
          id: `eks-${ordning}-${i}-${j}-${k}`,
          lat,
          lon,
          ordning,
          bygningsnummer: String(80000000 + i * 1000 + j + 7),
          adresse: `Eksempelveien ${husnr}${String.fromCharCode(65 + k)}`,
          bygningskategori: kategori,
          byggeaar,
          kohort,
          energikarakter: KARAKTERER[karakterIndeks],
          oppvarmingskarakter: ordning === 'ny' ? null : FARGER[Math.floor(hash(seed, 13, 1) * FARGER.length)],
          energi_kwh_m2: energi,
          utstedelsesdato: `${ordning === 'ny' ? 2026 : 2025}-${String(maaned).padStart(2, '0')}-15`,
          antall_enheter_samme_punkt: antallSamme
        });
      }
    }
  }
  return enheter;
}

// Faste testadresser (oppdiktede husnummer) som lar adressesøket i eksempelmodus finne kjente gatenavn.
// Alle enheter på en adresse har samme adressetekst, slik som i ekte data. Postnummeret brukes bare av
// dev/adresse-sok-eksempel.js; det er ikke et felt i «Enheter i kartet».
export const EKSTRA_ADRESSER = [
  { adresse: 'Tøyengata 15B', postnummer: '0578', lat: 59.9152, lon: 10.7721, bygningsnummer: '80123456', gammel: 12, ny: 2 },
  { adresse: 'Tøyengata 30', postnummer: '0578', lat: 59.9157, lon: 10.7745, bygningsnummer: '80123457', gammel: 6, ny: 0 },
  { adresse: 'Bogstadveien 12', postnummer: '0355', lat: 59.9285, lon: 10.7135, bygningsnummer: '80123458', gammel: 9, ny: 1 },
  { adresse: 'Bogstadveien 34', postnummer: '0355', lat: 59.9301, lon: 10.7117, bygningsnummer: '80123459', gammel: 0, ny: 3 },
  { adresse: 'Sannergata 8', postnummer: '0557', lat: 59.9248, lon: 10.7609, bygningsnummer: '80123460', gammel: 5, ny: 1 },
  { adresse: 'Sannergata 12', postnummer: '0557', lat: 59.9251, lon: 10.7621, bygningsnummer: '80123461', gammel: 4, ny: 0 },
  // Samme adresse i to bygg (gir antall_bygg 2 i søket)
  { adresse: 'Sannergata 12', postnummer: '0557', lat: 59.9252, lon: 10.7623, bygningsnummer: '80123464', gammel: 2, ny: 1 },
  { adresse: 'Frognerveien 10', postnummer: '0257', lat: 59.9170, lon: 10.7090, bygningsnummer: '80123462', gammel: 7, ny: 1 },
  { adresse: 'Frognerveien 22', postnummer: '0257', lat: 59.9174, lon: 10.7061, bygningsnummer: '80123463', gammel: 5, ny: 2 }
];

function lagEkstraEnheter(ordning) {
  const enheter = [];
  EKSTRA_ADRESSER.forEach((a, i) => {
    const antall = ordning === 'ny' ? a.ny : a.gammel;
    for (let k = 0; k < antall; k += 1) {
      const seed = 900000 + i * 101 + k;
      const karakterIndeks = Math.floor(hash(seed, 9, 1) * 7);
      enheter.push({
        id: `eks-${ordning}-adr-${i}-${k}`,
        lat: a.lat,
        lon: a.lon,
        ordning,
        bygningsnummer: a.bygningsnummer,
        adresse: a.adresse,
        bygningskategori: 'Boligblokker',
        byggeaar: 1930 + i * 9,
        kohort: KOHORTER[1 + (i % 3)],
        energikarakter: KARAKTERER[karakterIndeks],
        oppvarmingskarakter: ordning === 'ny' ? null : FARGER[k % FARGER.length],
        energi_kwh_m2: Math.round((90 + karakterIndeks * 45 + hash(seed, 11, 1) * 40) * 10) / 10,
        utstedelsesdato: ordning === 'ny' ? '2026-03-10' : '2025-06-10',
        antall_enheter_samme_punkt: antall
      });
    }
  });
  return enheter;
}

const cache = {};
function enheterFor(ordning) {
  if (!cache[ordning]) cache[ordning] = [...lagEnheter(ordning), ...lagEkstraEnheter(ordning)];
  return cache[ordning];
}

// Alle eksempelenheter i en ordning, med lat/lon, til eksempel-tilene i tiles-eksempel.js.
export function eksempelEnheterRaa(ordning) {
  return enheterFor(ordning);
}

function iSirkel(enheter, lat, lon, radius) {
  return enheter.filter((enhet) => meterFra(lat, lon, enhet.lat, enhet.lon) <= radius);
}

export async function eksempelPunkter({ lat, lon, radius, ordning, avkortet = false }) {
  const treff = iSirkel(enheterFor(ordning), lat, lon, radius);
  const tak = avkortet ? 400 : 50000;
  const synlige = treff.slice(0, tak);
  return {
    type: 'FeatureCollection',
    avkortet: treff.length > tak,
    antall: synlige.length,
    features: synlige.map(({ lat: pLat, lon: pLon, ...egenskaper }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [pLon, pLat] },
      properties: egenskaper
    }))
  };
}

function medianAv(verdier) {
  if (verdier.length === 0) return null;
  const sortert = [...verdier].sort((a, b) => a - b);
  const midt = Math.floor(sortert.length / 2);
  const verdi = sortert.length % 2 ? sortert[midt] : (sortert[midt - 1] + sortert[midt]) / 2;
  return Math.round(verdi * 10) / 10;
}

function raderFor(ordning, lat, lon, radius) {
  const enheter = iSirkel(enheterFor(ordning), lat, lon, radius);
  const karakterfordeling = Object.fromEntries(KARAKTERER.map((k) => [k, 0]));
  const kohortfordeling = Object.fromEntries([...KOHORTER, 'ukjent'].map((k) => [k, 0]));
  const oppvarming = ordning === 'ny' ? null : {};
  const byggeaar = [];
  const energi = [];
  const bygg = new Set();

  enheter.forEach((enhet) => {
    karakterfordeling[enhet.energikarakter] += 1;
    kohortfordeling[enhet.kohort || 'ukjent'] += 1;
    if (oppvarming && enhet.oppvarmingskarakter) {
      oppvarming[enhet.oppvarmingskarakter] = (oppvarming[enhet.oppvarmingskarakter] || 0) + 1;
    }
    if (enhet.byggeaar !== null) byggeaar.push(enhet.byggeaar);
    if (enhet.energi_kwh_m2 !== null) energi.push(enhet.energi_kwh_m2);
    bygg.add(enhet.bygningsnummer);
  });

  return {
    ordning,
    periode: ordning === 'ny' ? 'attester utstedt fra 2026' : 'attester utstedt i 2025',
    antall_enheter: enheter.length,
    antall_attester: Math.round(enheter.length * 1.4),
    antall_bygg: bygg.size,
    enheter_uten_kartpunkt: ordning === 'ny' ? 0 : 37,
    karakterfordeling,
    oppvarmingsfordeling: oppvarming,
    median_kwh_m2: medianAv(energi),
    gjennomsnitt_kwh_m2: energi.length
      ? Math.round((energi.reduce((sum, v) => sum + v, 0) / energi.length) * 10) / 10
      : null,
    gjennomsnitt_byggeaar: byggeaar.length
      ? Math.round(byggeaar.reduce((sum, v) => sum + v, 0) / byggeaar.length)
      : null,
    kohortfordeling
  };
}

export async function eksempelStatistikk({ lat, lon, radius }) {
  return {
    omrade: { lat, lon, radius_m: Math.round(radius) },
    ordninger: [raderFor('gammel', lat, lon, radius), raderFor('ny', lat, lon, radius)]
  };
}
