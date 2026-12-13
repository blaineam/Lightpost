// A small SMTP client for a Worker (cloudflare:sockets): connect, STARTTLS or implicit TLS, AUTH PLAIN, one message.
// Used for notice mail through an SMTP relay such as Amazon SES. Plain text only; the body is base64 so nothing in it
// can break the protocol, and the subject is an RFC 2047 encoded word, so nothing in it can add a header.

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const b64 = (text) => btoa(String.fromCharCode(...encoder.encode(text)));
const clean = (text) => String(text).replace(/[\r\n]+/g, ' ').trim();

/** The bare address of `Name <addr>` or `addr`. */
export const bareAddress = (from) => clean(from).replace(/^.*<([^<>]+)>\s*$/, '$1');

/** An RFC 2047 header value: ASCII stays as it is, anything else becomes short UTF-8 base64 words. */
export function headerValue(text) {
  const value = clean(text);
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  const chars = [...value];
  const words = [];
  for (let i = 0; i < chars.length; i += 10) words.push(`=?UTF-8?B?${b64(chars.slice(i, i + 10).join(''))}?=`);
  return words.join('\r\n ');
}

export function buildMessage({ from, to, subject, text, date = new Date(), id = crypto.randomUUID() }) {
  const domain = bareAddress(from).split('@')[1] ?? 'localhost';
  const body = b64(String(text).replace(/\r?\n/g, '\r\n')).match(/.{1,76}/g)?.join('\r\n') ?? '';
  return [`From: ${clean(from)}`, `To: ${clean(to)}`, `Subject: ${headerValue(subject)}`, `Date: ${date.toUTCString()}`, `Message-ID: <${id}@${domain}>`,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', body, ''].join('\r\n');
}

/** What went wrong, safe to show: name and message, shortened, with the login and anything derived from it blanked out. */
export function safeError(error, secrets = []) {
  const hidden = secrets.flatMap((v) => (v ? [String(v), b64(String(v))] : []));
  let text = `${error?.name ?? 'Error'}: ${error?.message ?? error}`.replace(/[\r\n]+/g, ' ');
  for (const secret of hidden) text = text.split(secret).join('***');
  return text.slice(0, 200);
}

export async function defaultConnect(options, settings) {
  return (await import('cloudflare:sockets')).connect(options, settings);
}

/**
 * Send one message. `config`: { host, port, security: 'starttls' | 'tls', user, password }.
 * Resolves on acceptance; throws with the server's reply code (never the credentials) otherwise.
 */
export async function sendSmtp(config, { from, to, subject, text }, { connect = defaultConnect, timeoutMs = 20000, now } = {}) {
  let phase = 'connect';
  let socket;
  let reader;
  let writer;
  let buffer = '';
  let timer;
  const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('smtp_timeout')), timeoutMs); });

  async function reply() {
    for (;;) {
      const lines = buffer.split('\r\n');
      const finalAt = lines.findIndex((line, i) => i < lines.length - 1 && /^\d{3} /.test(line));
      if (finalAt >= 0) {
        buffer = lines.slice(finalAt + 1).join('\r\n');
        return { code: Number(lines[finalAt].slice(0, 3)), text: lines.slice(0, finalAt + 1).join('\n') };
      }
      const { value, done } = await reader.read();
      if (done) throw new Error('smtp_closed');
      buffer += decoder.decode(value, { stream: true });
    }
  }
  async function step(command, expect, at) {
    phase = at;
    if (command !== null) await writer.write(encoder.encode(`${command}\r\n`));
    const got = await reply();
    if (!expect.includes(got.code)) throw new Error(`smtp_${got.code}`);
    return got;
  }

  const run = async () => {
    socket = await connect({ hostname: config.host, port: Number(config.port) }, { secureTransport: config.security === 'tls' ? 'on' : 'starttls', allowHalfOpen: false });
    phase = 'streams';
    reader = socket.readable.getReader();
    writer = socket.writable.getWriter();
    await step(null, [220], 'greeting');
    await step('EHLO lightpost.local', [250], 'ehlo');
    if (config.security !== 'tls') {
      await step('STARTTLS', [220], 'starttls');
      phase = 'tls';
      // The plain streams must be unlocked before the connection is upgraded; the upgraded socket has fresh ones.
      writer.releaseLock();
      reader.releaseLock();
      socket = socket.startTls();
      reader = socket.readable.getReader();
      writer = socket.writable.getWriter();
      buffer = '';
      await step('EHLO lightpost.local', [250], 'ehlo_tls');
    }
    await step(`AUTH PLAIN ${b64(`\0${config.user}\0${config.password}`)}`, [235], 'auth');
    await step(`MAIL FROM:<${bareAddress(from)}>`, [250], 'mail_from');
    await step(`RCPT TO:<${clean(to)}>`, [250, 251], 'rcpt');
    await step('DATA', [354], 'data');
    await step(buildMessage({ from, to, subject, text, date: now }) + '.', [250], 'data_end');
    await writer.write(encoder.encode('QUIT\r\n')).catch(() => {});
  };
  try {
    await Promise.race([run(), deadline]);
  } catch (error) {
    // A failure that is not the server's reply says where in the conversation it happened.
    if (error && typeof error === 'object') error.phase = phase;
    throw error;
  } finally {
    clearTimeout(timer);
    await socket?.close?.().catch(() => {});
  }
}
