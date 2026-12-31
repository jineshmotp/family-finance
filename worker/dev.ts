import { exportJWK, createLocalJWKSet, generateKeyPair, SignJWT, type JWTVerifyGetKey } from 'jose';
import { PEOPLE, PERSON_IDS } from '../src/data/funds';
import { emptyState } from '../src/lib/validate';
import { sampleState } from '../src/data/sample';
import type { PersonId } from '../src/lib/types';
import { handle, type Env } from './api';
import { readMeta, replaceAll } from './data';

/**
 * Test sign-in for this Mac. Used only by wrangler.dev.jsonc; the real service (index.ts) never imports it.
 * It signs its own tokens and sends them through the same checks as the real ones.
 */
const TEAM = 'https://local-test.cloudflareaccess.com';
const AUD = 'local-test';
const EMAILS: Record<PersonId, string> = { jinesh: 'test-user-1@example.test', keerthi: 'test-user-2@example.test' };
const COOKIE = 'ff_test_user';

let ready: Promise<{ sign: (email: string) => Promise<string>; keys: JWTVerifyGetKey }> | undefined;
const signer = () =>
  (ready ??= (async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    return {
      keys: createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'local', alg: 'RS256' }] }),
      sign: email =>
        new SignJWT({ email, type: 'app' })
          .setProtectedHeader({ alg: 'RS256', kid: 'local' })
          .setIssuer(TEAM)
          .setAudience(AUD)
          .setIssuedAt()
          .setExpirationTime('1m')
          .sign(privateKey)
    };
  })());

const page = (who?: PersonId, said = '') =>
  new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Test sign-in</title><style>
:root{color-scheme:light dark;font:17px/1.5 system-ui;background:light-dark(#f3f5f8,#0f1624);color:light-dark(#172133,#eef2f8)}
main{max-width:26rem;margin:12vh auto;padding:0 1rem}form{display:grid;gap:.75rem;margin:1.5rem 0}
button{font:inherit;font-weight:650;min-height:52px;border-radius:26px;border:2px solid light-dark(#1e3a66,#e3eaf6);background:light-dark(#1e3a66,#e3eaf6);color:light-dark(#fff,#172133);cursor:pointer}
button.plain{background:none;color:inherit}</style>
<main><h1>Test sign-in</h1><p>For trying the site on this Mac with sample figures. The real site uses Cloudflare Access and has no page like this.</p>
${said ? `<p role="status"><b>${said}</b></p>` : ''}
<form method="post" action="/dev/sign-in">${PERSON_IDS.map(
      (p, i) => `<button name="who" value="${p}">Test user ${i + 1}, opens as ${PEOPLE[p]}</button>`
    ).join('')}</form>
<p>To see both at once, open this page again in a private window and pick the other one.</p>
${who ? `<form method="post" action="/dev/reset"><button class="plain">Put the sample figures back</button></form><form method="post" action="/dev/empty"><button class="plain">Start empty, as on the first day</button></form>` : ''}</main></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  );

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    // Even if this were put online by mistake, it answers nowhere but here.
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return new Response('Test version, this Mac only', { status: 403 });

    const cookie = new RegExp(`(?:^|;\\s*)${COOKIE}=(\\w+)`).exec(request.headers.get('Cookie') ?? '')?.[1];
    const who = PERSON_IDS.find(p => p === cookie);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const fill = async (person: PersonId, state = sampleState(today)) => {
      const { revision } = await readMeta(env.DB, today, person);
      await replaceAll(env.DB, crypto.randomUUID(), revision, state, person);
    };

    if (url.pathname.startsWith('/dev/')) {
      if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) return new Response('Refused', { status: 403 });
      if (url.pathname === '/dev/sign-in' && request.method === 'POST') {
        const form = await request.formData();
        const person = PERSON_IDS.find(p => p === form.get('who'));
        if (!person) return page(who);
        return new Response(null, {
          status: 303,
          headers: { Location: '/', 'Set-Cookie': `${COOKIE}=${person}; Path=/; HttpOnly; SameSite=Strict` }
        });
      }
      if (url.pathname === '/dev/reset' && request.method === 'POST' && who) {
        await fill(who);
        return page(who, 'The sample figures are back.');
      }
      if (url.pathname === '/dev/empty' && request.method === 'POST' && who) {
        await fill(who, emptyState(today));
        return page(who, 'The record is empty now, as on the first day.');
      }
      if (url.pathname === '/dev/sign-out')
        return new Response(null, { status: 303, headers: { Location: '/dev/sign-in', 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0` } });
      return page(who);
    }

    const { sign, keys } = await signer();
    const headers = new Headers(request.headers);
    headers.delete('Cf-Access-Jwt-Assertion');
    if (who) {
      headers.set('Cf-Access-Jwt-Assertion', await sign(EMAILS[who]));
      if (!(await env.DB.prepare('SELECT 1 FROM meta').first())) await fill(who);
    }
    return handle(
      new Request(request, { headers }),
      { DB: env.DB, TEAM_DOMAIN: TEAM, POLICY_AUD: AUD, MEMBERS: PERSON_IDS.map(p => `${p}:${EMAILS[p]}`).join(',') },
      { keys, signIn: '/dev/sign-in', signOut: '/dev/sign-out', notice: 'Test version with sample figures.' }
    );
  }
} satisfies ExportedHandler<Env>;
