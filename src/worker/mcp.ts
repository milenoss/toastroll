// AI assistant connector: a remote MCP server at /mcp/<token>.
// ponytail: stateless JSON-only Streamable HTTP, one POST = one JSON-RPC message; no SSE, sessions or batches.
// If a client needs server push or resumability, move to Cloudflare `agents` McpAgent on Durable Objects and delete this file.
import { type Env, type Event, HttpError, fail, hmacHex, sha256, stateOf, now, json, ipKey, hourly, ALPHA } from './lib';
import { handleApi } from './api';
import { ROLES, STALE } from './dayapi';
import { CATEGORIES } from '../app/money';
import { nextPlan, rev, type Plan } from './seating';
import { ISSUER, RESOURCE_METADATA_URL, bearerChallenge, secretHash, claim, mintConfirm, type Scope } from './oauth';

const TOKEN = new RegExp(`^[${ALPHA}]{24}$`), VERSION = '2025-06-18', VERSIONS = [VERSION, '2025-11-25', '2026-07-28'];
export const NEEDS_FULL = 'This wedding is on the Photos plan. The AI connector needs the Full wedding ($79, or $40 to upgrade). Unlock it in your Toast Roll dashboard.';

// never shown to the model: media links, codes, page tokens (also inside WhatsApp links) and email addresses
const SECRET = new Set(['url', 'thumb', 'r2_key', 'token', 'link', 'wa', 'email', 'show_token', 'guest_code']);
const strip = (v: any): any => Array.isArray(v) ? v.map(strip)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !SECRET.has(k)).map(([k, x]) => [k, strip(x)])) : v;
const notified = (j: any) => ({ ...j, notify: (j.notify ?? []).map((n: any) => ({ supplier_id: n.supplier_id, name: n.name, emailed: n.emailed })) });
const pick = (j: any, keys: string[]) => Object.fromEntries(keys.map(k => [k, j[k]]));

// hand-written JSON Schema, kept to what the handlers read
const int = (description: string, minimum?: number, maximum?: number) => ({ type: 'integer', description, ...(minimum !== undefined && { minimum }), ...(maximum !== undefined && { maximum }) });
const str = (description: string, maxLength?: number) => ({ type: 'string', description, ...(maxLength && { maxLength }) });
const bool = (description: string) => ({ type: 'boolean', description });
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, ...(required.length && { required }) });
const MOMENT = {
  day: str('Calendar day, YYYY-MM-DD'),
  start_min: int('Start time in minutes from midnight at the venue; 1440 and up is the next day', 0, 2879),
  len_min: int('Length in minutes (0 only for a buffer)', 0, 720),
  title: str('What happens', 80), place: str('Where', 80),
  outdoor: bool('Happens outdoors'), fixed: bool('Pinned: keeps its time when the day runs late'), buffer: bool('Spare time between items, not an event'),
  planb: str('Indoor plan B place for an outdoor item', 80), planb_on: bool('Plan B is in use'),
  handover_from: str('Id of the supplier who hands over at this item'),
};
const SUPPLIER = {
  name: str('Name', 80), role: { type: 'string', enum: ROLES, description: 'Role' },
  lang: str('2-letter language code for their phone page'), phone: str('Phone number, digits with an optional +'),
  call_order: int('Coordinators only: who to call first, 1 to 5', 1, 5),
};
const LINE = {
  title: str('What the money is for', 80), category: { type: 'string', enum: CATEGORIES, description: 'Category' },
  cur: str('ISO currency code of this line'), planned_c: int('Planned amount in minor units (cents for EUR or USD; whole rupiah for IDR, whole yen for JPY)', 0), actual_c: int('Agreed or actual amount in minor units (cents for EUR or USD; whole rupiah for IDR, whole yen for JPY)', 0),
  note: str('Note', 300),
};
const PAYMENT = { amount_c: int('Amount in minor units (cents for EUR or USD; whole rupiah for IDR, whole yen for JPY), above zero', 1), label: str('Label, e.g. Deposit', 60), due: str('Due date, YYYY-MM-DD'), paid: bool('Already paid') };
const id = (what: string) => str(`Id of the ${what}, from get_day_plan or get_budget`);
const enc = (v: unknown) => encodeURIComponent(String(v));
// the deletes are two-step too (ask): guest-written text reaches the model, so a delete never runs on one call
const DELETE_ASK = ' Deleting cannot be undone. Two steps: call without confirm, tell the couple what will go, then call again with the same arguments and the confirm (valid 10 minutes, once) only after they say yes.';
const CONFIRM = str('From the preview call; leave out to preview');

