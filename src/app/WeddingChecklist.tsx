import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, printSheet, defaultPaper, PaperSeg, type Paper } from './ui';

// /guides/wedding-checklist. Items render in the prerender, so the whole list
// is crawlable; ticks live in localStorage under a versioned key, keyed by stable ids. Never rename an id: add new ones.
export type Item = [id: string, task: string, link?: [to: string, label: string]];
export type Group = [id: string, when: string, items: Item[]];
export const KEY = 'toastroll.checklist.v1';

export const GROUPS: Group[] = [
  ['m12', '12 months or more before', [
    ['budget', 'Agree on a total budget and who is contributing what.', ['/new', 'Free budget planner']],
    ['guests-rough', 'Write a rough guest list, so you know how big a venue you need.'],
    ['date', 'Choose a season or a few possible dates.'],
    ['venue', 'Visit venues and book one. Ask what’s included, the finish time and any noise limits.'],
    ['officiant', 'Book your ceremony: registrar, celebrant, or religious officiant.'],
    ['photographer', 'Book the photographer and, if you want one, a videographer. The good ones book up early.'],
    ['insurance', 'Look into wedding insurance, especially for deposits.'],
    ['website', 'Set up a wedding website or a shared document for guests’ questions.'],
  ]],
  ['m9', '9 months before', [
    ['save-date', 'Send save the dates, especially to guests who need to travel.'],
    ['caterer', 'Book catering, if your venue doesn’t provide it, and arrange a tasting.'],
    ['music', 'Book the band or DJ.'],
    ['attire', 'Start shopping for wedding outfits; some take months to make and alter.'],
    ['party', 'Ask your wedding party, and tell them what you’d like help with.'],
    ['florist', 'Book the florist.'],
    ['accommodation', 'Reserve a block of rooms near the venue for guests.'],
  ]],
  ['m6', '6 months before', [
    ['invites', 'Order invitations and stationery.'],
    ['cake', 'Order the cake.'],
    ['transport', 'Book transport for the day.'],
    ['honeymoon', 'Plan and book the honeymoon. Check passports.'],
    ['rings', 'Choose and order your rings; allow time for sizing and engraving.'],
    ['rentals', 'Book any rentals: furniture, lighting, a marquee, a photo booth.'],
    ['photo-qr', 'Decide how you’ll collect guests’ photos.', ['/wedding-photo-qr-code', 'Wedding photo QR code']],
    ['hashtag', 'Pick a wedding hashtag, if you want one.', ['/tools/wedding-hashtag-generator', 'Hashtag generator']],
  ]],
  ['m3', '3 months before', [
    ['send-invites', 'Send invitations, about 8 to 12 weeks out, with an RSVP date.'],
    ['legal', 'Sort out the legal paperwork for your marriage, and check the deadlines where you live.'],
    ['menu', 'Settle the final menu and any dietary needs.'],
    ['timeline-draft', 'Draft the day’s timeline with your venue and photographer.', ['/wedding-day-timeline-template', 'Timeline template']],
    ['ceremony', 'Plan the ceremony: readings, music, vows and who stands where.'],
    ['speeches', 'Ask who will give speeches, and tell them how long to speak.', ['/guides/best-man-speech', 'Speech guides']],
    ['fittings', 'Book outfit fittings.'],
    ['hair-makeup', 'Book hair and makeup, with a trial.'],
  ]],
  ['m1', '1 month before', [
    ['rsvp-chase', 'Chase missing RSVPs and confirm final numbers.'],
    ['seating', 'Make the seating plan.', ['/free-wedding-seating-chart', 'Seating chart maker']],
    ['place-cards', 'Print table numbers and place cards.', ['/wedding-table-number-template', 'Free templates']],
    ['confirm-suppliers', 'Confirm every supplier: arrival time, contact on the day, final balance.'],
    ['payments', 'List the final payments and when each is due.'],
    ['shot-list', 'Give the photographer a list of must-have photos and family groups.'],
    ['music-list', 'Send the band or DJ your first dance, must-play and do-not-play songs.'],
    ['vows', 'Write your vows, if you’re writing your own.'],
  ]],
  ['week', 'The week before', [
    ['final-numbers', 'Give final numbers and the seating plan to the venue and caterer.'],
    ['timeline-send', 'Send the final timeline to every supplier and the wedding party.'],
    ['print-cards', 'Print the photo QR cards and test one with two phones.'],
    ['envelopes', 'Prepare envelopes for final payments and tips.'],
    ['pack', 'Pack for the wedding night and the honeymoon.'],
    ['emergency-kit', 'Pack an emergency kit: a small first-aid kit, safety pins, pain relief and a phone charger.'],
    ['weather', 'Check the forecast and confirm the wet-weather plan.'],
    ['rest', 'Hand over jobs to the wedding party, and get some sleep.'],
  ]],
  ['day', 'On the day', [
    ['eat', 'Eat a proper breakfast and drink water.'],
    ['rings-day', 'Give the rings to whoever is looking after them.'],
    ['contact', 'Give your phone to someone else, and name one person suppliers should call.'],
    ['moment', 'Take a few minutes alone together after the ceremony.'],
    ['enjoy', 'Let the plan go and enjoy it.'],
  ]],
];
export const ALL_IDS = GROUPS.flatMap(([, , items]) => items.map(([id]) => id));

const read = (): Record<string, boolean> => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };

export function WeddingChecklist() {
  const [done, setDone] = useState<Record<string, boolean>>(read);
  const [paper, setPaper] = useState<Paper>(defaultPaper);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(done)); } catch { /* private mode: ticks last for this visit */ } }, [done]);
  const n = ALL_IDS.filter(id => done[id]).length;
  const client = typeof document !== 'undefined';

  return (
    <div className="wc">
      <div className="wc-bar">
        <span className="note" aria-live="polite">{n} of {ALL_IDS.length} done</span>
        <div className="wc-acts">
          <PaperSeg paper={paper} setPaper={setPaper} />
          <button type="button" className="btn ghost" onClick={() => printSheet('checklist', paper)}>Print</button>
          {n > 0 && <button type="button" className="link" onClick={() => setDone({})}>Clear ticks</button>}
        </div>
      </div>
      {GROUPS.map(([gid, when, items]) => (
        <section key={gid} className="wc-group" aria-labelledby={`wc-${gid}`}>
          <h2 id={`wc-${gid}`}>{when} <small>{items.filter(([id]) => done[id]).length}/{items.length}</small></h2>
          <ul>{items.map(([id, task, link]) => (
            <li key={id} className={done[id] ? 'on' : ''}>
              <label><input type="checkbox" checked={!!done[id]} onChange={e => setDone(d => ({ ...d, [id]: e.target.checked }))} /> <span>{task}</span></label>
              {link && <Link to={link[0]} className="wc-link">{link[1]}</Link>}
            </li>))}</ul>
        </section>
      ))}
      <p className="note">Your ticks are saved in this browser only.</p>
      {client && createPortal(<div className="print-checklist" aria-hidden="true">
        <h1>Wedding checklist</h1>
        {GROUPS.map(([gid, when, items]) => <section key={gid}><h2>{when}</h2><ul>{items.map(([id, task]) => <li key={id}><span className="box">{done[id] ? '✓' : ''}</span>{task}</li>)}</ul></section>)}
        <p className="foot">toastroll.com/guides/wedding-checklist</p>
      </div>, document.body)}
    </div>
  );
}
