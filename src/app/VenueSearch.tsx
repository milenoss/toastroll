import { useEffect, useState, type ReactNode } from 'react';

type Geo = { name: string; admin1?: string; country?: string; timezone?: string; latitude?: number; longitude?: number };
export type VenuePick = { venue: string; tz?: string; lat: number | null; lon: number | null; picked: boolean };
const lbl = (g: Geo) => [g.name, g.admin1, g.country].filter(Boolean).join(', ');

export function VenueSearch({ id, label, placeholder, value, onChange, error, children }: { children?: ReactNode; id: string; label: ReactNode; placeholder?: string; value: string; onChange(v: VenuePick): void; error?: string }) {
  const [hits, setHits] = useState<Geo[]>([]);
  const [hitsQ, setHitsQ] = useState('');
  const [picked, setPicked] = useState(value); // the saved/picked text is not searched again
  const [near, setNear] = useState(false); // hits are for the town in the typed name, so keep the typed name

  // Venue search: 300 ms debounce, stale responses ignored, failures silent (free text still works).
  // A hotel name the town search doesn't know ("Hotel Tugu Lombok") retries with its last words ("Lombok").
  useEffect(() => {
    const q = value.trim();
    if (q.length < 2 || q === picked.trim()) { setHits([]); return; }
    let stale = false;
    const t = setTimeout(async () => {
      const words = q.split(/\s+/);
      for (let i = 0; i < Math.min(words.length, 4) && !stale; i++) {
        const name = words.slice(i).join(' ');
        if (i && name.length < 3) break;
        try {
          const d = await fetch('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(name) + '&count=5&language=en&format=json').then(r => r.json() as Promise<{ results?: Geo[] }>);
          const res = Array.isArray(d.results) ? d.results : [];
          if (res.length || i === Math.min(words.length, 4) - 1) { if (!stale) { setHits(res); setHitsQ(q); setNear(i > 0); } return; }
        } catch { if (!stale) setHits([]); return; }
      }
      if (!stale) setHits([]);
    }, 300);
    return () => { stale = true; clearTimeout(t); };
  }, [value, picked]);

  const pick = (g: Geo) => {
    const venue = (near ? `${value.trim()}, ${g.country ?? g.name}` : lbl(g)).slice(0, 80);
    setPicked(venue); setHits([]);
    onChange({ venue, tz: g.timezone, lat: typeof g.latitude === 'number' ? g.latitude : null, lon: typeof g.longitude === 'number' ? g.longitude : null, picked: true });
  };

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} maxLength={80} autoComplete="off" placeholder={placeholder} value={value}
        aria-invalid={!!error} aria-describedby={error ? id + '-err' : undefined}
        onKeyDown={e => { if (e.key === 'Enter' && hits.length) { e.preventDefault(); if (hitsQ === value.trim()) pick(hits[0]); } }}
        onChange={e => { setPicked(''); onChange({ venue: e.target.value, lat: null, lon: null, picked: false }); }} />
      {error && <span className="err" id={id + '-err'}>{error}</span>}
      {hits.length > 0 && <ul className="geo" aria-label="Suggestions">{hits.map((g, i) => (
        <li key={i}><button type="button" onClick={() => pick(g)}>{near ? `${value.trim()} · in ${lbl(g)}` : lbl(g)}</button></li>
      ))}</ul>}
      {children}
    </div>
  );
}