// two-step sensitive tools (shift_plan, undo_shift): a call without confirm previews; the confirm is single use and bound to the
// wedding, the tool, these arguments and the plan's fingerprint (plan 2026-11-24-connector-oauth-muse, Task 6)
const NEXT = 'Nothing has changed yet. Show the couple this preview, then call again with the same arguments and confirm. Make the second call only after the couple says yes.';
const canon = (v: any): string => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
  : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v) ?? 'null';

type Call = { method: string; path: string; body?: unknown; headers?: Record<string, string>; extra?: Record<string, unknown> };
type Annotations = { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
type Tool = { name: string; annotations: Annotations; cls: 'read' | 'write' | 'sensitive'; ask?: true; description: string; inputSchema: Record<string, unknown>; call: (a: any, ev: Event) => Call | Promise<Call>; out?: (j: any) => unknown };
const UNITS = ' Times are minutes from midnight at the venue; money is in minor units of the stated currency.';
const RAW: Omit<Tool, 'annotations'>[] = [
  { name: 'get_wedding', cls: 'read', description: "The couple's names, wedding date, venue, time zone, plan and album state. Call this first.", inputSchema: obj({}),
    call: () => ({ method: 'GET', path: '/api/event' }), out: j => pick(j, ['names', 'date', 'venue', 'tz', 'lang', 'plan', 'state', 'coord_name', 'coord_phone', 'who', 'expires_at']) },
  { name: 'get_day_plan', cls: 'read', description: 'The whole wedding-day plan: days, timeline items (moments), suppliers with roles, languages, phones, call times and prices, supplier notes, music cues, must-take photos, rules, checklist, and whether the last running-late shift can be undone.' + UNITS, inputSchema: obj({}),
    call: () => ({ method: 'GET', path: '/api/event/day' }), out: ({ mood, mood_link, call_draft, ai, ...j }) => j }, // the AI draft and its cost stay in the dashboard
  { name: 'add_moments', cls: 'write', description: 'Add 1 to 200 timeline items to the day plan.' + UNITS, inputSchema: obj({ moments: { type: 'array', minItems: 1, maxItems: 200, items: obj(MOMENT, ['day', 'start_min', 'len_min', 'title']) } }, ['moments']),
    call: a => ({ method: 'POST', path: '/api/event/day/moments', body: { moments: a.moments } }) },
  { name: 'update_moment', cls: 'write', description: 'Change one timeline item. Only the fields you send change.' + UNITS, inputSchema: obj({ id: id('timeline item'), ...MOMENT }, ['id']),
    call: ({ id, ...b }) => ({ method: 'PATCH', path: `/api/event/day/moments/${enc(id)}`, body: b }) },
  { name: 'delete_moment', cls: 'write', ask: true, description: 'Delete one timeline item, with its supplier tasks and music cues. Must-take photos on it are kept, unlinked.' + DELETE_ASK, inputSchema: obj({ id: id('timeline item'), confirm: CONFIRM }, ['id']),
    call: a => ({ method: 'DELETE', path: `/api/event/day/moments/${enc(a.id)}` }) },
  { name: 'shift_plan', cls: 'sensitive', description: 'Running late (or early): move this item and everything after it by mins. Pinned items and items already in the past stay. Suppliers whose pages are shared are told. Two steps: call without confirm to get a preview of the moves and who will be emailed, show it to the couple, then call again with the same arguments and the confirm from the preview (valid 10 minutes, once). Make the second call only after the couple says yes. The second call returns what moved and any clashes. Undo with undo_shift.',
    inputSchema: obj({ moment_id: id('timeline item to start from'), mins: int('Minutes to shift, -120 to 240, not 0', -120, 240), confirm: CONFIRM }, ['moment_id', 'mins']),
    call: a => ({ method: 'POST', path: '/api/event/day/shift', body: { moment_id: a.moment_id, mins: a.mins } }), out: notified },
  { name: 'undo_shift', cls: 'sensitive', description: 'Undo the last shift_plan. Suppliers are told again. Two steps: call without confirm to get a preview, show it to the couple, then call again with the confirm from the preview (valid 10 minutes, once). Make the second call only after the couple says yes.', inputSchema: obj({ confirm: CONFIRM }),
    call: () => ({ method: 'POST', path: '/api/event/day/undo', body: {} }), out: notified },
  { name: 'add_supplier', cls: 'write', description: 'Add a supplier (DJ, photographer, caterer...). Also creates their budget line. Send price_c (and price_cur) to record the agreed price. Their contact email cannot be set here.', inputSchema: obj({ ...SUPPLIER, price_c: int('Agreed price in minor units (cents for EUR or USD; whole rupiah for IDR, whole yen for JPY); becomes the budget line\'s actual amount', 0), price_cur: str('ISO currency code of the price') }, ['name', 'role', 'lang']),
    call: ({ email, ...a }) => ({ method: 'POST', path: '/api/event/day/suppliers', body: a }), out: j => ({ id: j.id }) },
  { name: 'update_supplier', cls: 'write', description: 'Change a supplier\'s details or agreed price (price_c in minor units, price_cur an ISO code). Email cannot be changed here.', inputSchema: obj({ id: id('supplier'), ...SUPPLIER, price_c: int('Agreed price in minor units (cents for EUR or USD; whole rupiah for IDR, whole yen for JPY)', 0), price_cur: str('ISO currency code of the price') }, ['id']),
    call: ({ id, email, ...b }) => ({ method: 'PATCH', path: `/api/event/day/suppliers/${enc(id)}`, body: b }) },
  { name: 'delete_supplier', cls: 'write', ask: true, description: "Delete one supplier. Their phone page stops working and their call times and timeline tasks go. Their budget line stays, unlinked." + DELETE_ASK, inputSchema: obj({ id: id('supplier'), confirm: CONFIRM }, ['id']),
    call: a => ({ method: 'DELETE', path: `/api/event/day/suppliers/${enc(a.id)}` }) },
  { name: 'get_budget', cls: 'read', description: 'Budget lines with planned and actual amounts, payments with due dates and paid status, receipt names, the home currency and exchange rates.' + UNITS, inputSchema: obj({}),
    call: () => ({ method: 'GET', path: '/api/event/budget' }) },
  { name: 'add_budget_line', cls: 'write', description: 'Add a budget line.' + UNITS, inputSchema: obj(LINE, ['title']),
    call: a => ({ method: 'POST', path: '/api/event/budget/lines', body: a }) },
  { name: 'update_budget_line', cls: 'write', description: 'Change a budget line. To change its currency, send planned_c and actual_c again in the new currency.' + UNITS, inputSchema: obj({ id: id('budget line'), ...LINE }, ['id']),
    call: ({ id, ...b }) => ({ method: 'PATCH', path: `/api/event/budget/lines/${enc(id)}`, body: b }) },
  { name: 'delete_budget_line', cls: 'write', ask: true, description: 'Delete one budget line with its payments and receipts.' + DELETE_ASK, inputSchema: obj({ id: id('budget line'), confirm: CONFIRM }, ['id']),
    call: a => ({ method: 'DELETE', path: `/api/event/budget/lines/${enc(a.id)}` }) },
  { name: 'add_payment', cls: 'write', description: 'Add a payment (deposit, balance...) to a budget line.' + UNITS, inputSchema: obj({ line_id: id('budget line'), ...PAYMENT }, ['line_id', 'amount_c']),
    call: a => ({ method: 'POST', path: '/api/event/budget/payments', body: a }) },
  { name: 'update_payment', cls: 'write', description: 'Change a payment: amount, label, due date, or mark it paid or unpaid.' + UNITS, inputSchema: obj({ id: id('payment'), ...PAYMENT }, ['id']),
    call: ({ id, ...b }) => ({ method: 'PATCH', path: `/api/event/budget/payments/${enc(id)}`, body: b }) },
  { name: 'delete_payment', cls: 'write', ask: true, description: 'Delete one payment record. It moves no money.' + DELETE_ASK, inputSchema: obj({ id: id('payment'), confirm: CONFIRM }, ['id']),
    call: a => ({ method: 'DELETE', path: `/api/event/budget/payments/${enc(a.id)}` }) },
  { name: 'get_rsvps', cls: 'read', description: 'Invitation replies: how many are coming, can’t come or haven’t replied, each party with its answers (name, yes or no, food needs such as vegetarian or allergies), and songs. Read only: it can’t send, edit or delete invitations.', inputSchema: obj({}),
    call: () => ({ method: 'GET', path: '/api/event/invites' }),
    // never emails, links or tokens: only what the caterer and the seating plan need
    out: (j: any) => {
      const all = (i: any) => i.reply ? [...i.reply.people, ...(i.reply.plus ? [i.reply.plus] : [])] : [];
      const ppl = j.invites.flatMap(all);
      return { reply_by: j.settings.by, coming: ppl.filter((p: any) => p.yes).length, cant_come: ppl.filter((p: any) => !p.yes).length,
        waiting: j.invites.filter((i: any) => !i.reply).reduce((n: number, i: any) => n + i.names.length, 0),
        parties: j.invites.map((i: any) => ({ names: i.names, status: i.reply ? 'replied' : i.sent_at ? 'sent' : 'not_sent', people: all(i).map((p: any) => ({ name: p.name, yes: p.yes, food_needs: p.diet })), song: i.reply?.song || '' })) };
    } },
  { name: 'get_seating', cls: 'read', description: 'The seating plan: tables (with seats and how many are seated) and guests (with their table id, or null if unseated), plus rev. Send rev back to update_seating.', inputSchema: obj({}),
    call: () => ({ method: 'GET', path: '/api/event/seating' }),
    out: async (j: Plan | null) => ({ ...(!j && { note: 'No seating plan saved yet.' }), rev: await rev(JSON.stringify(j)),
      tables: (j?.tables ?? []).map(t => ({ ...t, seated: j!.guests.filter(g => g.table === t.id).length })), guests: j?.guests ?? [] }) },
  { name: 'update_seating', cls: 'write', description: 'Save the whole seating plan after your change: every guest and table from get_seating, edited, plus rev. Leave out id for a new guest or table, or give it one (letters, digits, - or _) to seat guests at a new table in the same call. To delete a guest or table, list its id in remove_ids. Anything missing and not in remove_ids is refused. Returns what changed. If the couple has the seating planner open, ask them to reload it.',
    inputSchema: obj({
      rev: str('rev from get_seating'),
      tables: { type: 'array', items: obj({ id: str('Table id; leave out for a new table'), name: str('Table name', 40), seats: int('Seats', 1, 30) }, ['name', 'seats']) },
      guests: { type: 'array', items: obj({ id: str('Guest id; leave out for a new guest'), name: str('Guest name', 80), note: str('Note, e.g. vegetarian', 80), table: { type: ['string', 'null'], description: 'Table id, or null for unseated' } }, ['name']) },
      remove_ids: { type: 'array', items: { type: 'string' }, description: 'Ids of guests or tables to delete' },
    }, ['rev', 'tables', 'guests']),
    call: (a, ev) => {
      if (typeof a.rev !== 'string') fail(400, 'seating_rejected', 'Send rev from get_seating.');
      const { plan, summary } = nextPlan(JSON.parse(ev.seating_json || 'null'), a);
      return { method: 'PUT', path: '/api/event/seating', body: plan, headers: { 'if-match': a.rev }, extra: { summary } };
    } },
  { name: 'get_replay', cls: 'read', description: 'Replay: guest photos, videos and voice notes grouped under the day-plan moment they were taken in (Full plan). Groups in display order with counts; key is a moment id or before, between, after, unsorted, junk (probably accidental), or day when there is no plan.', inputSchema: obj({}),
    call: () => ({ method: 'GET', path: '/api/event/replay' }), out: (j: any) => ({ tz_missing: j.tz_missing, groups: j.groups }) },
  { name: 'get_moment_media', cls: 'read', description: 'The media in one Replay group, in the order taken, 60 at a time: kind (photo, video, note), capture time (epoch seconds) and how it was placed (exif, file, guess, pin). No media links.',
    inputSchema: obj({ key: str('Group key from get_replay'), offset: int('Skip this many; use next from the last page', 0) }, ['key']),
    call: a => ({ method: 'GET', path: `/api/event/replay/${encodeURIComponent(String(a.key))}?offset=${Number(a.offset) || 0}` }),
    out: (j: any) => ({ next: j.next, items: j.items.map((i: any) => pick(i, ['id', 'kind', 'taken_at', 'src'])) }) },
];
// MCP hints: reads are read-only and repeatable; update_seating and the delete_ tools remove rows; the two shift tools email suppliers (open world).
export const TOOLS: Tool[] = RAW.map(t => ({ ...t, annotations: {
  readOnlyHint: t.cls === 'read', destructiveHint: t.name === 'update_seating' || t.name.startsWith('delete_'),
  idempotentHint: t.cls === 'read' || t.name.startsWith('update_') || t.name.startsWith('delete_'), openWorldHint: t.cls === 'sensitive' } }));

const rpcErr = (id: unknown, code: number, message: string, status = 200) => json({ jsonrpc: '2.0', id: id ?? null, error: { code, message } }, status);
const log = (o: unknown) => console.log(JSON.stringify(o)); // one line per executed tool call: { mcp, tool, ms, ok }, never arguments, results or the link
const text = (v: unknown, isError = false) => ({ content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) }], ...(isError && { isError: true }) });

