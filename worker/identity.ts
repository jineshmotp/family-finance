import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { PERSON_IDS } from '../src/data/funds';
import type { PersonId } from '../src/lib/types';

/** Set in Cloudflare, never in the code. See README. */
export interface AccessConfig {
  /** https://<team>.cloudflareaccess.com */
  TEAM_DOMAIN?: string;
  /** The Application Audience (AUD) tag. */
  POLICY_AUD?: string;
  /** "jinesh:<email>,keerthi:<email>" */
  MEMBERS?: string;
}

export class Denied extends Error {
  constructor(readonly reason: 'signed_out' | 'not_allowed' | 'not_set_up') {
    super(reason);
  }
}

/** Exactly the two people, each with one email of their own. Anything else is treated as not set up. */
export function readMembers(value: string | undefined): Map<string, PersonId> {
  const members = new Map<string, PersonId>();
  for (const part of (value ?? '').split(',')) {
    const [who, email, more] = part.split(':').map(s => s.trim().toLowerCase());
    const person = PERSON_IDS.find(p => p === who);
    if (!person || more !== undefined || !/^[^\s@]+@[^\s@]+$/.test(email ?? '')) throw new Denied('not_set_up');
    members.set(email, person);
  }
  if (members.size !== PERSON_IDS.length || new Set(members.values()).size !== PERSON_IDS.length) throw new Denied('not_set_up');
  return members;
}

const keySets = new Map<string, JWTVerifyGetKey>();
function accessKeys(team: string): JWTVerifyGetKey {
  let keys = keySets.get(team);
  if (!keys) keySets.set(team, (keys = createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`))));
  return keys;
}

/** Checks the Cloudflare Access token on this request and says which of the two people it is. Refuses by default. */
export async function identify(request: Request, env: AccessConfig, keys?: JWTVerifyGetKey): Promise<PersonId> {
  const { TEAM_DOMAIN: team, POLICY_AUD: audience } = env;
  if (!audience || !team || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(team)) throw new Denied('not_set_up');
  const members = readMembers(env.MEMBERS);

  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) throw new Denied('signed_out');
  let payload;
  try {
    ({ payload } = await jwtVerify(token, keys ?? accessKeys(team), {
      issuer: team,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'email']
    }));
  } catch (e) {
    // The keys could not be fetched: not the person's fault, so do not say they are signed out.
    if (!(e instanceof errors.JOSEError) || e instanceof errors.JWKSTimeout) throw e;
    if (e.code === 'ERR_JOSE_GENERIC') throw e;
    throw new Denied('signed_out');
  }
  const person = typeof payload.email === 'string' ? members.get(payload.email.toLowerCase()) : undefined;
  if (!person || payload.type !== 'app') throw new Denied('not_allowed');
  return person;
}
