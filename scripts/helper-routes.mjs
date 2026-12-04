// What the Helper page asks for, as plain functions. The page never talks to a server:
// inside the app these run in its own window, with the owner's tokens used for one
// request and never kept. Nothing here touches the disk, the network or a window
// directly; each is passed in, so the same code runs in the app and in tests.

import { createTranslator, matchLanguage } from '../engine/i18n.js';
import { checkDomain, detectProvider } from '../studio/js/domain.js';
import { createGitHub, parseRepo } from '../studio/js/github.js';
import { createCloudflare } from './cloudflare.mjs';
import { deployEdge, readInbox, selfTest } from './helper-edge.mjs';
import { reachEdge } from './helper-edge-net.mjs';
import { problemsIn, publishFolder, readFolder } from './helper-folder.mjs';
import { SetupError, searchDomains, setUp } from './helper-setup.mjs';
import { HELPER_LOCALES } from './locales-helper.mjs';

/** The words in a language the Helper speaks, falling back to English. */
/** The message in the person's language, then what Cloudflare itself said (in its own words) when there is something. */
export const describe = (error, say) => `${say(error.message)}${error.detail && error.detail !== error.message ? ` (${error.detail})` : ''}`;

export const speak = (lang) => createTranslator(HELPER_LOCALES[matchLanguage(lang)] ?? {});

/**
 * @param {object} deps
 * @param {typeof fetch} deps.fetch        the network, for Cloudflare, GitHub and DNS lookups
 * @param {object} deps.files              reads a folder, see helper-folder.mjs
 * @param {{allow: Function, fetch: Function}} [deps.edgeNet]  how to reach the owner's own server when the window may not (see helper-edge-net.mjs)
 * @param {() => Promise<string>} deps.edgeSource  the text of the edge Worker (edge/worker.js) to upload
 * @param {(input: {folder: string, dir: string, raw: object, site: object, read: Function}) => Promise<string>} deps.preview
 *        builds the folder's website for looking at and says where to look
 */
/** An update's plan with its setting names in the person's own language. */
const sayPlan = (result, say) => (result.plan ? { ...result, plan: Object.fromEntries(Object.entries(result.plan).map(([key, value]) => [key, Array.isArray(value) ? value.map((x) => say(x)) : value])) } : result);

export function createRoutes({ fetch, files, preview, edgeSource, edgeNet = null, wait, tries, dnsTries }) {
  /** Answer with one result, or with the error in the person's own language. */
  const answer = async (body, work) => {
    try {
      return await work(speak(body.lang));
    } catch (error) {
      return { error: describe(error, speak(body.lang)) };
    }
  };

  /** Stream messages to `send`; whatever happens the last one is a result or an error. */
  const stream = async (body, send, work) => {
    const say = speak(body.lang);
    try {
      send({ result: await work(say) });
    } catch (error) {
      send({ error: describe(error, say) });
    }
  };

  return {
    search: (body) => answer(body, async () => ({
      results: await searchDomains(createCloudflare({ token: String(body.cloudflareToken ?? ''), fetch }), body.name),
    })),

    setup: (body, send) => stream(body, send, async (say) => {
      const repo = parseRepo(body.repo);
      return setUp({
        cloudflare: body.cloudflareToken ? createCloudflare({ token: String(body.cloudflareToken), fetch }) : null,
        github: createGitHub({ token: String(body.githubToken ?? ''), repo: repo || 'x/x', fetch }),
        repo,
        domain: body.domain,
        buy: body.buy ? { contact: body.buy.contact, expectCents: body.buy.expectCents } : null,
        replace: body.replace === true,
        report: (report) => send({ report: say(report) }),
        guide: (guide) => send({ guide: { ...guide, provider: { ...guide.provider, where: guide.provider.where ? say(guide.provider.where) : guide.provider.where }, steps: guide.steps.map((step) => say(step)) } }),
        detect: (host) => detectProvider(host, fetch),
        check: (host, owner) => checkDomain(host, owner, fetch),
        wait,
        tries,
        dnsTries,
      });
    }),

    edgeDeploy: (body, send) => stream(body, send, async (say) => sayPlan(await deployEdge({
      cloudflare: createCloudflare({ token: String(body.cloudflareToken ?? ''), fetch }),
      source: await edgeSource(),
      siteOrigins: body.siteOrigins,
      adminOrigins: body.adminOrigins,
      domain: body.domain,
      webhookUrl: body.webhookUrl,
      retentionDays: body.retentionDays,
      forget: body.forget === true,
      confirm: body.confirm === true,
      newsletter: body.newsletter,
      members: body.members,
      rotateKey: body.rotateKey === true,
      report: (report) => send({ report: say(report) }),
    }), say)),

    edgeInbox: (body) => answer(body, async (say) => readInbox({ fetch: await reachEdge({ net: edgeNet, fetch, edgeUrl: body.edgeUrl, say }), edgeUrl: body.edgeUrl, key: body.adminKey, action: body.action, id: body.id, message: body.message, to: body.to, email: body.email, members: body.members })),

    edgeTest: (body) => answer(body, async (say) => selfTest({ fetch: await reachEdge({ net: edgeNet, fetch, edgeUrl: body.edgeUrl, say }), edgeUrl: body.edgeUrl, key: body.adminKey, dns: fetch })),

    folderBuild: (body) => answer(body, async (say) => {
      const folder = await readFolder(body.folder, files);
      const url = await preview({ folder: body.folder, ...folder });
      return { url, issues: problemsIn(folder.site).map((x) => ({ ...x, message: say(x.message) })) };
    }),

    /** How the build GitHub runs after a publish is going: building, live or failed. */
    folderStatus: (body) => answer(body, async () => {
      const commit = String(body.commit ?? '');
      if (!/^[0-9a-f]{7,40}$/i.test(commit)) throw new SetupError('That is not a commit the Helper can look up.', 'commit');
      const repo = parseRepo(body.repo);
      const { state, url } = await createGitHub({ token: String(body.githubToken ?? ''), repo: repo || 'x/x', fetch }).deployment(commit);
      return { state, url };
    }),

    folderPublish: (body, send) => stream(body, send, async (say) => {
      const repo = parseRepo(body.repo);
      return publishFolder({
        github: createGitHub({ token: String(body.githubToken ?? ''), repo: repo || 'x/x', fetch }),
        folder: body.folder,
        files,
        confirm: body.confirm === true,
        report: (report) => send({ report: say(report) }),
      });
    }),
  };
}

/** The route a request path names, so a page can ask by address as it did before. */
export const ROUTE_NAMES = {
  '/api/search': 'search',
  '/api/setup': 'setup',
  '/api/edge/deploy': 'edgeDeploy',
  '/api/edge/inbox': 'edgeInbox',
  '/api/edge/test': 'edgeTest',
  '/api/folder/build': 'folderBuild',
  '/api/folder/publish': 'folderPublish',
  '/api/folder/status': 'folderStatus',
};
