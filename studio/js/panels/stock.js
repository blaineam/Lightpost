// "Find a free photo": the search window inside the picture chooser.

import { raw, tr } from '../i18n.js';
import { button, check, field, h, input } from '../dom.js';
import { PEXELS_HOME, PEXELS_KEY_PAGE } from '../stock.js';

const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);

/**
 * @param {object} app
 * @param {(id: string) => void} chosen receives the new library photo
 */
export function stockSearch(app, chosen) {
  const box = h('div', { class: 'stock' });
  const problem = h('p', { class: 'problem', role: 'alert' });
  const say = (message) => {
    problem.textContent = message ? tr(message) : '';
  };

  const keyForm = () => {
    let typed = '';
    let remember = !app.config.shared;
    box.replaceChildren(
      h('p', {}, 'Search thousands of free photos from Pexels without leaving the editor. You need your own free key, which takes about a minute:'),
      h('ol', {},
        h('li', {}, link(PEXELS_KEY_PAGE, 'Get a free Pexels key'), ' (sign up, then press “Your API Key”).'),
        h('li', {}, 'Paste it below.')),
      h(
        'form',
        {
          onsubmit: async (event) => {
            event.preventDefault();
            say('');
            try {
              await app.stock.setKey(typed, { remember });
              searchForm();
            } catch (error) {
              say(error.message);
            }
          },
        },
        field('Pexels key', input('', (v) => {
          typed = v;
        }, { type: 'password', autocomplete: 'off' }), 'It stays in this browser, is sent only to Pexels, and is never part of your website.'),
        check('Remember me on this device (leave off on a shared computer)', remember, (v) => {
          remember = v;
        }),
        h('button', { type: 'submit', class: 'primary' }, 'Save key'),
      ),
      problem,
      h('p', { class: 'help' }, 'Prefer Unsplash? Its rules do not allow search inside tools like this one. ', link('https://unsplash.com', 'Download a photo from Unsplash'), ', then use “Upload from this device”.'),
    );
  };

  const searchForm = () => {
    let words = app.stockQuery ?? '';
    let page = 1;
    let turn = 0;
    const results = h('ul', { class: 'stock__grid' });
    const more = button('Show more photos', () => load(page + 1), { hidden: true });
    const status = h('p', { class: 'help', role: 'status' });

    const pick = async (photo, tile) => {
      say('');
      tile.disabled = true;
      status.textContent = tr('Adding the photo…');
      try {
        const [id] = await app.addFiles([await app.stock.download(photo)], 'image', { watermark: false });
        if (!id) return;
        app.update((d) => {
          d.media[id].alt = photo.alt;
          d.media[id].credit = { name: photo.photographer, url: photo.page, source: 'Pexels' };
        });
        chosen(id);
      } catch (error) {
        say(error.message);
      } finally {
        tile.disabled = false;
        status.textContent = '';
      }
    };

    const tileFor = (photo) => {
      const tile = button(h('img', { src: photo.thumb, alt: photo.alt || `Photo by ${photo.photographer}`, loading: 'lazy' }), () => pick(photo, tile), { class: 'stock__pick' });
      return h('li', {}, tile, h('small', {}, link(photo.page, raw(photo.photographer))));
    };

    const load = async (next) => {
      const mine = ++turn;
      say('');
      status.textContent = tr('Searching…');
      try {
        const found = await app.stock.search(words, { page: next });
        // A newer search has started; leave its results alone.
        if (mine !== turn) return;
        page = next;
        if (next === 1) results.replaceChildren();
        results.append(...found.photos.map(tileFor));
        more.hidden = !found.more;
        status.textContent = results.childElementCount ? '' : tr('No photos found. Try different words.');
      } catch (error) {
        status.textContent = '';
        say(error.message);
      }
    };

    box.replaceChildren(
      h(
        'form',
        {
          class: 'stock__search',
          role: 'search',
          onsubmit: (event) => {
            event.preventDefault();
            if (words.trim()) load(1);
          },
        },
        input(words, (v) => {
          words = v;
          app.stockQuery = v;
        }, { type: 'search', 'aria-label': 'Search free photos', placeholder: 'For example: bakery, mountains, pottery' }),
        h('button', { type: 'submit', class: 'primary' }, 'Search'),
      ),
      h('p', { class: 'help' }, link(PEXELS_HOME, 'Photos provided by Pexels'), '. Each photographer is credited at the bottom of your website.'),
      problem,
      status,
      results,
      more,
      button('Change or remove my Pexels key', async () => {
        await app.stock.forgetKey();
        keyForm();
      }, { class: 'quiet' }),
    );
  };

  app.stock.key().then((key) => (key ? searchForm() : keyForm()));
  return box;
}
