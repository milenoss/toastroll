import { TOOL_DOCS } from '../shared/connectorTools';
import { SUPPORT } from './api';

// the body of the public /ai-connector page; the tool list comes from shared/connectorTools (checked against TOOLS by a test)
const CLASSES = [
  { cls: 'read', label: 'Read', blurb: 'These only look. They change nothing.' },
  { cls: 'write', label: 'Write', blurb: 'These change the plan, the budget or the seating. They never email anyone and never move money.' },
  { cls: 'sensitive', label: 'Sensitive write', blurb: 'These email your suppliers, so each one takes two steps: a preview first, then the same call again with a confirm.' },
] as const;

export function ConnectorReference() {
  return <>
    <p className="lead">Toast Roll has a connector for AI assistants such as Claude or Muse. It lets an assistant read a wedding’s plan, budget and seating, and, if the couple allows it, change them. It is part of the Full wedding. This page lists everything the connector can do.</p>
    <h2>Connecting</h2>
    <ul>
      <li><b>Private link.</b> The couple creates a link in their dashboard and pastes it into the assistant. The link can read and change the wedding.</li>
      <li><b>Admin code.</b> The assistant connects to <code>https://toastroll.com/mcp</code> and sends the couple to a Toast Roll page. They enter their admin code, see the wedding’s names and date, and choose what to allow. They can disconnect at any time from the dashboard.</li>
    </ul>
    <h2>What a connection can be allowed to do</h2>
    <ul>
      <li><b><code>wedding:read</code></b> lets the assistant use the read tools only.</li>
      <li><b><code>wedding:write</code></b> lets it use every tool, read tools included.</li>
    </ul>
    <p>If a read-only connection calls a write tool, it gets HTTP 403 <code>insufficient_scope</code>. The assistant can ask the couple to reconnect with changes allowed.</p>
    <h2>Tools</h2>
    <p>There are {TOOL_DOCS.length} tools. Times are minutes from midnight at the venue, and money is in minor units (cents) of the stated currency. An assistant never sees supplier emails, page links, admin codes, or photo, video and voice note files.</p>
    {CLASSES.map(({ cls, label, blurb }) => <div key={cls}>
      <h2>{label} tools ({TOOL_DOCS.filter(d => d.cls === cls).length})</h2>
      <p>{blurb}</p>
      {TOOL_DOCS.filter(d => d.cls === cls).map(d => <section key={d.name} id={`tool-${d.name}`}>
        <h3><code>{d.name}</code></h3>
        <p className="note" style={{ margin: '0 0 8px' }}>{label} · scope <code>{d.scope}</code></p>
        <div className="tbl-wrap ref-tbl"><table className="cmp">
          <tbody>
            <tr><th scope="row">Inputs</th><td>{d.inputs.length ? d.inputs.map((k, i) => <span key={k}>{i > 0 && ', '}<code>{k}</code></span>) : 'None'}</td></tr>
            <tr><th scope="row">Output</th><td>{d.output}</td></tr>
            <tr><th scope="row">Side effects</th><td>{d.side_effects}</td></tr>
            <tr><th scope="row">Errors</th><td>{d.errors}</td></tr>
          </tbody>
        </table></div>
      </section>)}
    </div>)}
    <h2>Errors in general</h2>
    <p>A tool that fails returns a sentence and a code, in the form “Enter a valid amount. (price_c, HTTP 400)”, so the assistant can fix its input or tell the couple. A wedding that is not on the Full plan gets: “This wedding is on the Photos plan. The AI connector needs the Full wedding ($79, or $40 to upgrade). Unlock it in your Toast Roll dashboard.” The connection itself can also answer with:</p>
    <ul>
      <li><b>401 <code>invalid_token</code></b>: the connection expired or was removed. The assistant refreshes it, or the couple connects again.</li>
      <li><b>403 <code>insufficient_scope</code></b>: a read-only connection called a write tool.</li>
      <li><b>404</b>: an id or group that is not in this wedding (as a tool error), or a private link that is not recognized.</li>
      <li><b>429</b>: more than 1000 calls an hour for the wedding, or too many wrong private links from one network address.</li>
    </ul>
    <h2>Limits</h2>
    <ul>
      <li>1000 calls an hour per wedding, shared by the link and every connection.</li>
      <li>150 supplier emails a day per wedding. Past that, shifts still happen and the emails are skipped.</li>
      <li>On the connect page, 10 wrong admin codes an hour from one network address, then it waits.</li>
      <li>Connection lifetime: access lasts an hour and is renewed automatically while the assistant is in use. If it goes unused for 30 days, or after a year at most, the couple connects again. Removing it in the dashboard stops it on the next call.</li>
    </ul>
    <h2>About the two-step shifts</h2>
    <p>The first call of <code>shift_plan</code> or <code>undo_shift</code> only previews, and nothing is emailed until the confirm call. The confirm works once, for ten minutes, and only if the plan is unchanged since the preview. Known limit: on clients with no approval prompt, the two calls can still be chained by the model without the couple seeing the preview. The server guarantees a preview exists and matches, not that a human read it.</p>
    <h2>Questions</h2>
    <p>Write to {SUPPORT}.</p>
  </>;
}
