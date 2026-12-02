// Add an OAuth client for the AI connector.
// Usage: npm run oauth:client -- --name Muse --redirect https://example.com/cb [--redirect ...] [--local]
// Prints the client id and secret once. With PEPPER in the environment (never printed) the secret is stored as the
// worker's keyed hash; without it, as 'sha256:<hex>', which the worker also accepts (the live PEPPER can't be read back).
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
let name = '', local = false;
const redirects = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--name') name = args[++i] ?? '';
  else if (args[i] === '--redirect') redirects.push(args[++i] ?? '');
  else if (args[i] === '--local') local = true;
  else die('Unknown option ' + args[i]);
}
function die(m) { console.error(m); process.exit(1); }
if (!name.trim() || !redirects.length) die('Usage: oauth-client --name <name> --redirect <url> [--redirect <url>] [--local]');
const pepper = process.env.PEPPER;

for (const r of redirects) {
  let u;
  try { u = new URL(r); } catch { die('Not a URL: ' + r); }
  if (r.includes('#')) die('Redirect URL must not have a fragment: ' + r);
  if (u.username || u.password) die('Redirect URL must not contain a username or password: ' + r);
  const loopback = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  if (u.protocol !== 'https:' && !loopback) die('Redirect URL must be https (or http://localhost): ' + r);
}

// same alphabet as src/worker/lib.ts genCode / randId, same hash as secretHash: hmacHex(PEPPER, 'oauth:' + value)
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', B32 = '0123456789abcdefghijklmnopqrstuv';
const genCode = n => { const o = []; while (o.length < n) for (const b of randomBytes(n * 2)) if (b < 248 && o.length < n) o.push(ALPHA[b % 31]); return o.join(''); };
const randId = n => Array.from(randomBytes(n), b => B32[b & 31]).join('');
const hmacHex = (secret, msg) => createHmac('sha256', secret).update(msg).digest('hex');

const id = randId(16), secret = genCode(32);
const hash = pepper ? hmacHex(pepper, 'oauth:' + secret) : 'sha256:' + createHash('sha256').update(secret).digest('hex');
const q = s => "'" + String(s).replaceAll("'", "''") + "'";
const sql = `INSERT INTO oauth_clients (id, name, secret_hash, redirect_uris, created_at) VALUES (${q(id)}, ${q(name.trim())}, ${q(hash)}, ${q(JSON.stringify(redirects))}, ${Math.floor(Date.now() / 1000)})`;
const r = spawnSync('npx', ['wrangler', 'd1', 'execute', 'toastroll', local ? '--local' : '--remote', '--command', sql], { stdio: ['ignore', 'ignore', 'inherit'] });
if (r.status !== 0) die('wrangler failed; no client was added.');
console.log(`Client added (${local ? 'local' : 'remote'}).\nclient_id:     ${id}\nclient_secret: ${secret}\nThe secret is shown once.`);
