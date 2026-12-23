const test = require('node:test');
const assert = require('node:assert/strict');
require('../highlights');
const H = globalThis.XFPHighlights;
const now = new Date(2026, 11, 22, 12).getTime();
const day = 86400000;
const sample = { action: 'seen', viewer: 'Reader', author: 'Writer', id: '1', at: now - day, score: 20, source: 'keyword' };
const fixture = (rows = []) => {
  let data = { [H.key]: { rows } };
  const storage = { get: async () => structuredClone(data), set: async value => { data = structuredClone(value); } };
  const service = H.createService(storage, () => now);
  return { send: overrides => service({ ...sample, ...overrides }), read: (viewer = 'reader') => service({ action: 'read', viewer }) };
};

test('multiple tabs, duplicate appearances, late refinements and account separation', async () => {
  const { send, read } = fixture();
  await Promise.all([send({}), send({}), send({ id: '2', score: 19 }), send({ viewer: 'other' })]);
  assert.equal((await read()).total, 2);
  assert.equal((await read()).recent.length, 1);
  await send({ action: 'refine', score: -10, source: 'ai' });
  await send({ score: 60 });
  await send({ id: '99', action: 'refine', score: 80, source: 'ai' });
  assert.equal((await read()).total, 2);
  assert.equal((await read()).recent.length, 0);
  assert.equal((await read('other')).recent.length, 1);
});

test('consistency needs distinct posts, repeat days and the full scored denominator', async () => {
  const { send, read } = fixture();
  for (let i = 1; i <= 5; i++) await send({ id: String(i), score: i === 1 ? -20 : 20 });
  assert.deepEqual((await read()).consistent, []);
  await send({ id: '6', at: now, author: 'WRITER' });
  assert.deepEqual((await read()).consistent, [{ author: 'writer', high: 5, total: 6 }]);
  await send({ id: '7', score: 0 });
  assert.deepEqual((await read()).consistent, []);
});

test('malformed input, self posts, pause, clear, stale events and minimization', async () => {
  const { send, read } = fixture();
  for (const bad of [{ id: '3/4' }, { viewer: '' }, { author: '@a' }, { author: 'READER' },
    { source: 'video' }, { score: NaN }, { score: 101 }, { at: now + 1 }]) await send(bad);
  assert.equal((await read()).total, 0);
  await send({ text: 'private text', video: true, cookie: 'private' });
  const [post] = (await read()).recent;
  assert.equal(post.text, undefined);
  assert.equal(post.cookie, undefined);
  assert.equal(H.handoff(post), 'https://bloomscroll-phone.pages.dev/handoff#post=https%3A%2F%2Fx.com%2Fwriter%2Fstatus%2F1');
  await send({ action: 'toggle', enabled: false });
  await send({ id: '2' });
  assert.equal((await read()).total, 1);
  await send({ action: 'clear' });
  assert.equal((await read()).enabled, false);
  await send({ action: 'toggle', enabled: true });
  await send({});
  assert.equal((await read()).total, 0);
});

test('the last thousand distinct observations bound extension storage', async () => {
  const { send, read } = fixture(Array.from({length:1000}, (_, i) => ({ ...sample, id:String(i+2), viewer:'reader', author:'writer' })));
  await send({});
  const result = await read();
  assert.equal(result.total, 1000);
  assert.equal(result.recent[0].id, '1');
  assert.equal(result.recent.at(-1).id, '1000');
});