// the link path: /mcp/<token> always counts as wedding:write
export async function handleMcp(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });
  try {
    const token = new URL(req.url).pathname.slice('/mcp/'.length);
    const ev = TOKEN.test(token) ? await env.DB.prepare('SELECT * FROM events WHERE mcp_hash=?').bind(await hmacHex(env.PEPPER, token)).first<Event>() : null;
    if (!ev || ['deleted', 'delete_requested'].includes(stateOf(ev))) { // a delete request stops assistants at once
      // 404, not 401: a 401 makes MCP clients start OAuth discovery
      const { success } = await env.RL_FAIL.limit({ key: ipKey(req) });
      return success ? rpcErr(null, -32001, 'Link not recognized. Create a new one in your Toast Roll dashboard.', 404)
        : rpcErr(null, -32001, 'Too many attempts. Wait a minute and try again.', 429);
    }
    await hourly(env, 'mcp:' + ev.id, 1000); // a looping agent; shared with the OAuth path
    if ((ev.mcp_used_at ?? 0) < now() - 60) await env.DB.prepare('UPDATE events SET mcp_used_at=? WHERE id=?').bind(now(), ev.id).run();
    return await serveMcp(req, env, ev, 'wedding:write');
  } catch (e) { if (e instanceof HttpError) return rpcErr(null, -32000, e.message, e.status); throw e; }
}

