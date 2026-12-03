import { useState } from 'react';
import { createPortal } from 'react-dom';
import { printSheet } from './ui';

// Sample wedding day schedules for /wedding-day-timeline-template (US) and /wedding-order-of-the-day (UK).
// They're planning examples, not data: every couple's venue, travel and light change the times.
export type Row = [time: string, what: string, note?: string];
export type Sample = { id: string; name: string; rows: Row[] };

export const US_SAMPLES: Sample[] = [
  { id: '1pm', name: '1pm ceremony', rows: [
    ['9:00 am', 'Hair and makeup begin', 'Ask your stylist for their order and finish time'],
    ['11:30 am', 'Photographer arrives', 'Details, dress and getting ready'],
    ['12:00 pm', 'First look and couple portraits', 'Optional; frees up cocktail hour'],
    ['12:30 pm', 'Guests arrive', 'Prelude music'],
    ['1:00 pm', 'Ceremony'],
    ['1:30 pm', 'Cocktail hour and family photos'],
    ['2:30 pm', 'Guests seated, grand entrance', 'Entrance song'],
    ['2:45 pm', 'Lunch served', 'Toasts between courses'],
    ['4:00 pm', 'First dance and cake cutting'],
    ['4:15 pm', 'Dancing'],
    ['6:00 pm', 'Send-off'],
  ] },
  { id: '3pm', name: '3pm ceremony', rows: [
    ['10:30 am', 'Hair and makeup begin'],
    ['1:00 pm', 'Photographer arrives', 'Details and getting ready'],
    ['1:45 pm', 'First look and wedding party photos'],
    ['2:30 pm', 'Guests arrive'],
    ['3:00 pm', 'Ceremony'],
    ['3:30 pm', 'Cocktail hour and family photos'],
    ['4:30 pm', 'Grand entrance and dinner'],
    ['5:15 pm', 'Toasts'],
    ['6:00 pm', 'First dance and parent dances'],
    ['6:15 pm', 'Dancing'],
    ['7:30 pm', 'Cake cutting'],
    ['9:00 pm', 'Last dance and send-off'],
  ] },
  { id: '4pm', name: '4pm ceremony', rows: [
    ['11:30 am', 'Hair and makeup begin'],
    ['2:00 pm', 'Photographer arrives'],
    ['2:45 pm', 'First look and portraits'],
    ['3:30 pm', 'Guests arrive'],
    ['4:00 pm', 'Ceremony'],
    ['4:30 pm', 'Cocktail hour and family photos'],
    ['5:30 pm', 'Grand entrance and dinner'],
    ['6:15 pm', 'Toasts'],
    ['7:00 pm', 'First dance'],
    ['7:15 pm', 'Dancing'],
    ['8:30 pm', 'Cake cutting'],
    ['10:00 pm', 'Last dance and send-off'],
  ] },
  { id: 'sunset', name: 'Sunset ceremony (sunset at 7:30 pm)', rows: [
    ['1:30 pm', 'Hair and makeup begin'],
    ['4:00 pm', 'Photographer arrives'],
    ['5:00 pm', 'First look and wedding party photos', 'In soft afternoon light'],
    ['6:15 pm', 'Guests arrive'],
    ['6:45 pm', 'Ceremony', 'Ends as the light turns golden'],
    ['7:15 pm', 'Cocktail hour', 'Couple portraits at golden hour, 7:15 to 7:35'],
    ['8:15 pm', 'Grand entrance and dinner'],
    ['8:45 pm', 'Toasts'],
    ['9:30 pm', 'First dance'],
    ['9:45 pm', 'Dancing'],
    ['11:30 pm', 'Send-off'],
  ] },
];

export const UK_SAMPLES: Sample[] = [
  { id: 'civil', name: '1pm civil ceremony', rows: [
    ['12:30', 'Guests arrive', 'Ushers hand out the order of service'],
    ['13:00', 'Ceremony', 'Civil ceremonies are often 20 to 30 minutes'],
    ['13:30', 'Drinks reception and canapés', 'Group photos and couple portraits'],
    ['15:30', 'Guests called to the wedding breakfast'],
    ['15:45', 'Wedding breakfast'],
    ['17:30', 'Speeches'],
    ['18:15', 'Break while the room is turned around', 'Guests to the bar or garden'],
    ['19:30', 'Evening guests arrive'],
    ['20:00', 'Cake cutting and first dance'],
    ['21:00', 'Evening food'],
    ['23:45', 'Last song', 'Carriages at midnight'],
  ] },
  { id: 'church', name: '2pm church wedding', rows: [
    ['13:30', 'Guests arrive at church'],
    ['14:00', 'Ceremony', 'Allow 45 to 60 minutes'],
    ['15:00', 'Confetti and travel to the reception'],
    ['15:30', 'Drinks reception', 'Group photos'],
    ['17:00', 'Wedding breakfast'],
    ['18:45', 'Speeches'],
    ['19:30', 'Evening guests arrive'],
    ['20:00', 'Cake cutting and first dance'],
    ['21:00', 'Evening food'],
    ['00:00', 'Carriages'],
  ] },
];

export function SampleList({ sample }: { sample: Sample }) {
  return <ul>{sample.rows.map(([t, what, note]) => <li key={t + what}><b>{t} · {what}</b>{note ? ` · ${note}` : ''}</li>)}</ul>;
}

// Client-only: pick a sample, print it through the rundown print layout with blank rows to add your own.
export function PrintTimeline({ samples, paper, title }: { samples: Sample[]; paper: 'A4' | 'letter'; title: string }) {
  const [id, setId] = useState(samples[0].id);
  const s = samples.find(x => x.id === id) ?? samples[0];
  return (
    <div className="tl-print">
      <div className="field"><label htmlFor="tl-pick">Sample to print</label>
        <select id="tl-pick" value={id} onChange={e => setId(e.target.value)}>{samples.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
      <button type="button" className="btn" onClick={() => printSheet('rundown', paper)}>Print on {paper === 'A4' ? 'A4' : 'Letter'}</button>
      {createPortal(<div className="print-rundown" aria-hidden="true">
        <h1>{title}</h1>
        <h2>{s.name}</h2>
        <table><thead><tr><th>Time</th><th>What</th><th>Notes</th></tr></thead>
          <tbody>
            {s.rows.map(([t, what, note]) => <tr key={t + what}><td>{t}</td><td>{what}</td><td>{note ?? ''}</td></tr>)}
            {[0, 1, 2, 3].map(i => <tr key={'b' + i} className="tl-blank"><td /><td /><td /></tr>)}
          </tbody></table>
      </div>, document.body)}
    </div>
  );
}
