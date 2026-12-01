// Locked digital downloads for a site with no server.
//
// The file is encrypted (AES-256-GCM) in the seller's browser; only ciphertext
// is ever published. Keys are never stored in the site. Each product's key is
// derived from the seller's private "seller key" and a public random salt, so
// the seller can recreate it on any device.
//
// A buyer unlocks with either:
//   - an unlock link, whose key sits after "#" and is never sent to any server
//     (set it as the payment provider's after-payment page), or
//   - a personal code, which only works together with that buyer's email.
//
// What this cannot do: check that someone paid, or stop a buyer sharing the
// file (or their link) once they have it.
//
// `createUnlocker` runs both in the editor and, serialised, on published pages,
// so it must stay self-contained.

export function createUnlocker(crypto) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const MAGIC = 'PLK1';
  const ITERATIONS = 600000;

  const toText = (bytes) => {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const fromText = (text) => {
    const clean = String(text).trim().replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(clean + '==='.slice((clean.length + 3) % 4)), (c) => c.charCodeAt(0));
  };
  const join = (...parts) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((at, p) => {
      out.set(p, at);
      return at + p.length;
    }, 0);
    return out;
  };
  const random = (length) => crypto.getRandomValues(new Uint8Array(length));
  // Binding every message to its product stops a key or code being reused on another.
  // The word "porchlight" below is part of the encryption: it is the project's
  // original name, mixed into every key. Renaming it would make existing locked
  // pages and downloads impossible to open.
  const params = (iv, context) => ({ name: 'AES-GCM', iv, additionalData: encoder.encode(`porchlight:${context}`) });
  const aes = (raw, use) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [use]);
  const normalizeEmail = (email) => String(email).trim().toLowerCase();

  async function emailKey(email, salt, use) {
    const material = await crypto.subtle.importKey('raw', encoder.encode(normalizeEmail(email)), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, material, { name: 'AES-GCM', length: 256 }, false, [use]);
  }

  return {
    toText,
    fromText,

    /** A new private seller key: 256 random bits, shown in a copyable form. */
    createSellerKey: () => `seller-${toText(random(32))}`,

    isSellerKey: (value) => /^seller-[\w-]{43}$/.test(String(value).trim()),

    /** The key for one product, recreated from the seller key and its salt. */
    async productKey(sellerKey, salt, product) {
      const material = await crypto.subtle.importKey('raw', fromText(String(sellerKey).trim().slice(7)), 'HKDF', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: fromText(salt), info: encoder.encode(`porchlight:${product}`) }, material, 256);
      return new Uint8Array(bits);
    },

    createSalt: () => toText(random(16)),

    /** Encrypt a file. Its name and type are hidden inside the ciphertext. */
    async lock(bytes, info, key, product) {
      const header = encoder.encode(JSON.stringify({ name: info.name, type: info.type }));
      const length = new Uint8Array(4);
      new DataView(length.buffer).setUint32(0, header.length);
      const iv = random(12);
      const sealed = await crypto.subtle.encrypt(params(iv, product), await aes(key, 'encrypt'), join(length, header, bytes));
      return join(encoder.encode(MAGIC), iv, new Uint8Array(sealed));
    },

    async open(locked, key, product) {
      if (decoder.decode(locked.subarray(0, 4)) !== MAGIC) throw new Error('This is not a locked download.');
      let plain;
      try {
        plain = new Uint8Array(await crypto.subtle.decrypt(params(locked.subarray(4, 16), product), await aes(key, 'decrypt'), locked.subarray(16)));
      } catch {
        throw new Error('That key does not open this download.');
      }
      const size = new DataView(plain.buffer).getUint32(0);
      const info = JSON.parse(decoder.decode(plain.subarray(4, 4 + size)));
      return { name: String(info.name), type: String(info.type), bytes: plain.subarray(4 + size) };
    },

    /** A code that opens one product, and only alongside this buyer's email. */
    async personalCode(key, email, product) {
      const salt = random(16);
      const iv = random(12);
      const sealed = await crypto.subtle.encrypt(params(iv, product), await emailKey(email, salt, 'encrypt'), key);
      return `PL1.${toText(join(salt, iv, new Uint8Array(sealed)))}`;
    },

    /** Key for a password-protected page. Slow on purpose to resist guessing. */
    async passwordKey(password, salt) {
      const material = await crypto.subtle.importKey('raw', encoder.encode(String(password).normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromText(salt), iterations: ITERATIONS }, material, 256);
      return new Uint8Array(bits);
    },

    async sealText(text, key, context) {
      const iv = random(12);
      const sealed = await crypto.subtle.encrypt(params(iv, context), await aes(key, 'encrypt'), encoder.encode(text));
      return toText(join(iv, new Uint8Array(sealed)));
    },

    async sealBytes(bytes, key, context) {
      const iv = random(12);
      return join(iv, new Uint8Array(await crypto.subtle.encrypt(params(iv, context), await aes(key, 'encrypt'), bytes)));
    },

    async openBytes(sealed, key, context) {
      try {
        return new Uint8Array(await crypto.subtle.decrypt(params(sealed.subarray(0, 12), context), await aes(key, 'decrypt'), sealed.subarray(12)));
      } catch {
        throw new Error('A file on this page could not be opened.');
      }
    },

    async openText(value, key, context) {
      const raw = fromText(value);
      try {
        return decoder.decode(await crypto.subtle.decrypt(params(raw.subarray(0, 12), context), await aes(key, 'decrypt'), raw.subarray(12)));
      } catch {
        throw new Error('That password is not right.');
      }
    },

    async keyFromCode(code, email, product) {
      const value = String(code).replace(/\s+/g, '');
      if (!value.startsWith('PL1.')) throw new Error('That code is not complete. Copy the whole code, starting with PL1.');
      try {
        const raw = fromText(value.slice(4));
        const key = await crypto.subtle.decrypt(params(raw.subarray(16, 28), product), await emailKey(email, raw.subarray(0, 16), 'decrypt'), raw.subarray(28));
        return new Uint8Array(key);
      } catch {
        throw new Error('That code and email do not open this download. Use the email address you bought it with.');
      }
    },
  };
}

export const unlocker = createUnlocker(globalThis.crypto);
