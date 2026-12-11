// Wind-down for this extension: stores the shared winddown.v1 setting, answers
// "is this post held right now?", and hands held posts to the Later queue. The
// shared rules live in wind-down-core.js; the queue's bounds live in secretary.js.
(function (root) {
  'use strict';
  const W = root.WindDown || (typeof require === 'function' ? require('./wind-down-core.js') : null);
  const KEY = 'xfpWindDownV1'; // chrome.storage.sync: the setting
  const QUEUE_KEY = 'xfpSecretaryV1'; // chrome.storage.local: the Later queue (read here only to keep row labels true)

  function read(stored) {
    // A stored value that no longer validates reads as off; it is never guessed at.
    try { return W.settings(stored); } catch { return W.settings(); }
  }

  // The phase for a setting at a moment, in the browser's local time.
  function status(setting, now = Date.now()) {
    return W.phase(setting, W.localMinutes(new Date(now)), now);
  }

  // What a held post's row says once it is in Later.
  const savedLabel = current => current.scheduled ? 'Saved for the morning' : 'Saved for later';

  // Storage-backed service for content scripts and the popup. `storage` is
  // chrome.storage ({ sync }); `send` posts a message to the worker.
  function createMode(storage, send, clock = Date.now) {
    let setting = W.settings();
    let rate = W.rater(setting);
    const saved = new Map(); // post id -> label, for this page
    const use = next => { setting = next; rate = W.rater(setting); return setting; };
    async function save(next) {
      const valid = W.settings(next);
      await storage.sync.set({ [KEY]: valid }); // adopt only what was stored
      return use(valid);
    }
    return {
      async load() { return use(read((await storage.sync.get(KEY))[KEY])); },
      accept: value => use(read(value)),
      setting: () => setting,
      status: () => status(setting, clock()),
      // Is this post held by wind-down right now? `post` is { text, authorId }.
      holds(post) {
        const current = status(setting, clock());
        if (!current.goal) return false;
        const author = post && post.authorId && post.authorId !== 'unknown' ? post.authorId : null;
        return !W.allows(rate({ text: post && post.text, author }).verdict, current.phase);
      },
      savedLabel: id => saved.get(id) || null,
      // The queue changed (a removal, a clear, another tab): drop labels for posts Later no longer holds.
      // A post the person rescheduled, kept or finished is still in Later, so its label stays.
      // Returns true when a label was dropped.
      reconcile(queue) {
        let changed = false;
        for (const id of [...saved.keys()]) {
          const item = queue && queue.items && queue.items['x:' + id];
          if (!(item && item.status !== 'removed')) { saved.delete(id); changed = true; }
        }
        return changed;
      },
      // The schedule: enabled, bedtime, leadMinutes, wake, and the author lists.
      schedule(patch) {
        for (const key of Object.keys(patch)) if (!['enabled', 'bedtime', 'leadMinutes', 'wake', 'calmAuthors', 'avoidAuthors'].includes(key)) throw new Error('Invalid wind-down setting');
        return save({ ...setting, ...patch });
      },
      // The person's own start / stop / clear for tonight.
      act(action) { const now = clock(); return save(W.apply(setting, action, W.localMinutes(new Date(now)), now)); },
      // Offer a held post to the Later queue, due when wind-down ends. The worker
      // is the single writer: it enforces the bounds and leaves the person's own
      // entries alone. Resolves to the row label when the post is in the queue.
      async defer(post) {
        if (saved.has(post.id)) return saved.get(post.id);
        const now = clock(), current = status(setting, now);
        if (!current.goal || !post.id || !post.url) return null;
        const label = savedLabel(current);
        try {
          const response = await send({ type: 'XFP_SECRETARY', action: 'defer', operationId: `wd-${post.id}-${now}-${Math.random().toString(36).slice(2, 10)}`,
            url: post.url, title: String(post.text || '').slice(0, 300), dueAtUtc: now + current.endsInMinutes * 60000,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, reason: 'Wind-down: ' + label.toLowerCase() });
          if (!response || response.error || !response.saved) return null;
          saved.set(post.id, label);
          return label;
        } catch { return null; }
      },
    };
  }

  const api = { KEY, QUEUE_KEY, read, status, savedLabel, createMode };
  root.XFPWindDown = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(globalThis);