// POST /mcp with an OAuth access token. One join checks the token (access, unexpired), the grant (not revoked or
// expired), the client (not disabled) and the wedding, on every call: a token can be minted onto a grant revoked a moment later.
const unauthorized = (sent: boolean) => json({ error: 'invalid_token', error_description: sent ? 'The access token is not valid. Sign in again.' : 'Send an access token as a Bearer header.' }, 401,
  { 'www-authenticate': bearerChallenge(sent ? 'error="invalid_token"' : undefined) });
type Bound = Event & { g_id: string; g_scope: Scope; g_used: number | null };
export async function handleMcpBearer(req: Request, env: Env): Promise<Response> {
  const origin = req.headers.get('origin'); // browsers send it; server-side clients like Muse don't
  if (origin !== null && origin !== ISSUER) return json({ error: 'forbidden_origin', message: 'This origin may not call the connector.' }, 403);
  const auth = req.headers.get('authorization');
  if (auth === null) return unauthorized(false);
  const raw = /^Bearer +([A-Za-z0-9._~+\/-]{1,200}=*)$/i.exec(auth)?.[1];
  if (!raw) return unauthorized(true);
  const t = now();
  const row = await env.DB.prepare(`SELECT e.*, g.id AS g_id, g.scope AS g_scope, g.last_used_at AS g_used FROM oauth_tokens t
    JOIN oauth_grants g ON g.id=t.grant_id AND g.revoked_at IS NULL AND g.expires_at>?2
    JOIN oauth_clients c ON c.id=g.client_id AND c.disabled_at IS NULL
    JOIN events e ON e.id=g.event_id
    WHERE t.hash=?1 AND t.kind='access' AND t.expires_at>?2`).bind(await secretHash(env, raw), t).first<Bound>();
  if (!row || ['deleted', 'delete_requested'].includes(stateOf(row))) return unauthorized(true); // a delete request stops assistants at once, as on the link
  const { g_id, g_scope, g_used, ...ev } = row;
  try {
    await hourly(env, 'mcp:' + ev.id, 1000); // the same per-wedding budget as the link
    if ((g_used ?? 0) < t - 60) await env.DB.prepare('UPDATE oauth_grants SET last_used_at=? WHERE id=?').bind(t, g_id).run();
    return await serveMcp(req, env, ev as Event, g_scope === 'wedding:write' ? 'wedding:write' : 'wedding:read');
  } catch (e) { if (e instanceof HttpError) return rpcErr(null, -32000, e.message, e.status); throw e; }
}

