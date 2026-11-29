import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useStore } from '../store/useStore.js';
import { fetchAdresseSok } from '../services/api.js';
import { normaliserSok, sokBydeler } from '../utils/osloBydeler.js';
import '../styles/searchbar.css';

const MIN_TEGN = 3;
const PAUSE_MS = 250;

// «OSLO» fra Enova vises som «Oslo».
function poststedTekst(poststed) {
  if (!poststed) return '';
  return poststed.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, skille, bokstav) => skille + bokstav.toUpperCase());
}

function enhetTekst(antall) {
  return `${antall} ${antall === 1 ? 'enhet' : 'enheter'}`;
}

// Én linje om antall enheter i ordningen kartet viser nå. Tallene er enheter (ikke bygg eller attester).
function byggTekst(treff) {
  return treff.antall_bygg > 1 ? `${treff.antall_bygg} bygg` : '';
}

function antallTekst(treff, ordning) {
  const aktiv = ordning === 'ny' ? treff.antall_enheter_ny : treff.antall_enheter_gammel;
  const annen = ordning === 'ny' ? treff.antall_enheter_gammel : treff.antall_enheter_ny;
  const aktivNavn = ordning === 'ny' ? 'ny' : 'gammel';
  const annenNavn = ordning === 'ny' ? 'gammel' : 'ny';
  if (aktiv > 0) return `${enhetTekst(aktiv)} (${aktivNavn} ordning)`;
  if (annen > 0) return `Ingen enheter i ${aktivNavn} ordning – ${enhetTekst(annen)} i ${annenNavn} ordning`;
  return 'Ingen enheter registrert';
}

