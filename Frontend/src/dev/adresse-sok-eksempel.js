// TESTDATA etter kontrakten «Adressesøk» i docs/api-kontrakt.md.
// Bygget av de samme oppdiktede eksempelenhetene som kartet bruker (?eksempel=enheter), så en adresse
// som velges i søket har enheter i kartet. Aldri en reserve for ekte data.

import { eksempelEnheterRaa, EKSTRA_ADRESSER } from './enheter-eksempel.js';

const MAKS_TREFF = 10;
const MAKS_FORSLAG = 5;
let adresser = null;

function normaliser(tekst) {
  return String(tekst).toLowerCase().trim();
}

// Én linje per adresse (som i kontrakten): enhetene summeres over alle bygg på adressen.
function bygAdresser() {
  const grupper = new Map();
  ['gammel', 'ny'].forEach((ordning) => {
    eksempelEnheterRaa(ordning).forEach((enhet) => {
      const nokkel = enhet.adresse;
      if (!grupper.has(nokkel)) {
        const ekstra = EKSTRA_ADRESSER.find((a) => a.adresse === enhet.adresse);
        const postnummer = ekstra
          ? ekstra.postnummer
          : String(150 + (Number(enhet.bygningsnummer) % 700)).padStart(4, '0');
        grupper.set(nokkel, {
          id: nokkel,
          forslag: false,
          adresse: enhet.adresse,
          postnummer,
          poststed: 'OSLO',
          kommunenummer: '0301',
          bygningsnummer: enhet.bygningsnummer,
          antall_bygg: 0,
          bygg: new Set(),
          lat: enhet.lat,
          lon: enhet.lon,
          antall_enheter_gammel: 0,
          antall_enheter_ny: 0
        });
      }
      const gruppe = grupper.get(nokkel);
      gruppe.bygg.add(enhet.bygningsnummer);
      gruppe.antall_bygg = gruppe.bygg.size;
      gruppe[ordning === 'ny' ? 'antall_enheter_ny' : 'antall_enheter_gammel'] += 1;
    });
  });
  return Array.from(grupper.values()).map(({ bygg, ...resten }) => resten);
}

function rang(treff, q) {
  const adresse = normaliser(treff.adresse);
  if (adresse.startsWith(q)) return 0;
  if (adresse.split(/\s+/).some((ord) => ord.startsWith(q))) return 1;
  return 2;
}

// Enkel redigeringsavstand, bare til testdata (backend bruker likhet på tegnrekker).
function avstand(a, b) {
  const rad = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let forrige = rad[0];
    rad[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const diagonal = forrige;
      forrige = rad[j];
      rad[j] = Math.min(rad[j] + 1, rad[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return rad[b.length];
}

export async function eksempelAdresseSok(sokTekst) {
  if (!adresser) adresser = bygAdresser();
  const q = normaliser(sokTekst);
  const vanlige = adresser
    .filter((treff) => normaliser(treff.adresse).includes(q) || (treff.postnummer || '').startsWith(q))
    .sort((a, b) => rang(a, q) - rang(b, q) || a.adresse.localeCompare(b.adresse, 'nb', { numeric: true }));
  const vist = vanlige.slice(0, MAKS_TREFF);
  // Skrivefeiltreff fyller opp listen når det er færre enn 10 vanlige treff. De telles ikke i antall_treff.
  const forslag = vist.length < MAKS_TREFF
    ? adresser
        .filter((treff) => !vanlige.includes(treff))
        .map((treff) => ({ treff, d: avstand(q, normaliser(treff.adresse).slice(0, q.length)) }))
        .filter((item) => item.d <= 2)
        .sort((a, b) => a.d - b.d || a.treff.adresse.localeCompare(b.treff.adresse, 'nb', { numeric: true }))
        .slice(0, Math.min(MAKS_FORSLAG, MAKS_TREFF - vist.length))
        .map((item) => ({ ...item.treff, forslag: true }))
    : [];
  return {
    q: sokTekst.trim(),
    kommune: '0301',
    treff: [...vist, ...forslag],
    antall_treff: vanlige.length,
    avkortet: vanlige.length > MAKS_TREFF
  };
}
