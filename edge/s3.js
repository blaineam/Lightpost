// A tiny S3 client for any S3-compatible storage (IDrive e2, Backblaze B2, and others): AWS
// Signature Version 4 over fetch and WebCrypto, path-style addresses, no dependencies. Used by the
// hosted serving Worker to read a published site's files and to write new ones.

const encoder = new TextEncoder();
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256Hex = async (data) => hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? encoder.encode(data) : data));
async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? encoder.encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, encoder.encode(data)));
}

const encode = (text) => encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

/** The `Authorization` value for a request. `headers` must hold `host` and `x-amz-date` (and anything else to sign). */
export async function signV4({ method, url, headers, payloadHash = EMPTY, accessKey, secretKey, region, service = 's3', amzDate }) {
  const u = new URL(url);
  const names = Object.keys(headers).map((h) => h.toLowerCase()).sort();
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));
  const path = u.pathname.split('/').map((part) => encode(decodeURIComponent(part))).join('/');
  const query = [...u.searchParams].map(([k, v]) => [encode(k), encode(v)]).sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : (a[0] < b[0] ? -1 : 1))).map((p) => p.join('=')).join('&');
  const canonical = [method, path, query, names.map((n) => `${n}:${lower[n]}\n`).join(''), names.join(';'), payloadHash].join('\n');
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canonical)].join('\n');
  let key = await hmac(`AWS4${secretKey}`, day);
  for (const part of [region, service, 'aws4_request']) key = await hmac(key, part);
  const signature = hex(await hmac(key, toSign));
  return `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`;
}

const stamp = (now) => new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * One request to the bucket. `config`: { endpoint, bucket, region, accessKey, secretKey }.
 * Keys are `/`-joined names with no `..`. Returns the fetch Response.
 */
export async function s3Request(config, method, key, { body, headers = {}, now = Date.now(), fetch = globalThis.fetch } = {}) {
  if (key.split('/').some((part) => part === '..' || part === '.' || part === '')) throw new Error('bad_key');
  const url = `${config.endpoint.replace(/\/+$/, '')}/${config.bucket}/${key.split('/').map(encode).join('/')}`;
  const payloadHash = body === undefined ? EMPTY : await sha256Hex(body);
  const signed = { host: new URL(url).host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': stamp(now) };
  const authorization = await signV4({ method, url, headers: signed, payloadHash, accessKey: config.accessKey, secretKey: config.secretKey, region: config.region, amzDate: signed['x-amz-date'] });
  return fetch(url, { method, headers: { ...headers, 'x-amz-content-sha256': payloadHash, 'x-amz-date': signed['x-amz-date'], authorization }, ...(body !== undefined && { body }) });
}
