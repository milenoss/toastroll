// Jev (TypeSafe) for Replay: two cheap judgments per photo that a timestamp can't make.
// Is it an accidental shot? And which moment does it look like? Replay uses the guess only where the time can't place the photo.
// Runs after the upload is answered (waitUntil) or from cron; never slows or fails an upload. Plain fetch, like draft.ts.
import { type Env, type Event, r2, hourly, imageSize } from './lib';

const URL_ = 'https://api.typesafe.ai/v1/systemone', MODEL = 'jev-1.14.0', MIN = 280, MAX = 1568, FIT = 0.7, P = 0.7;
const log = (o: unknown) => console.log(JSON.stringify(o));

const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
// Jev favours the first Choice option, so the order changes on every call
export const shuffled = <X>(a: X[]) => { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };

export const jevReady = (env: Env, ev: Event) => !!env.TYPESAFE_API_KEY && !!ev.jev_on && ev.plan === 'full';

export async function judgePhoto(env: Env, ev: Event, photoId: string) {
  if (!jevReady(env, ev)) return;
  const DB = env.DB;
  const p = await DB.prepare('SELECT id, thumb_key, content_type FROM photos WHERE id=? AND event_id=?').bind(photoId, ev.id).first<{ id: string; thumb_key: string | null; content_type: string }>();
  if (!p?.thumb_key || !p.content_type.startsWith('image/')) return;
  try { await hourly(env, 'jev:' + ev.id, 1000); } catch { return log({ jev: ev.id, photo: p.id, ok: false, skip: 'hourly' }); }
  const t0 = Date.now();
  try {
    const res = await r2(env, 'GET', p.thumb_key);
    if (!res.ok) return log({ jev: ev.id, photo: p.id, ok: false, skip: 'thumb ' + res.status });
    const img = new Uint8Array(await res.arrayBuffer()), d = img[0] === 0xff && img[1] === 0xd8 ? imageSize(img) : null; // from the JPEG header: the browser's numbers are not trusted
    if (!d || d[0] < MIN || d[1] < MIN || d[0] > MAX || d[1] > MAX) { // never fits: mark done so cron stops picking it
      await DB.prepare('UPDATE photos SET jev_v=2 WHERE id=? AND event_id=?').bind(p.id, ev.id).run();
      return log({ jev: ev.id, photo: p.id, ok: false, skip: 'size' });
    }

    const ms = (await DB.prepare('SELECT id, title, place FROM moments WHERE event_id=? AND buffer=0').bind(ev.id).all<{ id: string; title: string; place: string | null }>()).results;
    const ask = ms.length >= 1 && ms.length <= 200, ref = crypto.randomUUID(); // the image is referenced once, in state: each mention is billed again
    const questions: Record<string, unknown> = {
      junk: { type: 'noul', instructions: 'The photo is an accidental shot: pocket, floor, ceiling, blur with no subject, black or white frame, a screenshot, or not a scene from an event.',
        criteria: { true: 'An accidental or unusable shot', false: 'People, a place, food, decoration, a document or anything a guest meant to photograph' } },
      ...(ask && {
        moment: { type: 'choice', instructions: 'Which moment of this wedding day does the photo show?', criteria: Object.fromEntries(shuffled(ms).map(m => [m.id, m.place ? `${m.title}, ${m.place}` : m.title])) },
        fits: { type: 'noul', instructions: 'The photo clearly shows one of the moments of this wedding day: ' + ms.map(m => m.title).join('; ') + '.' },
      }),
    };
    const r = await fetch(URL_, {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { authorization: 'Bearer ' + env.TYPESAFE_API_KEY, 'content-type': 'application/json', 'TypeSafe-Danger-Zone-Images': 'true' },
      body: JSON.stringify({ model: MODEL, state: { photo: ref }, questions, assets: { [ref]: { type: 'image', format: 'jpg', data_base64: b64(img) } } }),
    });
    if (!r.ok) return log({ jev: ev.id, photo: p.id, ms: Date.now() - t0, ok: false, status: r.status });
    const j: any = await r.json(), a = j.answers ?? {};
    const junk = typeof a.junk?.noul === 'number' ? a.junk.noul : null;
    const fits = a.fits?.noul, choice = a.moment?.choice, pc = choice ? a.moment?.probabilities?.[choice] : undefined;
    const guess = ask && fits >= FIT && pc >= P && ms.some(m => m.id === choice) ? choice : null;
    if (junk === null) return log({ jev: ev.id, photo: p.id, ms: Date.now() - t0, ok: false, status: 'empty' }); // no answer: left unjudged, so cron tries again
    // a photo the couple kept (-1) stays kept
    await DB.prepare('UPDATE photos SET jev_junk=CASE WHEN jev_junk=-1 THEN -1 ELSE ?1 END, jev_moment=?2, jev_v=2 WHERE id=?3 AND event_id=?4').bind(junk, guess, p.id, ev.id).run();
    log({ jev: ev.id, photo: p.id, ms: Date.now() - t0, ok: true, input_tokens: j.usage?.input_tokens, junk, ...(ask && { fits, p: pc }) });
  } catch (e) { log({ jev: ev.id, photo: p.id, ms: Date.now() - t0, ok: false, status: (e as Error).name }); } // timeout or network: cron tries again
}
