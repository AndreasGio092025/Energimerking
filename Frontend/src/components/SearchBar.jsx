import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useStore } from '../store/useStore.js';
import { fetchAdresseSok } from '../services/api.js';
import { sokBydeler } from '../utils/osloBydeler.js';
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
        if (error?.name === 'AbortError' || controller.signal.aborted) return;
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
  const avkortet = sok.status === 'ferdig' && Boolean(sok.data?.avkortet);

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

  const harRader = bydeler.length > 0 || adresser.length > 0;
  let melding = '';
  if (q.length < MIN_TEGN) {
    if (bydeler.length === 0) melding = `Skriv minst ${MIN_TEGN} tegn for å søke på adresse eller postnummer.`;
  } else if (sok.status === 'soker') {
    melding = 'Søker …';
  } else if (sok.status === 'feil') {
    melding = 'Kunne ikke søke akkurat nå. Prøv igjen om litt.';
  } else if (sok.status === 'ferdig' && adresser.length === 0 && bydeler.length === 0) {
    melding = 'Fant ingen adresser som passer.';
  }

  return (
    <div className="search-layout">
      <div className="search-left">
        <div className="search-wrapper" ref={wrapperRef}>
          <div className="search-shell">
            <Search className="search-input-icon" aria-hidden="true" strokeWidth={2.2} />
            <input
              type="text"
              aria-label="Søk etter adresse, postnummer eller bydel"
              value={searchQuery}
              onChange={(event) => {
                valgtTekstRef.current = null;
                setSearchQuery(event.target.value);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setOpen(false);
                  event.currentTarget.blur();
                }

                if (event.key === 'Enter') {
                  if (bydeler.length > 0) velgBydel(bydeler[0]);
                  else if (adresser.length > 0) velgAdresse(adresser[0]);
                }
              }}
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

          {open && q && (
            <div className="suggestions-panel" role="listbox" aria-label="Søkeforslag">
              {bydeler.map((bydel) => (
                <button key={bydel.id} type="button" className="suggestion-item" role="option" onClick={() => velgBydel(bydel)}>
                  <span className="suggestion-dot" />
                  <span className="suggestion-copy">
                    <strong>{bydel.name}</strong>
                    <small>Bydel i Oslo</small>
                  </span>
                </button>
              ))}
              {adresser.map((treff) => {
                const sted = [treff.postnummer, poststedTekst(treff.poststed)].filter(Boolean).join(' ');
                return (
                  <button key={treff.id} type="button" className="suggestion-item" role="option" onClick={() => velgAdresse(treff)}>
                    <span className="suggestion-dot" />
                    <span className="suggestion-copy">
                      <strong>{treff.adresse}</strong>
                      <small>{[sted, antallTekst(treff, ordning)].filter(Boolean).join(' · ')}</small>
                    </span>
                  </button>
                );
              })}
              {avkortet && (
                <div className="suggestions-empty suggestions-note">
                  Det er flere treff ({sok.data.antall_treff} adresser). Skriv mer av adressen for å begrense søket.
                </div>
              )}
              {!harRader && melding && <div className="suggestions-empty" role="status">{melding}</div>}
              {harRader && sok.status === 'soker' && <div className="suggestions-empty suggestions-note" role="status">Søker …</div>}
              {harRader && sok.status === 'feil' && <div className="suggestions-empty suggestions-note" role="status">{melding}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SearchBar;
