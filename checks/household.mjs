// One household on its own: the built service in Cloudflare's local runtime, an empty database, and a stand-in for
// Cloudflare Access that signs tokens with its own key. Nothing here is part of the site.
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';

const root = join(import.meta.dirname, '..');
export const TEAM = 'https://test-team.cloudflareaccess.com';
export const AUD = 'test-audience';
export const EMAILS = { jinesh: 'one@example.test', keerthi: 'two@example.test' };
const MEMBERS = `jinesh:${EMAILS.jinesh},keerthi:${EMAILS.keerthi}`;

const pair = await generateKeyPair('RS256');
const jwks = { keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }] };
export const token = (email, { aud = AUD, iss = TEAM, exp = '5m', key = pair.privateKey, claims = { type: 'app' }, kid = 'k1' } = {}) =>
  new SignJWT({ email, ...claims }).setProtectedHeader({ alg: 'RS256', kid }).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(key);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

export async function startHousehold({ vars = {}, script = 'dist-service/index.js', oldData } = {}) {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: [{ type: 'ESModule', path: 'index.js', contents: await readFile(join(root, script), 'utf8') }],
    modulesRoot: root,
    compatibilityDate: '2026-12-17',
    d1Databases: { DB: 'test' },
    bindings: { TEAM_DOMAIN: TEAM, POLICY_AUD: AUD, MEMBERS, ...vars },
    // The only address the service may call.
    outboundService: async request =>
      request.url === `${TEAM}/cdn-cgi/access/certs` ? Response.json(jwks) : new Response('Blocked', { status: 599 })
  }));
  const db = await mf.getD1Database('DB');
  for (const file of (await readdir(join(root, 'migrations'))).sort()) {
    const sql = (await readFile(join(root, 'migrations', file), 'utf8')).replace(/^--.*$/gm, '');
    for (const part of sql.split(';')) if (part.trim()) await db.prepare(part).run();
    // A database already in use when the next migration comes.
    if (file.startsWith('0001')) await oldData?.(db);
  }

  const house = { mode: 'ok', db, requests: 0 };
  const rules = await readFile(join(root, 'dist/_headers'), 'utf8').catch(() => '');
  const siteHeaders = Object.fromEntries([...rules.matchAll(/^ {2}([\w-]+): (.*)$/gm)].map(m => [m[1], m[2]]));

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, house.url);
      const who = /(?:^|;\s*)who=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
      if (!url.pathname.startsWith('/api/')) {
        const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname);
        const body = await readFile(join(root, 'dist', path)).catch(() => null);
        res.writeHead(body ? 200 : 404, { ...siteHeaders, 'Content-Type': TYPES[extname(path)] ?? 'text/plain' });
        return res.end(body ?? 'Not found');
      }
      house.requests += 1;
      if (house.mode === 'down') return req.socket.destroy();
      if (house.mode === 'expired') {
        res.writeHead(302, { Location: `${TEAM}/cdn-cgi/access/login` });
        return res.end();
      }
      const parts = [];
      for await (const part of req) parts.push(part);
      const headers = new Headers(Object.entries(req.headers).filter(([k]) => !['connection', 'host', 'content-length', 'cf-access-jwt-assertion'].includes(k)));
      if (who) headers.set('Cf-Access-Jwt-Assertion', await token(EMAILS[who] ?? who));
      const reply = await mf.dispatchFetch(url.href, { method: req.method, headers, body: parts.length ? Buffer.concat(parts) : undefined, redirect: 'manual' });
      const body = Buffer.from(await reply.arrayBuffer());
      // The change went through, but the answer never arrives.
      if (house.mode === 'lose-answers' && req.method === 'POST') return req.socket.destroy();
      res.writeHead(reply.status, Object.fromEntries(reply.headers));
      res.end(body);
    } catch (e) {
      if (!res.headersSent) res.writeHead(500);
      res.end(String(e));
    }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  house.url = `http://127.0.0.1:${server.address().port}/`;

  /** Straight to the service, with the headers the site itself would send. */
  house.api = async (path, { as = 'jinesh', jwt, body, headers = {} } = {}) => {
    const h = {
      ...(body !== undefined && {
        Origin: 'http://family.test', 'Content-Type': 'application/json', 'X-Family-Finance': '1', 'X-Person': as
      }),
      ...headers
    };
    const t = jwt === undefined ? await token(EMAILS[as]) : jwt;
    if (t) h['Cf-Access-Jwt-Assertion'] = t;
    for (const k of Object.keys(h)) if (h[k] === null) delete h[k];
    const r = await mf.dispatchFetch(`http://family.test${path}`, {
      method: body === undefined ? 'GET' : 'POST', headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
    });
    return { status: r.status, headers: r.headers, body: await r.json() };
  };
  house.fill = async state => {
    const { body } = await house.api('/api/state');
    const r = await house.api('/api/restore', { body: { id: crypto.randomUUID(), revision: body.revision, state } });
    if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  };
  house.stop = async () => {
    server.closeAllConnections();
    server.close();
    await mf.dispose();
  };
  return house;
}
