// TESTDATA etter kontrakten «Adressesøk» i docs/api-kontrakt.md.
// Bygget av de samme oppdiktede eksempelenhetene som kartet bruker (?eksempel=enheter), så en adresse
// som velges i søket har enheter i kartet. Aldri en reserve for ekte data.

import { eksempelEnheterRaa, EKSTRA_ADRESSER } from './enheter-eksempel.js';

const MAKS_TREFF = 10;
let adresser = null;

function normaliser(tekst) {
  return String(tekst).toLowerCase().trim();
}

function bygAdresser() {
  const grupper = new Map();
  ['gammel', 'ny'].forEach((ordning) => {
    eksempelEnheterRaa(ordning).forEach((enhet) => {
      const nokkel = `${enhet.bygningsnummer}|${enhet.adresse}`;
      if (!grupper.has(nokkel)) {
        const ekstra = EKSTRA_ADRESSER.find((a) => a.adresse === enhet.adresse);
        const postnummer = ekstra
          ? ekstra.postnummer
          : String(150 + (Number(enhet.bygningsnummer) % 700)).padStart(4, '0');
        grupper.set(nokkel, {
          id: nokkel,
          adresse: enhet.adresse,
          postnummer,
          poststed: 'OSLO',
          kommunenummer: '0301',
          bygningsnummer: enhet.bygningsnummer,
          lat: enhet.lat,
          lon: enhet.lon,
          antall_enheter_gammel: 0,
          antall_enheter_ny: 0
        });
      }
      grupper.get(nokkel)[ordning === 'ny' ? 'antall_enheter_ny' : 'antall_enheter_gammel'] += 1;
    });
  });
  return Array.from(grupper.values());
}

function rang(treff, q) {
  const adresse = normaliser(treff.adresse);
  if (adresse.startsWith(q)) return 0;
  if (adresse.split(/\s+/).some((ord) => ord.startsWith(q))) return 1;
  return 2;
}

export async function eksempelAdresseSok(sokTekst) {
  if (!adresser) adresser = bygAdresser();
  const q = normaliser(sokTekst);
  const alle = adresser
    .filter((treff) => normaliser(treff.adresse).includes(q) || (treff.postnummer || '').startsWith(q))
    .sort((a, b) => rang(a, q) - rang(b, q) || a.adresse.localeCompare(b.adresse, 'nb', { numeric: true }));
  return {
    q: sokTekst.trim(),
    kommune: '0301',
    treff: alle.slice(0, MAKS_TREFF),
    antall_treff: alle.length,
    avkortet: alle.length > MAKS_TREFF
  };
}
