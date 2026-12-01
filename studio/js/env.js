// Everything the editor needs from the browser, in one injectable object.

import { browserCodecs } from './codecs.js';
import { frameLoader } from './preview.js';
import { dbName, openDb } from './storage.js';

export function filePicker(window) {
  return ({ accept = '', multiple = false } = {}) =>
    new Promise((resolve) => {
      const input = window.document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.multiple = multiple;
      input.hidden = true;
      const finish = (files) => {
        input.remove();
        resolve(files);
      };
      input.addEventListener('change', () => finish([...input.files]));
      input.addEventListener('cancel', () => finish([]));
      window.document.body.append(input);
      input.click();
    });
}

export function downloader(window) {
  return (name, data, type = 'application/octet-stream') => {
    const url = window.URL.createObjectURL(new window.Blob([data], { type }));
    const link = window.document.createElement('a');
    link.href = url;
    link.download = name;
    window.document.body.append(link);
    link.click();
    link.remove();
    // Give the browser time to start the download before releasing it.
    window.setTimeout(() => window.URL.revokeObjectURL(url), 30000);
  };
}

/**
 * The browser's own translator, where it has one. It runs on this device, so
 * the owner's words are not sent anywhere. Throws "unsupported" when it cannot.
 */
export function machineTranslator(window) {
  return async ({ from, to, texts, progress = () => {} }) => {
    const { Translator } = window;
    const options = { sourceLanguage: from, targetLanguage: to };
    if (!Translator || (await Translator.availability(options)) === 'unavailable') throw new Error('unsupported');
    const translator = await Translator.create(options);
    const out = [];
    for (const text of texts) {
      out.push(await translator.translate(text));
      progress(out.length);
    }
    translator.destroy?.();
    return out;
  };
}

export async function browserEnv(window) {
  const { location } = window;
  return {
    window,
    db: await openDb(dbName(location.pathname), window.indexedDB),
    fetch: window.fetch.bind(window),
    URL: window.URL,
    studioBase: new URL('.', location.href).href,
    codecs: browserCodecs(window),
    frameReady: frameLoader(),
    pickFiles: filePicker(window),
    download: downloader(window),
    machineTranslate: machineTranslator(window),
  };
}