function SearchBar({ ordning, onAdresseSelect, onBydelSelect }) {
  const searchQuery = useStore((state) => state.searchQuery);
  const setSearchQuery = useStore((state) => state.setSearchQuery);
  const [open, setOpen] = useState(false);
  // Markert rad i listen (piltaster); -1 = ingen markering.
  const [aktivIndeks, setAktivIndeks] = useState(-1);
  const listeId = useId();
  // status: 'ledig' | 'soker' | 'ferdig' | 'feil'
  const [sok, setSok] = useState({ status: 'ledig', data: null });
  const wrapperRef = useRef(null);
  // Teksten som ble satt av et valg i listen; den skal ikke utløse et nytt søk.
  const valgtTekstRef = useRef(null);

  useEffect(() => {
    function handleWindowClick(event) {
      if (!wrapperRef.current?.contains(event.target)) setOpen(false);
    }

    window.addEventListener('mousedown', handleWindowClick);
    return () => window.removeEventListener('mousedown', handleWindowClick);
  }, []);

  const q = searchQuery.trim();

  // Spør API-et først fra 3 tegn, etter en kort pause, og avbryter forrige forespørsel.
  useEffect(() => {
    if (q.length < MIN_TEGN || q === valgtTekstRef.current) {
      setSok({ status: 'ledig', data: null });
      return undefined;
    }
    setSok({ status: 'soker', data: null });
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await fetchAdresseSok(q, { signal: controller.signal });
        if (!controller.signal.aborted) setSok({ status: 'ferdig', data });
      } catch (error) {
        if (error?.name === 'AbortError' || error?.code === 'ERR_CANCELED' || controller.signal.aborted) return;
        setSok({ status: 'feil', data: null });
      }
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  const bydeler = useMemo(() => sokBydeler(q), [q]);
  const adresser = sok.status === 'ferdig' ? sok.data?.treff || [] : [];
  const vanlige = adresser.filter((treff) => !treff.forslag);
  const forslag = adresser.filter((treff) => treff.forslag);
  // Meldingen om flere treff gjelder bare vanlige treff (antall_treff teller ikke forslag).
  const avkortet = sok.status === 'ferdig' && Boolean(sok.data?.avkortet);

  // Bydeler står først bare når teksten passer starten av et bydelsnavn og ingen vanlige adresser
  // starter med teksten (f.eks. «gam» gir Gamle Oslo først). Ellers står adressene først («fro» gir Frognerveien først).
  const normQ = normaliserSok(q);
  const bydelStarter = bydeler.some((bydel) => normaliserSok(bydel.name).startsWith(normQ));
  const adresseStarter = vanlige.some((treff) => normaliserSok(treff.adresse).startsWith(normQ));
  const bydelerForst = bydelStarter && !adresseStarter;

  // Radene i samme rekkefølge som de vises. Piltaster og Enter bruker `alle`.
  const bydelRader = bydeler.map((bydel) => ({ type: 'bydel', key: `bydel-${bydel.id}`, bydel }));
  const adresseRader = vanlige.map((treff) => ({ type: 'adresse', key: `adresse-${treff.id}`, treff }));
  const forslagRader = forslag.map((treff) => ({ type: 'adresse', key: `forslag-${treff.id}`, treff }));
  const forsteRader = bydelerForst ? [...bydelRader, ...adresseRader] : [...adresseRader, ...bydelRader];
  const alle = [...forsteRader, ...forslagRader];

  // Markeringen nullstilles når søket eller svaret endres.
  useEffect(() => {
    setAktivIndeks(-1);
  }, [q, sok]);

  useEffect(() => {
    if (aktivIndeks < 0) return;
    document.getElementById(`${listeId}-${aktivIndeks}`)?.scrollIntoView({ block: 'nearest' });
  }, [aktivIndeks, listeId]);

  const velgBydel = (bydel) => {
    valgtTekstRef.current = bydel.name;
    setSearchQuery(bydel.name);
    onBydelSelect(bydel);
    setOpen(false);
  };
  const velgAdresse = (treff) => {
    valgtTekstRef.current = treff.adresse;
    setSearchQuery(treff.adresse);
    onAdresseSelect(treff);
    setOpen(false);
  };
  const velgRad = (rad) => (rad.type === 'bydel' ? velgBydel(rad.bydel) : velgAdresse(rad.treff));

  const handleKeyDown = (event) => {
    const antall = alle.length;
    if (event.key === 'Escape') {
      setOpen(false);
      setAktivIndeks(-1);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!q || antall === 0) return;
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const steg = event.key === 'ArrowDown' ? 1 : -1;
      setAktivIndeks((naa) => (naa < 0 ? (steg > 0 ? 0 : antall - 1) : (naa + steg + antall) % antall));
    } else if (event.key === 'Enter') {
      if (!open || antall === 0) return;
      event.preventDefault();
      velgRad(alle[aktivIndeks >= 0 ? aktivIndeks : 0]);
    }
  };

  const harRader = alle.length > 0;
  let melding = '';
  if (q.length < MIN_TEGN) {
    if (bydeler.length === 0) melding = `Skriv minst ${MIN_TEGN} tegn for å søke på adresse eller postnummer.`;
  } else if (sok.status === 'soker') {
    melding = 'Søker …';
  } else if (sok.status === 'feil') {
    melding = 'Kunne ikke søke akkurat nå. Prøv igjen om litt.';
  } else if (sok.status === 'ferdig' && !harRader) {
    melding = 'Fant ingen adresser som passer.';
  }

  const visRad = (rad) => {
    const i = alle.indexOf(rad);
    const erBydel = rad.type === 'bydel';
    const treff = rad.treff;
    const sted = erBydel ? '' : [treff.postnummer, poststedTekst(treff.poststed)].filter(Boolean).join(' ');
    return (
      <div
        key={rad.key}
        id={`${listeId}-${i}`}
        role="option"
        aria-selected={i === aktivIndeks}
        className={`suggestion-item${i === aktivIndeks ? ' is-active' : ''}`}
        // Hindrer at fokus forlater søkefeltet når man klikker i listen.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => velgRad(rad)}
      >
        <span className="suggestion-dot" />
        <span className="suggestion-copy">
          <strong>{erBydel ? rad.bydel.name : treff.adresse}</strong>
          <small>{erBydel ? 'Bydel i Oslo' : [sted, antallTekst(treff, ordning), byggTekst(treff)].filter(Boolean).join(' · ')}</small>
        </span>
      </div>
    );
  };

  const panelApent = open && Boolean(q);
  // Samme tekst som de synlige meldingene, i en region som alltid finnes, så skjermleseren leser den opp.
  const livetekst = !panelApent
    ? ''
    : [
        harRader && sok.status === 'soker' ? 'Søker …' : !harRader ? melding : '',
        harRader && sok.status === 'feil' ? melding : '',
        avkortet ? `Det er flere treff (${sok.data.antall_treff} adresser). Skriv mer av adressen for å begrense søket.` : '',
        forslagRader.length > 0 ? 'Mente du: forslag står nederst i listen.' : ''
      ].filter(Boolean).join(' ');

  return (
    <div className="search-layout">
      <div className="search-left">
        <div className="search-wrapper" ref={wrapperRef}>
          <div className="search-shell">
            <Search className="search-input-icon" aria-hidden="true" strokeWidth={2.2} />
            <input
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={panelApent}
              aria-controls={listeId}
              aria-activedescendant={panelApent && aktivIndeks >= 0 ? `${listeId}-${aktivIndeks}` : undefined}
              autoComplete="off"
              aria-label="Søk etter adresse, postnummer eller bydel"
              value={searchQuery}
              onChange={(event) => {
                valgtTekstRef.current = null;
                setSearchQuery(event.target.value);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onKeyDown={handleKeyDown}
              placeholder="Søk på adresse, postnummer eller bydel"
            />
            {searchQuery && (
              <button type="button" className="inline-ghost search-clear-button" aria-label="Tøm søket" onClick={() => {
                valgtTekstRef.current = null;
                setSearchQuery('');
                setOpen(false);
              }}>
                <X aria-hidden="true" strokeWidth={2.2} />
              </button>
            )}
          </div>

          <div className="sr-only" role="status" aria-live="polite">{livetekst}</div>
          {panelApent && (
            <div className="suggestions-panel" id={listeId} role="listbox" aria-label="Søkeforslag">
              {forsteRader.map(visRad)}
              {forslagRader.length > 0 && (
                <div role="group" aria-labelledby={`${listeId}-forslag`}>
                  <div className="suggestions-heading" id={`${listeId}-forslag`}>Mente du …?</div>
                  {forslagRader.map(visRad)}
                </div>
              )}
              {avkortet && (
                <div className="suggestions-empty suggestions-note" aria-hidden="true">
                  Det er flere treff ({sok.data.antall_treff} adresser). Skriv mer av adressen for å begrense søket.
                </div>
              )}
              {!harRader && melding && <div className="suggestions-empty" aria-hidden="true">{melding}</div>}
              {harRader && sok.status === 'soker' && <div className="suggestions-empty suggestions-note" aria-hidden="true">Søker …</div>}
              {harRader && sok.status === 'feil' && <div className="suggestions-empty suggestions-note" aria-hidden="true">{melding}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SearchBar;
