import { useState } from 'react';
import { searchAddress } from '../../api/geocoder.js';
import { normaliseLotNumber } from '../../api/cadastre.js';
import Spinner from '../Spinner.jsx';

function SearchIcon() {
  return (
    <svg className="search-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <line x1="15" y1="15" x2="21" y2="21" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

/*
 * One search box, as in the wireframe: a lot number (e.g. "4 019 828", "4019828", "PC-03196")
 * searches the cadastre; anything else searches civic addresses.
 */
export default function PropertySearch({ onAddressSelect, onLotSearch, lotLoading }) {
  const [query, setQuery] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    const text = query.trim();
    if (!text) return;
    setError(null);
    setCandidates([]);

    const lotNumber = normaliseLotNumber(text);
    if (lotNumber) {
      setQuery(lotNumber);
      onLotSearch(lotNumber);
      return;
    }

    setLoading(true);
    try {
      const results = await searchAddress(text);
      if (results.length === 0) setError(`No address found for "${text}".`);
      setCandidates(results);
    } catch (err) {
      console.error(err);
      setError(`Address search failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  function choose(candidate) {
    setCandidates([]);
    setQuery(candidate.label);
    onAddressSelect(candidate);
  }

  return (
    <div className="property-search">
      <form className="search-box" onSubmit={handleSubmit} role="search">
        <button type="submit" className="search-submit" aria-label="Search" disabled={loading || lotLoading}>
          <SearchIcon />
        </button>
        <input
          type="search"
          placeholder="Civic address or lot number"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Civic address or cadastral lot number"
        />
      </form>
      <p className="search-help">Or click a field on the map.</p>

      {loading && <Spinner label="Searching addresses…" />}
      {error && <p className="field-error">{error}</p>}
      {candidates.length > 0 && (
        <>
          <p className="result-count">
            {candidates.length} address{candidates.length > 1 ? 'es' : ''} found – choose one
          </p>
          <ul className="address-list">
            {candidates.map((c, i) => (
              <li key={`${c.lat},${c.lng},${i}`}>
                <button type="button" onClick={() => choose(c)}>
                  {c.label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
