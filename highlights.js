// One local record per X account and post. Only the worker writes the history.
(() => {
  const key = 'xfpHighlightsV1';
  const handle = value => typeof value === 'string' && /^[a-z0-9_]{1,15}$/i.test(value)
    ? value.toLowerCase() : null;
  const high = row => row.score >= 20; // VibeFilter's Uplifting threshold

  function summary(rows, viewer) {
    const authors = new Map();
    const posts = rows.filter(r => r.viewer === handle(viewer));
    for (const row of posts) {
      const a = authors.get(row.author) || { author: row.author, total: 0, high: 0, days: new Set() };
      a.total++;
      if (high(row)) {
        a.high++;
        a.days.add(new Date(row.at).toDateString());
      }
      authors.set(row.author, a);
    }
    return {
      total: posts.length,
      recent: posts.filter(high),
      consistent: [...authors.values()]
        .filter(a => a.total >= 5 && a.high / a.total >= 0.8 && a.days.size >= 2)
        .map(({ author, total, high }) => ({ author, total, high }))
        .sort((a, b) => b.high / b.total - a.high / a.total || b.total - a.total)
    };
  }

  function createService(storage, now = Date.now) {
    let queue = Promise.resolve();
    async function run(m) {
      const { enabled = true, rows = [], reset = 0 } = (await storage.get(key))[key] || {};
      if (m.action === 'clear' || m.action === 'toggle') {
        const next = m.action === 'clear' ? enabled : m.enabled === true;
        await storage.set({ [key]: { enabled: next, rows: m.action === 'clear' ? [] : rows, reset: now() } });
        return { enabled: next };
      }
      const viewer = handle(m.viewer);
      if (m.action === 'read') return { enabled, ...summary(rows, viewer) };
      const author = handle(m.author);
      if (!enabled || !viewer || !author || author === viewer || typeof m.id !== 'string' ||
          !/^[1-9]\d{0,19}$/.test(m.id) || !Number.isSafeInteger(m.at) || m.at <= reset || m.at > now() ||
          !Number.isInteger(m.score) || Math.abs(m.score) > 100 || !['keyword', 'ai'].includes(m.source)) return;
      const index = rows.findIndex(r => r.viewer === viewer && r.id === m.id);
      const old = rows[index];
      if (old && (old.author !== author || old.source === 'ai' && m.source !== 'ai')) return;
      if (m.action === 'refine' && !old) return;
      const row = { viewer, author, id: m.id, score: m.score, source: m.source,
        video: m.video === true || old?.video === true, at: old?.at ?? m.at };
      if (old) rows[index] = row;
      else rows.unshift(row);
      await storage.set({ [key]: { enabled, rows: rows.slice(0, 1000), reset } });
    }
    return m => {
      const result = queue.then(() => run(m));
      queue = result.catch(() => {});
      return result;
    };
  }

  function handoff(row) {
    const url = 'https://x.com/' + row.author + '/status/' + row.id;
    return 'https://bloomscroll-phone.pages.dev/handoff#post=' + encodeURIComponent(url);
  }
  globalThis.XFPHighlights = { key, createService, summary, handoff };
})();
