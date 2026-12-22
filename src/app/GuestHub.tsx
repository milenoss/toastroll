// The published guest page sections, under the photo part
import { Fragment } from 'react';
import { longDate } from './api';
import { fmtTime } from '../worker/dayplan';
import { okLink } from '../worker/hub';

export type HubInfo = {
  wear: string | null; stay: string | null; rsvp: string | null; rsvp_personal?: boolean; fund: string | null; venue: string | null; map: string | null; tz: string | null;
  schedule: { day: string; day_name: string | null; start_min: number; len_min: number; title: string; place: string | null }[];
};
const out = { target: '_blank', rel: 'noopener noreferrer nofollow' } as const;

// couple's text stays plain; only https:// addresses become links. A sentence's last . or ) stays text, and an address
// hiding a login (https://google.com@other.site) stays text too
export function Linked({ text }: { text: string }) {
  return <>{text.split(/(https:\/\/[^\s<>"]+)/g).map((p, i) => {
    if (!(i % 2)) return <Fragment key={i}>{p}</Fragment>;
    const url = p.replace(/[.,;:!?)\]'"]+$/, ''), tail = p.slice(url.length);
    return okLink(url) ? <Fragment key={i}><a className="link" href={url} {...out} style={{ overflowWrap: 'anywhere' }}>{url}</a>{tail}</Fragment> : <Fragment key={i}>{p}</Fragment>;
  })}</>;
}

function otherZone(tz: string | null) {
  try { return !!tz && Intl.DateTimeFormat().resolvedOptions().timeZone !== tz; } catch { return false; }
}

export function GuestHub({ hub }: { hub: HubInfo }) {
  const days = [...new Set(hub.schedule.map(m => m.day))];
  return <div className="hub">
    {hub.schedule.length > 0 && <section className="hub-sec">
      <h2 className="h-sm">Schedule</h2>
      {days.map(d => {
        const first = hub.schedule.find(m => m.day === d)!;
        return <div key={d} className="hub-day">
          {days.length > 1 && <span className="eyebrow">{first.day_name || longDate(d)}</span>}
          <dl className="hub-sched">{hub.schedule.filter(m => m.day === d).map((m, i) => <div key={i}>
            <dt>{fmtTime(m.start_min)}</dt><dd>{m.title}{m.place && <span className="note">{m.place}</span>}</dd>
          </div>)}</dl>
        </div>;
      })}
      {otherZone(hub.tz) && <span className="note">Times are local to the venue.</span>}
    </section>}
    {hub.venue && <section className="hub-sec"><h2 className="h-sm">Where</h2><span>{hub.venue}</span>
      {hub.map && <a className="link" href={hub.map} {...out}>Open in Maps</a>}</section>}
    {hub.wear && <section className="hub-sec"><h2 className="h-sm">What to wear</h2><p className="hub-text"><Linked text={hub.wear} /></p></section>}
    {hub.stay && <section className="hub-sec"><h2 className="h-sm">Stay and travel</h2><p className="hub-text"><Linked text={hub.stay} /></p></section>}
    {hub.rsvp_personal && <section className="hub-sec"><h2 className="h-sm">RSVP</h2><p className="hub-text">Reply with the personal link in your invitation.</p></section>}
    {hub.rsvp && !hub.rsvp_personal && <section className="hub-sec"><h2 className="h-sm">RSVP</h2><a className="btn ghost block" href={hub.rsvp} {...out}>Reply to the invitation</a></section>}
    {hub.fund && <section className="hub-sec"><h2 className="h-sm">Honeymoon fund</h2><a className="btn ghost block" href={hub.fund} {...out}>Add to our honeymoon</a></section>}
  </div>;
}
