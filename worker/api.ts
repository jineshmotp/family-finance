import type { JWTVerifyGetKey } from 'jose';
import type { ErrorReply, PollReply, Problem } from '../src/lib/api';
import type { PersonId } from '../src/lib/types';
import { Invalid, readId, readOp, readState } from '../src/lib/validate';
import { change, Conflict, readAll, readMeta, replaceAll } from './data';
import { Denied, identify, type AccessConfig } from './identity';

export interface Env extends AccessConfig {
  DB: D1Database;
}
export interface Setup {
  keys?: JWTVerifyGetKey;
  signIn: string;
  signOut: string;
  notice?: string;
}

const HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin'
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });
const problem = (status: number, error: Problem, message: string, more: Partial<ErrorReply> = {}) =>
  reply({ error, message, ...more } satisfies ErrorReply, status);

/** Today where the household lives. */
const todayInIndia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

const MB = 1024 * 1024;

/** Reads the body while counting, so a wrong Content-Length cannot get a huge one through. */
async function readJson(request: Request, max: number): Promise<Record<string, unknown>> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of request.body ?? []) {
    size += (part as Uint8Array).byteLength;
    if (size > max) throw new Invalid('This is too large');
    parts.push(part as Uint8Array);
  }
  try {
    const value = JSON.parse(await new Blob(parts).text());
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    // Said below.
  }
  throw new Invalid('This is not readable');
}

/** A write must come from this site's own page. Another site cannot set the header or the content type without asking first, and nothing here says yes. */
function fromThisSite(request: Request): boolean {
  const site = request.headers.get('Sec-Fetch-Site');
  return (
    request.headers.get('Origin') === new URL(request.url).origin &&
    (site === null || site === 'same-origin') &&
    request.headers.get('X-Family-Finance') === '1' &&
    /^application\/json\b/i.test(request.headers.get('Content-Type') ?? '')
  );
}

async function route(request: Request, env: Env, setup: Setup): Promise<Response> {
  const url = new URL(request.url);
  const me: PersonId = await identify(request, env, setup.keys);
  const today = todayInIndia();
  const where = `${request.method} ${url.pathname}`;

  if (where === 'GET /api/state') {
    const { revision } = await readMeta(env.DB, today, me);
    if (url.searchParams.get('since') === String(revision)) return reply({ revision, me, unchanged: true } satisfies PollReply);
    const all = await readAll(env.DB);
    return reply({ ...all, me, signOut: setup.signOut, notice: setup.notice } satisfies PollReply);
  }

  if (request.method !== 'POST') return problem(404, 'failed', 'There is nothing here');
  if (!fromThisSite(request)) return problem(403, 'refused', 'This change did not come from the site itself');
  // Changes waiting on a shared device must not go in under the other person's name.
  if (request.headers.get('X-Person') !== me) return problem(409, 'other_person', 'Someone else is signed in now');

  if (where === 'POST /api/change') {
    const body = await readJson(request, 64 * 1024);
    const { startMonth } = await readMeta(env.DB, today, me);
    const op = readOp(body.op, { startMonth, today });
    if (!Number.isSafeInteger(body.base)) throw new Invalid('Version is not valid');
    return reply(await change(env.DB, readId(body.id), body.base as number, op, me));
  }
  if (where === 'POST /api/restore') {
    const body = await readJson(request, 10 * MB);
    const state = readState(body.state, today);
    if (!Number.isSafeInteger(body.revision)) throw new Invalid('Version is not valid');
    await readMeta(env.DB, today, me);
    await replaceAll(env.DB, readId(body.id), body.revision as number, state, me);
    return reply({ ok: true });
  }
  return problem(404, 'failed', 'There is nothing here');
}

export async function handle(request: Request, env: Env, setup: Setup): Promise<Response> {
  try {
    return await route(request, env, setup);
  } catch (e) {
    if (e instanceof Denied) {
      if (e.reason === 'signed_out') return problem(401, 'signed_out', 'Please sign in', { signIn: setup.signIn });
      if (e.reason === 'not_allowed')
        return problem(403, 'not_allowed', 'This email is not one of the two people here', { signIn: setup.signOut });
      return problem(503, 'not_set_up', 'Sign-in has not been set up on the server');
    }
    if (e instanceof Invalid) return problem(400, 'refused', e.message);
    if (e instanceof Conflict) return problem(409, 'conflict', 'This was changed in the meantime', { current: e.current });
    // Only the kind of error: a message could repeat someone's figures in the log.
    console.error('Request failed', e instanceof Error ? e.name : 'unknown');
    return problem(500, 'failed', 'The server could not do this');
  }
}