// everything after the wedding is resolved, shared by both paths; scope decides which tools are listed and callable
export async function serveMcp(req: Request, env: Env, ev: Event, scope: Scope): Promise<Response> {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });
  const allowed = (t: Tool) => scope === 'wedding:write' || t.cls === 'read';
  try {
    const raw = await req.text();
    if (raw.length > 300_000) return rpcErr(null, -32600, 'Request too large.', 413);
    let m: any;
    try { m = JSON.parse(raw); } catch { return rpcErr(null, -32700, 'Parse error.', 400); }
    if (Array.isArray(m)) return rpcErr(null, -32600, 'Send one request at a time.', 400);
    if (!m || typeof m !== 'object' || m.jsonrpc !== '2.0') return rpcErr(m?.id, -32600, 'Invalid request.', 400);
    if (m.id === undefined || typeof m.method !== 'string') return new Response(null, { status: 202 }); // a notification, or a response from the client
    const ok = (result: unknown) => json({ jsonrpc: '2.0', id: m.id, result });

    switch (m.method) {
      case 'initialize': return ok({
        protocolVersion: VERSIONS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : VERSION, capabilities: { tools: {} }, serverInfo: { name: 'toastroll', version: '1' },
        instructions: `Wedding of ${ev.names} on ${ev.date}${ev.venue ? ' at ' + ev.venue : ''}. Time zone ${ev.tz ?? 'not set'}. Timeline times are minutes from midnight at the venue (1440 and up is the next day). Money is in minor units of the line's currency. Fixed items keep their time when the day runs late.`,
      });
      case 'ping': return ok({});
      case 'tools/list': return ok({ tools: TOOLS.filter(allowed).map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations })) });
      case 'tools/call': {
        const t = TOOLS.find(t => t.name === m.params?.name);
        if (!t) return rpcErr(m.id, -32602, `Unknown tool: ${m.params?.name}`);
        if (!allowed(t)) return json({ jsonrpc: '2.0', id: m.id, error: { code: -32001, message: 'This connection is read only. Reconnect and allow changes to use ' + t.name + '.' } }, 403,
          { 'www-authenticate': `Bearer error="insufficient_scope", scope="wedding:read wedding:write", resource_metadata="${RESOURCE_METADATA_URL}"` });
        if (ev.plan !== 'full') return ok(text(NEEDS_FULL, true));
        const args = m.params?.arguments && typeof m.params.arguments === 'object' ? m.params.arguments : {};
        const t1 = Date.now();
        const count = async (good: boolean) => { // the wedding's usage, kept across rotate and disconnect
          log({ mcp: ev.id, tool: t.name, ms: Date.now() - t1, ok: good });
          await env.DB.prepare('UPDATE events SET mcp_calls = mcp_calls + 1, mcp_first_at = COALESCE(mcp_first_at, ?) WHERE id=?').bind(now(), ev.id).run();
        };
        try {
          const two = t.cls === 'sensitive' || !!t.ask, { confirm, ...rest } = args, argsHash = two ? await sha256(canon(rest)) : '';
          if (t.ask && confirm === undefined) { // nothing to dry-run: the preview is the request itself
            const c = await mintConfirm(env, 600, { event_id: ev.id, tool: t.name, args_hash: argsHash, fp: '' });
            return ok(text({ preview: { will_delete: t.name.slice(7), id: rest.id }, confirm: c, next: NEXT }));
          }
          const r = await t.call(two ? rest : args, ev); // may refuse with an HttpError, reported below like a handler error
          let body = r.body as Record<string, unknown> | undefined;
          if (two && confirm === undefined) body = { ...body, dry: true };
          else if (two) { // claim first: a mismatch still uses the confirm up
            const row = typeof confirm === 'string' && confirm.length <= 100 ? await claim(env, await secretHash(env, 'confirm:' + confirm), 'confirm') : null;
            if (!row || row.event_id !== ev.id || row.tool !== t.name || row.args_hash !== argsHash) fail(409, 'plan_changed', STALE);
            if (!t.ask) body = { ...body, fp: row!.fp }; // the handler refuses if the plan it would run now has another fingerprint
          }
          const inner = new Request(env.APP_URL + r.path, { method: r.method, headers: { 'content-type': 'application/json', ...r.headers }, body: body === undefined ? undefined : JSON.stringify(body) });
          const res = await handleApi(inner, env, ev), j: any = await res.json();
          await count(res.ok);
          if (two && confirm === undefined && res.ok) {
            const c = await mintConfirm(env, 600, { event_id: ev.id, tool: t.name, args_hash: argsHash, fp: j.fp });
            return ok(text({ preview: strip(j.preview), confirm: c, next: NEXT }));
          }
          // the handler's own sentence, so the model can fix its input or tell the couple
          return ok(res.ok ? text(strip({ ...(t.out ? await t.out(j) : j), ...r.extra })) : text(`${j.message} (${j.error}, HTTP ${res.status})`, true));
        } catch (e) { if (e instanceof HttpError) { await count(false); return ok(text(`${e.message} (${e.code}, HTTP ${e.status})`, true)); } throw e; }
      }
      default: return rpcErr(m.id, -32601, `Method not found: ${m.method}`);
    }
  } catch (e) { if (e instanceof HttpError) return rpcErr(null, -32000, e.message, e.status); throw e; }
}
