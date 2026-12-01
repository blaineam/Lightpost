// Free photos from Pexels, searched with the person's own free key. Chosen
// photos are copied into the website, so visitors never contact Pexels.

import { cleanUrl } from '../../engine/safe.js';

export const PEXELS_HOME = 'https://www.pexels.com';
export const PEXELS_KEY_PAGE = 'https://www.pexels.com/api/';
const SEARCH = 'https://api.pexels.com/v1/search';
const PICTURES = 'https://images.pexels.com/';

const address = (value) => (String(value ?? '').startsWith('https://') ? cleanUrl(value) : '');
const pictureAddress = (value) => (String(value ?? '').startsWith(PICTURES) ? String(value) : '');

export function createStock({ fetch, db }) {
  let session = '';
  const ask = async (url, options) => {
    try {
      return await fetch(url, options);
    } catch {
      throw new Error('Could not reach Pexels. Check your internet connection and try again.');
    }
  };
  return {
    key: async () => session || (await db.get('pexelsKey')) || '',
    /** Kept on this device only, and never written into the website. */
    async setKey(value, { remember = true } = {}) {
      const key = String(value).trim();
      if (!/^[A-Za-z0-9]{30,80}$/.test(key)) throw new Error('That does not look like a Pexels key. Copy the whole key from your Pexels API page.');
      session = key;
      if (remember) await db.set('pexelsKey', key);
      else await db.delete('pexelsKey');
    },
    async forgetKey() {
      session = '';
      await db.delete('pexelsKey');
    },
    /** @returns {Promise<{photos: object[], more: boolean}>} */
    async search(query, { page = 1 } = {}) {
      const url = `${SEARCH}?${new URLSearchParams({ query, page: String(page), per_page: '24' })}`;
      const response = await ask(url, { headers: { Authorization: await this.key() } });
      if (response.status === 401 || response.status === 403) throw new Error('Pexels did not accept that key. Check it and try again.');
      if (response.status === 429) throw new Error('You have reached the Pexels limit for now. Try again in an hour.');
      if (!response.ok) throw new Error('Pexels could not search just now. Try again in a moment.');
      const data = await response.json();
      const photos = (Array.isArray(data.photos) ? data.photos : [])
        .map((x) => ({
          id: Number(x.id) || 0,
          alt: String(x.alt ?? '').slice(0, 240),
          photographer: String(x.photographer ?? '').slice(0, 120),
          page: address(x.url),
          thumb: pictureAddress(x.src?.medium),
          full: pictureAddress(x.src?.large2x ?? x.src?.original),
        }))
        .filter((x) => x.id && x.thumb && x.full && x.page);
      return { photos, more: Boolean(data.next_page) };
    },
    /** The photo as a file, ready to be resized like any upload. */
    async download(photo) {
      const response = await ask(photo.full);
      if (!response.ok) throw new Error('That photo could not be downloaded. Try another.');
      const bytes = await response.arrayBuffer();
      const sent = response.headers.get('content-type')?.split(';')[0] ?? '';
      const type = sent.startsWith('image/') ? sent : 'image/jpeg';
      return new File([bytes], `pexels-${photo.id}.${type === 'image/png' ? 'png' : 'jpg'}`, { type });
    },
  };
}
