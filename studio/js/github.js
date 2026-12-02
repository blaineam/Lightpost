// Publishing straight from the browser to the owner's own repository using the
// GitHub REST API. There is no Lightpost server in the middle.

import { MEDIA_PATH } from '../../engine/model.js';

const API = 'https://api.github.com';
const SITE = 'content/site.json';

export class GitHubError extends Error {
  constructor(message, { status = 0, code = '' } = {}) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
    this.code = code;
  }
}

export function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function fromBase64(text) {
  return Uint8Array.from(atob(text.replace(/\s/g, '')), (c) => c.charCodeAt(0));
}

/** Accepts "owner/repo", a repository URL or a .git address. */
export function parseRepo(value) {
  const m = /^(?:(?:https?:\/\/)?github\.com\/|git@github\.com:)?([\w-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(String(value ?? '').trim());
  return m ? `${m[1]}/${m[2]}` : '';
}

/** Guess the repository from a github.io address. */
export function guessRepo(location) {
  const m = /^([\w-]+)\.github\.io$/i.exec(location.hostname);
  if (!m) return '';
  const first = location.pathname.split('/').filter(Boolean)[0];
  return `${m[1]}/${first && first !== 'studio' ? first : `${m[1]}.github.io`}`;
}

/** GitHub's new-token page, pre-filled with the least access publishing needs. */
export function tokenUrl() {
  const query = new URLSearchParams({
    name: 'Lightpost website editor',
    description: 'Lets the Lightpost editor publish my website. Choose "Only select repositories" and pick the website repository.',
    expires_in: '366',
    contents: 'write',
    pages: 'write',
    actions: 'write',
  });
  return `https://github.com/settings/personal-access-tokens/new?${query}`;
}

export function createGitHub({ token, repo, branch = '', fetch = globalThis.fetch.bind(globalThis) }) {
  let targetBranch = branch;

  async function call(path, { method = 'GET', body } = {}) {
    let response;
    try {
      response = await fetch(`${API}/repos/${repo}${path}`, {
        method,
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body && { 'Content-Type': 'application/json' }),
        },
        ...(body && { body: JSON.stringify(body) }),
      });
    } catch {
      throw new GitHubError('Could not reach GitHub. Check your internet connection and try again.', { code: 'offline' });
    }
    const data = response.status === 204 ? null : await response.json().catch(() => null);
    if (response.ok) return data;
    const status = response.status;
    const detail = data?.message ?? '';
    let message = `GitHub said: ${detail || status}`;
    let code = '';
    if (status === 401) {
      message = 'GitHub did not accept the access token. It may have expired: make a new one and connect again.';
      code = 'auth';
    } else if ((status === 403 || status === 429) && /rate limit/i.test(detail)) {
      message = 'GitHub is asking us to slow down. Wait a few minutes and try again.';
      code = 'rate';
    } else if (status === 403) {
      message = 'The token is not allowed to do that. Check it has “Contents: Read and write” for this repository.';
      code = 'permission';
    } else if (status === 404) {
      message = `GitHub could not find that in “${repo}”. Check the repository name and that the token includes this repository.`;
      code = 'missing';
    } else if (status === 409 || (status === 422 && /fast.forward/i.test(detail))) {
      message = 'The website changed on GitHub while you were publishing. Try again.';
      code = 'moved';
    }
    throw new GitHubError(message, { status, code });
  }

  async function head() {
    const ref = await call(`/git/ref/heads/${encodeURIComponent(targetBranch)}`);
    const commit = await call(`/git/commits/${ref.object.sha}`);
    return { commit: ref.object.sha, tree: commit.tree.sha };
  }

  async function snapshot(ref) {
    const at = ref ? { commit: ref, tree: (await call(`/git/commits/${ref}`)).tree.sha } : await head();
    const tree = await call(`/git/trees/${at.tree}?recursive=1`);
    if (tree.truncated) throw new GitHubError('This repository is too large to edit in the browser.', { code: 'large' });
    return { ...at, blobs: new Map(tree.tree.filter((x) => x.type === 'blob').map((x) => [x.path, x.sha])) };
  }

  const blobBytes = async (sha) => fromBase64((await call(`/git/blobs/${sha}`)).content);

  return {
    get branch() {
      return targetBranch;
    },

    /** Confirm the token works and can write. */
    async connect() {
      const info = await call('');
      if (info.permissions && !info.permissions.push) {
        throw new GitHubError('This token can look at the repository but cannot save to it.', { code: 'permission' });
      }
      targetBranch = targetBranch || info.default_branch;
      return { repo: info.full_name, branch: targetBranch, private: info.private };
    },

    /** The site as it exists on GitHub, now or at an earlier commit. */
    async load(ref) {
      const snap = await snapshot(ref);
      const sha = snap.blobs.get(SITE);
      if (!sha) throw new GitHubError('This repository does not look like a Lightpost website (content/site.json is missing). Create it from the Lightpost template.', { code: 'not-lightpost' });
      let site;
      try {
        site = JSON.parse(new TextDecoder().decode(await blobBytes(sha)));
      } catch (error) {
        if (error instanceof GitHubError) throw error;
        throw new GitHubError('content/site.json on GitHub is damaged. Use “Earlier versions” to restore a good one.', { code: 'damaged' });
      }
      return {
        site,
        siteSha: sha,
        commit: snap.commit,
        media: async (path) => {
          const blob = snap.blobs.get(`content/${path}`);
          return blob ? blobBytes(blob) : null;
        },
      };
    },

    /** The version stamp of the published document. */
    async siteSha() {
      return (await snapshot()).blobs.get(SITE) ?? '';
    },

    /**
     * Save site.json and its media as a single commit.
     * @param {object} input
     * @param {string[]} input.paths media paths the site uses
     * @param {(path: string) => Promise<Uint8Array|null>} input.read
     * @param {string} [input.expectedSha] refuse if someone else published since
     */
    async publish({ site, paths, read, expectedSha, message = 'Update website', onProgress = () => {} }) {
      const snap = await snapshot();
      const remote = snap.blobs.get(SITE) ?? '';
      if (expectedSha && remote !== expectedSha) {
        throw new GitHubError('Someone published from another device since you started editing.', { code: 'conflict' });
      }
      const wanted = new Set(paths.filter((p) => MEDIA_PATH.test(p)).map((p) => `content/${p}`));
      // Media names contain a hash of their bytes, so an existing name is current.
      const uploads = [...wanted].filter((p) => !snap.blobs.has(p));
      const entries = [];
      for (const [i, path] of uploads.entries()) {
        onProgress(`Uploading file ${i + 1} of ${uploads.length}…`);
        const bytes = await read(path.slice('content/'.length));
        if (!bytes) throw new GitHubError(`A file is missing on this device: ${path.slice('content/'.length)}. Add it again, then publish.`, { code: 'missing-media' });
        const blob = await call('/git/blobs', { method: 'POST', body: { content: toBase64(bytes), encoding: 'base64' } });
        entries.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      // Remove files the site no longer uses.
      for (const path of snap.blobs.keys()) {
        if (path.startsWith('content/') && MEDIA_PATH.test(path.slice(8)) && !wanted.has(path)) {
          entries.push({ path, mode: '100644', type: 'blob', sha: null });
        }
      }
      onProgress('Saving your website…');
      const document = await call('/git/blobs', {
        method: 'POST',
        body: { content: toBase64(new TextEncoder().encode(`${JSON.stringify(site, null, 2)}\n`)), encoding: 'base64' },
      });
      entries.push({ path: SITE, mode: '100644', type: 'blob', sha: document.sha });
      const tree = await call('/git/trees', { method: 'POST', body: { base_tree: snap.tree, tree: entries } });
      if (tree.sha === snap.tree) return { commit: snap.commit, siteSha: document.sha, unchanged: true };
      const commit = await call('/git/commits', { method: 'POST', body: { message, tree: tree.sha, parents: [snap.commit] } });
      // force:false makes GitHub reject this if the branch moved under us.
      await call(`/git/refs/heads/${encodeURIComponent(targetBranch)}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
      return { commit: commit.sha, siteSha: document.sha, unchanged: false };
    },

    async history(limit = 15) {
      const list = await call(`/commits?sha=${encodeURIComponent(targetBranch)}&path=${encodeURIComponent(SITE)}&per_page=${limit}`);
      return list.map((c) => ({ sha: c.sha, message: c.commit.message.split('\n')[0], date: c.commit.author.date }));
    },

    /** Is free hosting on, and on what address? Never throws for a repository without it. */
    async hosting() {
      let data;
      try {
        data = await call('/pages');
      } catch (error) {
        if (error.code === 'missing') return { enabled: false };
        throw error;
      }
      return {
        enabled: true,
        url: data.html_url ?? '',
        domain: data.cname ?? '',
        httpsEnforced: Boolean(data.https_enforced),
        certificate: data.https_certificate?.state ?? '',
        workflow: data.build_type === 'workflow',
      };
    },

    /** Turn on free hosting, built by the repository's own Publish workflow. */
    async enableHosting() {
      try {
        await call('/pages', { method: 'POST', body: { build_type: 'workflow' } });
      } catch (error) {
        // Already on, perhaps the older way: switch it to the workflow.
        if (error.status !== 409 && error.status !== 422) throw error;
        await call('/pages', { method: 'PUT', body: { build_type: 'workflow' } });
      }
    },

    /** Run the Publish workflow now (the first time, nothing has been pushed to start it). */
    async buildNow() {
      await call('/actions/workflows/publish.yml/dispatches', { method: 'POST', body: { ref: targetBranch } });
    },

    /** Point the website at the owner's own domain, or back at the free address with ''. */
    async setDomain(domain) {
      await call('/pages', { method: 'PUT', body: { cname: domain || null } });
    },

    /** Once the certificate exists, make every visit use the secure address. */
    async enforceHttps() {
      await call('/pages', { method: 'PUT', body: { https_enforced: true } });
    },

    /** Progress of the build GitHub runs after a publish. */
    async deployment(commit) {
      const data = await call(`/actions/runs?head_sha=${commit}&per_page=10`);
      const run = data.workflow_runs.find((r) => /publish/i.test(r.name)) ?? data.workflow_runs[0];
      if (!run) return { state: 'waiting', url: `https://github.com/${repo}/actions` };
      let state = 'building';
      if (run.status === 'completed') state = run.conclusion === 'success' ? 'live' : 'failed';
      return { state, url: run.html_url };
    },
  };
}
