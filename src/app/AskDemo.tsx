import { useEffect, useRef, useState } from 'react';

// "Ask Claude, watch the plan update": a scripted demo of the MCP connector (prototype 2026-11-19).
// Example data only, no API calls. Tool names are the real ones from src/worker/mcp.ts.
// At rest (server render, reduced motion, no IntersectionObserver) it shows the finished first scene.

type Snap = { paid: number; agreed: number; next: string; sup: [string, string][]; day: [number, string, boolean?][]; told: string; newSup: boolean; moved: boolean };
type Scene = { label: string; ask: string; tools: string[]; cards: ('budget' | 'sup' | 'day')[]; answer: string; apply: (s: Snap) => void };

const base = (): Snap => ({
  paid: 11200, agreed: 24600, next: '€1,400 · Photographer balance · 29 Sep',
  sup: [['Marco', 'Photographer'], ['Luca', 'DJ'], ['Sapori', 'Caterer'], ['Anna', 'Coordinator'], ['Villa garden', 'Venue']],
  day: [[1200, 'Speeches'], [1240, 'First dance'], [1290, 'Cake'], [1410, 'Fireworks', true]],
  told: '', newSup: false, moved: false,
});

export const SCENES: Scene[] = [
  { label: 'Budget', ask: 'Using Toast Roll, how much have we paid so far, and what’s due next?', tools: ['get_budget'], cards: ['budget'], apply: () => {},
    answer: 'You’ve paid €11,200 of the €24,600 you’ve agreed with suppliers. Next is Marco’s balance, €1,400 on 29 September, then €3,000 to Sapori on 3 October.' },
  { label: 'Add a supplier', ask: 'We booked Fiori for flowers, €1,800. We paid the €500 deposit today.', tools: ['add_supplier', 'add_payment'], cards: ['sup', 'budget'],
    apply: s => { s.sup.push(['Fiori', 'Florist']); s.newSup = true; s.agreed += 1800; s.paid += 500; },
    answer: 'Added Fiori as your florist with a €1,800 budget line, and logged the €500 deposit as paid. You’ve now paid €11,700 of €26,400.' },
  { label: 'Running late', ask: 'The speeches are running 20 minutes late.', tools: ['shift_plan'], cards: ['day'],
    apply: s => { s.day = s.day.map(([m, t, pin]) => [pin ? m : m + 20, t, pin]); s.moved = true; s.told = 'Luca and Marco told'; },
    answer: 'Moved the speeches and everything after them by 20 minutes. Fireworks stays at 23:30 because it’s fixed. Luca and Marco see the new times on their pages. Say “undo” to put it back.' },
];

// The dashboard as it stands in scene i, before or after that scene's tools have run.
export function snapshot(i: number, applied: boolean): Snap {
  const s = base();
  for (let k = 0; k < i; k++) SCENES[k].apply(s);
  s.newSup = s.moved = false; s.told = '';
  if (applied) SCENES[i].apply(s);
  return s;
}

// Stages per scene: 0 typing, 1 sent, then a spinning + done pair per tool, then applied, then answer.
const last = (i: number) => 3 + 2 * SCENES[i].tools.length;
const wait = (i: number, st: number) => {
  const n = SCENES[i].tools.length;
  if (st === 0) return 300 + SCENES[i].ask.length * 28;
  if (st === 1) return 500;
  if (st < 2 + 2 * n) return st % 2 === 0 ? 900 : 250;
  if (st === 2 + 2 * n) return 500;
  return 4500;
};
const eur = (n: number) => '€' + n.toLocaleString('en-GB');
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const calm = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;

