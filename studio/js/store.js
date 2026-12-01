// The document being edited, with unlimited undo and redo. History is kept as
// small reversible patches rather than whole copies, so it stays compact enough
// to save between visits.

export function getPath(object, path) {
  return path.split('.').reduce((o, key) => o?.[key], object);
}

export function setPath(object, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, key) => o?.[key], object);
  if (!target || typeof target !== 'object' || ['__proto__', 'constructor', 'prototype'].includes(last)) return false;
  target[last] = value;
  return true;
}

const isObject = (v) => v !== null && typeof v === 'object';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Operations that turn `a` into `b`. Each records both sides, so it can be run
 * backwards. Lists record only the stretch that changed.
 */
export function diff(a, b, path = [], ops = []) {
  if (a === b) return ops;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length === b.length) {
      a.forEach((value, i) => diff(value, b[i], [...path, i], ops));
      return ops;
    }
    let start = 0;
    while (start < a.length && start < b.length && same(a[start], b[start])) start++;
    let end = 0;
    while (end < a.length - start && end < b.length - start && same(a[a.length - 1 - end], b[b.length - 1 - end])) end++;
    ops.push({ path, at: start, removed: structuredClone(a.slice(start, a.length - end)), added: structuredClone(b.slice(start, b.length - end)) });
    return ops;
  }
  if (isObject(a) && isObject(b) && !Array.isArray(a) && !Array.isArray(b)) {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(key in a)) ops.push({ path: [...path, key], to: structuredClone(b[key]) });
      else if (!(key in b)) ops.push({ path: [...path, key], from: structuredClone(a[key]) });
      else diff(a[key], b[key], [...path, key], ops);
    }
    return ops;
  }
  ops.push({ path, from: structuredClone(a), to: structuredClone(b) });
  return ops;
}

/** Run a patch forwards, or backwards when `reverse` is set. */
export function patch(target, ops, reverse = false) {
  const out = structuredClone(target);
  for (const op of reverse ? [...ops].reverse() : ops) {
    const walk = (keys) => keys.reduce((o, key) => o[key], out);
    if ('at' in op) {
      const list = walk(op.path);
      const [gone, fresh] = reverse ? [op.added, op.removed] : [op.removed, op.added];
      list.splice(op.at, gone.length, ...structuredClone(fresh));
      continue;
    }
    const parent = walk(op.path.slice(0, -1));
    const key = op.path.at(-1);
    const next = reverse ? 'from' : 'to';
    if (next in op) parent[key] = structuredClone(op[next]);
    else delete parent[key];
  }
  return out;
}

export function createStore(initial, { history, now = () => Date.now() } = {}) {
  let site = structuredClone(initial);
  let past = history?.past ? [...history.past] : [];
  let future = history?.future ? [...history.future] : [];
  let lastKey = null;
  let lastTime = 0;
  const listeners = new Set();
  const emit = (info) => listeners.forEach((fn) => fn(site, info));

  const move = (from, to, reverse) => {
    if (!from.length) return;
    const ops = from.pop();
    try {
      site = patch(site, ops, reverse);
    } catch {
      // History saved against a different document is of no use.
      past = [];
      future = [];
      return;
    }
    to.push(ops);
    lastKey = null;
    emit({ source: 'history' });
  };

  return {
    get site() {
      return site;
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    get steps() {
      return past.length;
    },
    history: () => ({ past, future }),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /**
     * @param {(draft: object) => void} mutate
     * @param {{key?: string, source?: string}} [info] edits sharing a `key` in
     *   quick succession (typing) collapse into one undo step.
     */
    update(mutate, info = {}) {
      const next = structuredClone(site);
      mutate(next);
      const ops = diff(site, next);
      if (!ops.length) return;
      const time = now();
      if (info.key && info.key === lastKey && time - lastTime < 1500 && past.length) {
        // Extend the current step: undo it and measure from before it.
        const before = patch(site, past.pop(), true);
        past.push(diff(before, next));
      } else past.push(ops);
      lastKey = info.key ?? null;
      lastTime = time;
      future = [];
      site = next;
      emit(info);
    },
    replace(next, info = {}) {
      this.update((draft) => {
        for (const key of Object.keys(draft)) delete draft[key];
        Object.assign(draft, structuredClone(next));
      }, info);
    },
    /** Swap in a different document and its own history. */
    reset(next, restored) {
      site = structuredClone(next);
      past = restored?.past ? [...restored.past] : [];
      future = restored?.future ? [...restored.future] : [];
      lastKey = null;
      emit({ source: 'reset' });
    },
    /** Change what is on screen without it becoming an undo step. */
    amend(mutate) {
      const next = structuredClone(site);
      mutate(next);
      site = next;
      past = [];
      future = [];
      lastKey = null;
      emit({ source: 'amend', rerender: true });
    },
    undo() {
      move(past, future, true);
    },
    redo() {
      move(future, past, false);
    },
  };
}
