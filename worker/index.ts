import { handle, type Env } from './api';

/** The real service. Everyone must come through Cloudflare Access. There is no other way in. */
export default {
  fetch: (request, env) => handle(request, env, { signIn: '/', signOut: '/cdn-cgi/access/logout' })
} satisfies ExportedHandler<Env>;
