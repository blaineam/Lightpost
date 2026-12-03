// How the Helper's window reaches the owner's own Lightpost server. The window itself may only
// reach Cloudflare, GitHub and public DNS. A server on a name of the owner's own goes through two
// small commands of the program (helper-app/src-tauri/src/main.rs): one asks the owner, in a
// window of the system's own, whether the Helper may talk to that server, and the other makes
// the request, only to a server they allowed. This file is the page's side of that.

import { EdgeError, edgeOriginOf } from './helper-edge.mjs';

/**
 * @param {(command: string, args: object) => Promise<any>} invoke  the program's commands
 */
export function createEdgeNet(invoke) {
  return {
    /** Ask once per server; throws in the person's own language when they say no. */
    async allow(origin, say) {
      try {
        await invoke('edge_allow', {
          address: origin,
          title: say('Your Lightpost server'),
          message: say('Let the Helper send your admin key to {0}? Only say yes if this is your own Lightpost server.'),
          allow: say('Allow'),
          refuse: say('Not now'),
        });
      } catch {
        throw new EdgeError('You did not allow the Helper to talk to that server.', 'declined');
      }
    },

    /** A fetch that goes through the program: GET and POST with an admin key and a small JSON body. */
    async fetch(url, init = {}) {
      const target = new URL(url);
      const reply = await invoke('edge_request', {
        origin: target.origin,
        method: init.method ?? 'GET',
        path: `${target.pathname}${target.search}`,
        authorization: init.headers?.authorization ?? null,
        body: typeof init.body === 'string' ? init.body : null,
      });
      return new Response(reply.body, { status: reply.status, headers: reply.content_type ? { 'content-type': reply.content_type } : {} });
    },
  };
}

/** Which fetch to use for the owner's server, after asking permission when the program is the one asking. */
export async function reachEdge({ net, fetch, edgeUrl, say }) {
  if (!net) return fetch;
  const origin = edgeOriginOf(edgeUrl);
  if (origin) await net.allow(origin, say);
  return net.fetch;
}