export function AskDemo() {
  const [scene, setScene] = useState(0), [stage, setStage] = useState(last(0)), [chars, setChars] = useState(0);
  const [run, setRun] = useState(false), [paused, setPaused] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const started = useRef(false);
  // start playing the first time the demo scrolls into view
  useEffect(() => {
    const el = ref.current;
    if (!el || calm() || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !started.current) { io.disconnect(); started.current = true; setStage(0); setChars(0); setRun(true); } }, { threshold: 0.35 });
    io.observe(el); return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!run || paused) return;
    if (stage === 0 && chars < SCENES[scene].ask.length) { const t = setTimeout(() => setChars(chars + 1), chars ? 28 : 300); return () => clearTimeout(t); }
    const t = setTimeout(() => {
      if (stage < last(scene)) setStage(stage + 1);
      else { setScene((scene + 1) % SCENES.length); setStage(0); setChars(0); }
    }, stage === 0 ? 350 : wait(scene, stage));
    return () => clearTimeout(t);
  }, [run, paused, scene, stage, chars]);

  const pick = (i: number) => {
    setScene(i); setChars(0);
    if (calm() || !run) { setStage(last(i)); return; }
    setStage(0); setPaused(false);
  };

  const sc = SCENES[scene], n = sc.tools.length;
  const applied = stage >= 2 + 2 * n;
  const s = snapshot(scene, applied);
  const lit = (c: Scene['cards'][number]) => applied && sc.cards.includes(c) ? ' lit' : '';
  const typing = stage === 0;

  return (
    <div className="ask" ref={ref}>
      <div className="ask-stage">
        <div className="ask-chat" role="group" aria-label="Example chat with Claude">
          <div className="ask-top"><i className="ask-dot" />Claude<span className="ask-conn">Toast Roll connected</span></div>
          <div className="ask-log" aria-live="polite">
            {!typing && <p className="ask-me">{sc.ask}</p>}
            {sc.tools.map((t, j) => stage >= 2 + 2 * j && <span key={t} className={stage >= 3 + 2 * j ? 'ask-tool done' : 'ask-tool'}><i /><span className="note">Toast Roll ·</span> {t}</span>)}
            {stage === last(scene) && <p className="ask-ai">{sc.answer}</p>}
          </div>
          <div className="ask-box" aria-hidden="true">
            <span className={typing ? '' : 'muted'}>{typing ? sc.ask.slice(0, chars) : 'Ask about your wedding…'}{typing && <b className="ask-caret" />}</span><i>↑</i>
          </div>
        </div>
        <div className="ask-dash" role="group" aria-label="Example Toast Roll dashboard">
          <div className="ask-dh"><span className="home-h">Tim &amp; Kylie</span><span className="note">Your dashboard</span></div>
          <div className={'ask-card' + lit('budget')}>
            <div className="ask-ch"><b>Budget</b><span className="note">{eur(s.agreed)} agreed</span></div>
            <span className="home-big">{eur(s.paid)} <span className="note">paid</span></span>
            <span className="home-bar"><i style={{ width: Math.round(s.paid / s.agreed * 100) + '%' }} /></span>
            <span className="note">Next: {s.next}</span>
          </div>
          <div className={'ask-card' + lit('sup')}>
            <div className="ask-ch"><b>Suppliers</b><span className="note">{s.sup.length} suppliers</span></div>
            {s.sup.slice(-3).map(([who, role], k, a) => <div key={who} className={'ask-row' + (s.newSup && k === a.length - 1 ? ' new' : '')}><span>{who}</span><span className="note">{role}</span></div>)}
          </div>
          <div className={'ask-card' + lit('day')}>
            <div className="ask-ch"><b>Day plan</b>{s.told && <span className="ask-told">✓ {s.told}</span>}</div>
            {s.day.map(([m, t, pin]) => <div key={t} className="ask-row"><span>{t}{pin && <span className="tag">Fixed</span>}</span><b className={s.moved && !pin ? 'moved' : ''}>{hhmm(m)}</b></div>)}
          </div>
        </div>
      </div>
      <div className="ask-ctl">
        <div className="btns" role="group" aria-label="Pick a question">
          {SCENES.map((x, i) => <button key={x.label} type="button" className="btn ghost small" aria-pressed={i === scene} onClick={() => pick(i)}>{x.label}</button>)}
        </div>
        {run && <button type="button" className="link" onClick={() => setPaused(!paused)}>{paused ? 'Play' : 'Pause'}</button>}
        <span className="note">Example wedding. The tool names are the real ones Claude calls.</span>
      </div>
    </div>
  );
}

export function ConnectSteps() {
  return (
    <ol className="ask-steps">
      <li><b>Get your private link</b><span>In your dashboard: Settings → AI assistant → Create your private link. It’s part of the Full wedding.</span></li>
      <li><b>Add it to Claude</b><span>Claude.ai or Claude Desktop: Settings → Customize → Connectors → Add custom connector. Paste the link, choose No sign-in, then Connect.</span></li>
      <li><b>Ask in a new chat</b><span>Start with “Using Toast Roll, what’s on our wedding day plan?” so Claude reads your wedding instead of guessing.</span></li>
    </ol>
  );
}
