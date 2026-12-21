// The Claude section (docs/dashboard-screens.md): how to connect, what to ask. The private link itself stays in Settings (ConnectorBlock).
import type { EventSummary } from './api';

const ASKS = ['Using Toast Roll, what’s on our wedding day plan?', 'What’s left to pay, and when is the next payment due?', 'Add the first dance at 9pm for 15 minutes.', 'We’re running 15 minutes late from dinner. Move everything after it.'];

export function ClaudeScreen({ ev, toLink }: { ev: EventSummary; toLink: () => void }) {
  const on = ev.plan === 'full' && ev.mcp_on;
  return <div className="cl">
    <p className="cl-lead">Ask for a change in your own words. Claude reads your plan and budget, and asks before it moves your day.</p>
    <div className="cl-two">
      <section className="cl-card">
        <h3>{on ? 'Connected' : 'Connect it once'}</h3>
        <ol className="cl-steps">
          <li>Make your private link in Settings and copy it.</li>
          <li>In Claude, open Settings, then Connectors, and add a custom connector.</li>
          <li>Paste the link. Then ask “Using Toast Roll, what’s on our wedding day plan?”</li>
        </ol>
        <div><button className="btn" onClick={toLink}>{on ? 'Your link in Settings' : ev.plan === 'full' ? 'Make your private link' : 'Unlock in Settings'}</button></div>
        <p className="cl-soft">It can’t see your photos, voice notes or admin code. Turn it off any time in Settings. Works with other AI assistants too.</p>
      </section>
      <section>
        <h3 className="cl-h">Things to ask</h3>
        <ul className="cl-asks">{ASKS.map(a => <li key={a}>{a}</li>)}</ul>
      </section>
    </div>
  </div>;
}
