const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const W = require('../wind-down-core.js');
const M = require('../wind-down-mode.js');
const S = require('../secretary.js');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
// Shared byte for byte with a companion feed app. Change both copies and both pins together.
const CORE_SHA256 = 'd917c4de1046df15d6596116df565640c3d25f6c0fa7cdeb07cf93ada2ba3ab1';
const at = (hour, minute = 0) => new Date(2026, 11, 11, hour, minute).getTime();
const on = W.settings({ enabled: true });
const loud = { id: '101', url: 'https://x.com/newsdesk/status/101', text: 'BREAKING: Senate slams AI startup!!', authorId: 'newsdesk' };
const plain = { id: '102', url: 'https://x.com/friend/status/102', text: 'Had lunch with a friend today', authorId: 'friend' };
const calm = { id: '103', url: 'https://x.com/slowrivers/status/103', text: 'Rain on the lake at dusk, quietly.', authorId: 'slowrivers' };

function fixture(now, setting = on) {
  const sync = { [M.KEY]: setting }, local = {};
  const area = data => ({ get: async key => (key in data ? { [key]: structuredClone(data[key]) } : {}), set: async value => Object.assign(data, structuredClone(value)) });
  const clock = { now };
  const queue = { get: async () => structuredClone(local), set: async value => Object.assign(local, structuredClone(value)) };
  const secretary = S.createService(queue, () => clock.now);
  const sent = [];
  const send = async message => { sent.push(message); try { return await secretary(message); } catch (error) { return { error: error.message }; } };
  // Every tab reads the same stored setting; tab() returns one that has already loaded it.
  const tab = () => { const next = M.createMode({ sync: area(sync) }, send, () => clock.now); next.accept(sync[M.KEY]); return next; };
  const mode = tab();
  const items = async () => (await secretary({ action: 'list' })).items;
  return { mode, tab, clock, sent, sync, local, secretary, items, list: async () => (await items()).filter(item => item.status !== 'removed') };
}
const post = n => ({ id: String(n), url: `https://x.com/a/status/${n}`, text: 'post ' + n });
let operation = 0;
const own = (f, action, target, extra = {}) => f.secretary({ action, operationId: 'operation-own-' + (++operation), url: target.url, expectedRevision: 0, ...extra });

test('the shared wind-down core is the pinned copy, parses in older browsers, and ships off', () => {
  const core = fs.readFileSync(path.join(root, 'wind-down-core.js'));
  assert.equal(crypto.createHash('sha256').update(core).digest('hex'), CORE_SHA256);
  // Lookbehind is a syntax error before Safari 16.4; this file loads ahead of every other script.
  assert.doesNotMatch(String(core), /\(\?<[=!]/);
  assert.doesNotMatch(String(core), /Object\.hasOwn\(/);
  assert.equal(W.FORMAT, 'winddown.v1');
  assert.equal(W.settings().enabled, false);
  const off = M.createMode({ sync: { get: async () => ({}) } }, async () => ({}), () => at(23, 30));
  assert.equal(off.holds(loud), false, 'nothing is held until the person turns it on');
});

test('held posts follow the phase: stimulating while easing, everything but calm at night', async () => {
  const f = fixture(at(12));
  await f.mode.load();
  const held = (target, time) => { f.clock.now = time; return f.mode.holds(target); };
  assert.deepEqual([held(loud, at(12)), held(plain, at(12)), held(calm, at(12))], [false, false, false]);
  assert.deepEqual([held(loud, at(22, 30)), held(plain, at(22, 30)), held(calm, at(22, 30))], [true, false, false]);
  assert.deepEqual([held(loud, at(23, 30)), held(plain, at(23, 30)), held(calm, at(23, 30))], [true, true, false]);
  assert.deepEqual([held(loud, at(6, 59)), held(loud, at(7))], [true, false]);
  f.mode.accept({ enabled: true, calmAuthors: ['friend'], avoidAuthors: ['slowrivers'] });
  assert.deepEqual([held(plain, at(23, 30)), held(calm, at(23, 30))], [false, true]);
  f.mode.accept(on);
  assert.equal(held({ text: 'quiet rain on the lake', authorId: 'unknown' }, at(23, 30)), false);
  // One calm word, or calm words beside something stimulating, is not calm.
  for (const text of ['Rain of missiles on the city overnight. Dozens dead.', 'A stream of lies from this government. Resign.', 'My garden flooded and I am furious', 'He will never know peace after that'])
    assert.equal(held({ text, authorId: 'someone' }, at(23, 30)), true, text);
});

test('a held post is saved to Later for the morning, once, and the person’s own Later entries are left alone', async () => {
  const f = fixture(at(23, 30));
  await f.mode.load();
  assert.equal(await f.mode.defer(loud), 'Saved for the morning');
  assert.equal(f.mode.savedLabel('101'), 'Saved for the morning');
  let items = await f.list();
  assert.equal(items.length, 1);
  assert.equal(items[0].canonicalUrl, 'https://x.com/newsdesk/status/101');
  assert.equal(items[0].dueAtUtc, at(23, 30) + 450 * 60000, 'due when wind-down ends at 07:00');
  assert.equal(items[0].reason, 'Wind-down: saved for the morning');
  assert.deepEqual([items[0].status, items[0].auto], ['scheduled', 'wind-down']);
  assert.equal(await f.mode.defer(loud), 'Saved for the morning');
  assert.equal(f.sent.length, 1, 'the same post is not sent twice from one page');
  // Another tab asks again; the queue answers from what it holds and writes nothing new.
  const second = f.tab(); await second.load();
  assert.equal(await second.defer(loud), 'Saved for the morning');
  assert.equal((await f.list()).length, 1);
  // Entries the person made, finished or removed are never re-timed, revived or claimed.
  await own(f, 'save', plain, { title: 'mine', scheduleKind: 'instant', dueAtUtc: at(23, 30) + 3 * 86400000 });
  assert.equal(await f.mode.defer(plain), null);
  assert.equal(f.mode.savedLabel('102'), null);
  const kept = (await f.list()).find(item => item.id === 'x:102');
  assert.deepEqual([kept.title, kept.dueAtUtc, kept.auto], ['mine', at(23, 30) + 3 * 86400000, undefined]);
  for (const [n, action] of [[201, 'done'], [202, 'remove']]) {
    await own(f, 'save', post(n), { scheduleKind: 'instant', dueAtUtc: at(23, 45) });
    await f.secretary({ action, operationId: 'operation-own-' + (++operation), url: post(n).url, expectedRevision: 1 });
    assert.equal(await f.mode.defer(post(n)), null, action);
    assert.equal((await f.items()).find(item => item.id === 'x:' + n).status, action === 'done' ? 'done' : 'removed');
  }
  // A manual wind-down by day says "later", on the row and in the queue.
  const day = fixture(at(10), W.settings());
  await day.mode.load(); await day.mode.act('start');
  assert.equal(await day.mode.defer(loud), 'Saved for later');
  assert.deepEqual([(await day.list())[0].reason, (await day.list())[0].dueAtUtc], ['Wind-down: saved for later', at(18)]);
});

test('automatic saves are bounded in the queue itself and never crowd out the person’s own saves', async () => {
  const f = fixture(at(23, 30));
  await f.mode.load();
  // Three tabs at once still stop at the nightly bound: the worker is the single writer.
  const tabs = [f.tab(), f.tab(), f.tab()];
  await Promise.all(tabs.map(tab => tab.load()));
  const results = await Promise.all(Array.from({ length: 60 }, (_, n) => tabs[n % 3].defer(post(1000 + n))));
  assert.equal(results.filter(Boolean).length, S.AUTO.perNight);
  assert.equal((await f.list()).length, S.AUTO.perNight);
  assert.equal(await f.mode.defer(post(2000)), null, 'beyond the bound a post is held, not saved');
  // The next night has its own allowance; outstanding automatic saves stop at their own bound.
  for (let night = 1; night <= 4; night++) {
    f.clock.now = at(23, 30) + night * 86400000;
    for (let n = 0; n < 25; n++) await f.tab().defer(post(night * 10000 + n));
  }
  const autos = (await f.list()).filter(item => item.auto === 'wind-down');
  assert.equal(autos.length, S.AUTO.outstanding);
  // Unopened automatic saves are deleted after a week, with no tombstone left behind.
  f.clock.now = at(23, 30) + 13 * 86400000;
  assert.equal((await f.items()).length, 0);
  // Removing an automatic save sticks: the same post is not saved again, and the marker goes after a week.
  await f.tab().defer(post(5000));
  await f.secretary({ action: 'remove', operationId: 'operation-own-' + (++operation), url: post(5000).url, expectedRevision: 1 });
  assert.equal(await f.tab().defer(post(5000)), null);
  assert.deepEqual((await f.items()).map(item => item.status), ['removed']);
  f.clock.now += 8 * 86400000;
  assert.equal((await f.items()).length, 0);
  f.clock.now -= 8 * 86400000;
  // Four months of nightly saves never fill the queue or block a manual save.
  for (let night = 14; night < 134; night++) {
    f.clock.now = at(23, 30) + night * 86400000;
    for (let n = 0; n < 25; n++) await f.tab().defer(post(night * 100000 + n));
    f.clock.now += 9 * 3600000;
    const mine = post(night * 100000 + 99);
    await own(f, 'save', mine, { scheduleKind: 'instant', dueAtUtc: f.clock.now + 60000 });
    await f.secretary({ action: 'done', operationId: 'operation-own-' + (++operation), url: mine.url, expectedRevision: 1 });
  }
  const all = await f.items();
  assert.ok(all.filter(item => item.status !== 'removed').length <= S.AUTO.limit - S.AUTO.reserve + 31, 'room is always left');
  assert.ok(all.length < 500, 'tombstones do not accumulate from automatic saves: ' + all.length);
  // Marking each automatic save Keep saved does not expire it.
  const keep = fixture(at(23, 30)); await keep.mode.load();
  await keep.mode.defer(loud);
  await keep.secretary({ action: 'saved', operationId: 'operation-own-' + (++operation), url: loud.url, expectedRevision: 1 });
  keep.clock.now += 40 * 86400000;
  assert.deepEqual((await keep.items()).map(item => item.status), ['saved']);
  // With the person's queue nearly full, automatic saves stand aside.
  const full = fixture(at(23, 30));
  await full.mode.load();
  for (let n = 0; n < S.AUTO.limit - S.AUTO.reserve; n++) await own(full, 'save', post(7000 + n), { scheduleKind: 'instant', dueAtUtc: at(23, 45) });
  assert.equal(await full.mode.defer(loud), null);
  await own(full, 'save', post(9999), { scheduleKind: 'instant', dueAtUtc: at(23, 45) });
});

test('expiry and rescheduling never cost the person an entry of their own', async () => {
  const f = fixture(at(23, 30));
  await f.mode.load();
  // The person's own save, long overdue, is never expired by the automatic-save rule.
  await own(f, 'save', plain, { title: 'mine', scheduleKind: 'instant', dueAtUtc: at(23, 45) });
  // An automatic save the person reschedules becomes theirs and is kept.
  await f.mode.defer(loud);
  await f.secretary({ action: 'snooze', operationId: 'operation-own-' + (++operation), url: loud.url, expectedRevision: 1, scheduleKind: 'instant', dueAtUtc: at(23, 50) });
  // An untouched automatic save, for contrast.
  await f.mode.defer(post(300));
  f.clock.now = at(23, 30) + 60 * 86400000;
  const left = await f.items();
  assert.deepEqual(left.map(item => [item.id, item.status, item.auto]).sort(), [['x:101', 'scheduled', undefined], ['x:102', 'scheduled', undefined]]);
  assert.equal(left.find(item => item.id === 'x:102').title, 'mine');
  // Malformed automatic entries are kept, not guessed at.
  f.local[S.KEY].items['x:900'] = { id: 'x:900', status: 'removed', revision: 2, auto: 'wind-down' };
  f.local[S.KEY].items['x:901'] = { id: 'x:901', status: 'scheduled', revision: 1, auto: 'wind-down', dueAtUtc: 'soon' };
  assert.equal((await f.items()).length, 4);
});

test('clearing what wind-down saved takes one request and leaves the person’s own entries alone', async () => {
  const f = fixture(at(23, 30));
  await f.mode.load();
  await own(f, 'save', plain, { title: 'mine', scheduleKind: 'instant', dueAtUtc: at(23, 45) });
  for (const n of [301, 302, 303, 304, 305]) await f.mode.defer(post(n));
  // Three the person acted on: rescheduled, kept, finished. They are theirs now.
  await f.secretary({ action: 'snooze', operationId: 'operation-own-' + (++operation), url: post(301).url, expectedRevision: 1, scheduleKind: 'instant', dueAtUtc: at(23, 50) });
  await f.secretary({ action: 'saved', operationId: 'operation-own-' + (++operation), url: post(302).url, expectedRevision: 1 });
  await f.secretary({ action: 'done', operationId: 'operation-own-' + (++operation), url: post(303).url, expectedRevision: 1 });
  const done = await f.secretary({ action: 'clear-auto', operationId: 'operation-own-' + (++operation) });
  assert.equal(done.cleared, 2, 'the answer says how many were cleared');
  const state = Object.fromEntries((await f.items()).map(item => [item.id, item.status]));
  assert.deepEqual(state, { 'x:102': 'scheduled', 'x:301': 'scheduled', 'x:302': 'saved', 'x:303': 'done', 'x:304': 'removed', 'x:305': 'removed' });
  assert.equal((await f.items()).find(item => item.id === 'x:102').title, 'mine');
  // Cleared posts are not saved again if they come past later that night; the markers go after a week.
  assert.equal(await f.tab().defer(post(304)), null);
  f.clock.now += 8 * 86400000;
  assert.deepEqual((await f.items()).map(item => item.id).sort(), ['x:102', 'x:301', 'x:302', 'x:303']);
  // Clearing does not reopen the night's allowance: 20 saved, cleared, and the next post that night is held.
  const night = fixture(at(23, 30)); await night.mode.load();
  for (let n = 0; n < S.AUTO.perNight; n++) await night.tab().defer(post(4000 + n));
  assert.equal((await night.secretary({ action: 'clear-auto', operationId: 'operation-own-' + (++operation) })).cleared, S.AUTO.perNight);
  assert.equal(await night.tab().defer(post(4999)), null);
  night.clock.now += 24 * 3600000;
  assert.equal(await night.tab().defer(post(4999)), 'Saved for the morning', 'the next night has its own allowance');
  // Clearing last night's saves in the morning, or removing them one by one, leaves tonight's allowance whole.
  for (const clearAt of [at(8), at(12, 30)]) {
    const morning = fixture(at(22)); await morning.mode.load();
    for (let n = 0; n < S.AUTO.perNight; n++) await morning.tab().defer(post(6000 + n));
    morning.clock.now = clearAt + 86400000;
    await morning.secretary({ action: 'clear-auto', operationId: 'operation-own-' + (++operation) });
    morning.clock.now = at(22) + 86400000;
    assert.equal(await morning.tab().defer(post(6999)), 'Saved for the morning', 'cleared at ' + new Date(clearAt).getHours());
  }
  const single = fixture(at(22)); await single.mode.load();
  for (let n = 0; n < S.AUTO.perNight; n++) await single.tab().defer(post(6500 + n));
  single.clock.now = at(9) + 86400000;
  for (let n = 0; n < S.AUTO.perNight; n++) await single.secretary({ action: 'remove', operationId: 'operation-own-' + (++operation), url: post(6500 + n).url, expectedRevision: 1 });
  single.clock.now = at(22, 30) + 86400000;
  assert.equal(await single.tab().defer(post(6998)), 'Saved for the morning');
  // Removing tonight's saves one by one does not reopen tonight either.
  const same = fixture(at(22)); await same.mode.load();
  for (let n = 0; n < S.AUTO.perNight; n++) await same.tab().defer(post(6700 + n));
  for (let n = 0; n < S.AUTO.perNight; n++) await same.secretary({ action: 'remove', operationId: 'operation-own-' + (++operation), url: post(6700 + n).url, expectedRevision: 1 });
  same.clock.now = at(23, 30);
  assert.equal(await same.tab().defer(post(6997)), null);
  // A page drops its "Saved" label when the queue no longer holds the post.
  const page = fixture(at(23, 30)); await page.mode.load();
  await page.mode.defer(loud); await page.mode.defer(post(310));
  assert.equal(page.mode.reconcile(page.local[S.KEY]), false);
  await page.secretary({ action: 'remove', operationId: 'operation-own-' + (++operation), url: loud.url, expectedRevision: 1 });
  assert.equal(page.mode.reconcile(page.local[S.KEY]), true);
  assert.deepEqual([page.mode.savedLabel('101'), page.mode.savedLabel('310')], [null, 'Saved for the morning']);
  // Rescheduled by the person: still in Later, so the label stays.
  await page.secretary({ action: 'snooze', operationId: 'operation-own-' + (++operation), url: post(310).url, expectedRevision: 1, scheduleKind: 'instant', dueAtUtc: at(23, 50) });
  assert.equal(page.mode.reconcile(page.local[S.KEY]), false);
  assert.equal(page.mode.savedLabel('310'), 'Saved for the morning');
  assert.equal(page.mode.reconcile(undefined), true);
  assert.equal(page.mode.savedLabel('310'), null);
  // With nothing to clear it changes nothing.
  const before = JSON.stringify(f.local[S.KEY].items);
  await f.secretary({ action: 'clear-auto', operationId: 'operation-own-' + (++operation) });
  assert.equal(JSON.stringify(f.local[S.KEY].items), before);
});

test('nothing is saved outside wind-down, for a refused link, or when the worker cannot be reached', async () => {
  const f = fixture(at(12));
  await f.mode.load();
  assert.equal(await f.mode.defer(loud), null);
  assert.equal(f.sent.length, 0);
  f.clock.now = at(23, 30);
  assert.equal(await f.mode.defer({ id: '1', url: 'https://x.com/messages/1', text: 'x' }), null);
  assert.equal((await f.list()).length, 0);
  for (const send of [async () => { throw Error('Extension context invalidated'); }, async () => undefined, async () => ({ error: 'Queue unavailable on this page' })]) {
    const mode = M.createMode({ sync: { get: async () => ({ [M.KEY]: on }) } }, send, () => at(23, 30));
    await mode.load();
    assert.equal(await mode.defer(loud), null);
    assert.equal(mode.savedLabel('101'), null);
  }
});

test('only the schedule fields and start / stop / clear change the setting; bad stored values read as off', async () => {
  const f = fixture(at(15), W.settings());
  await f.mode.load();
  assert.equal(f.mode.status().goal, null);
  await f.mode.schedule({ enabled: true, bedtime: 22 * 60, leadMinutes: 30, wake: 6 * 60 });
  assert.deepEqual([f.sync[M.KEY].enabled, f.sync[M.KEY].bedtime], [true, 22 * 60]);
  await assert.rejects(async () => f.mode.schedule({ manualUntil: 5 }), /Invalid wind-down setting/);
  await assert.rejects(async () => f.mode.schedule({ bedtime: 6 * 60 }), /Invalid wind-down setting/);
  assert.equal(f.mode.setting().bedtime, 22 * 60, 'a refused change is not adopted');
  await f.mode.act('start');
  assert.deepEqual([f.mode.status().phase, f.mode.status().source], ['night', 'manual']);
  assert.equal(f.sync[M.KEY].manualUntil, at(15) + 480 * 60000);
  await f.mode.act('stop');
  assert.equal(f.mode.status().goal, null);
  f.clock.now = at(22, 15);
  assert.equal(f.mode.status().phase, 'night');
  await f.mode.act('stop');
  assert.deepEqual([f.mode.status().goal, f.mode.status().skipped], [null, true]);
  await f.mode.act('clear');
  assert.equal(f.mode.status().goal, 'wind_down');
  assert.equal(f.mode.accept({ bedtime: -4 }).enabled, false);
  assert.equal(f.mode.accept(undefined).enabled, false);
});

test('the extension loads the core before its users, packages it, and keeps it off the network', () => {
  const manifest = JSON.parse(read('manifest.json'));
  const x = manifest.content_scripts.find(script => script.js.includes('content.js')).js;
  assert.ok(x.indexOf('wind-down-core.js') < x.indexOf('wind-down-mode.js'));
  assert.ok(x.indexOf('wind-down-mode.js') < x.indexOf('content.js'));
  const popup = read('popup.html');
  assert.ok(popup.indexOf('wind-down-core.js') < popup.indexOf('wind-down-mode.js'));
  assert.ok(popup.indexOf('wind-down-mode.js') < popup.indexOf('<script src="popup.js">'));
  for (const id of ['windDownEnabled', 'windDownBedtime', 'windDownLead', 'windDownWake', 'windDownNow']) assert.match(popup, new RegExp(`id="${id}"`));
  for (const file of ['wind-down-core.js', 'wind-down-mode.js']) {
    assert.match(read('build.sh'), new RegExp(file.replace('.', '\\.')));
    assert.doesNotMatch(read(file), /\bfetch\s*\(|XMLHttpRequest|sendBeacon/);
  }
  assert.deepEqual(manifest.permissions, ['storage', 'activeTab'], 'no new permissions');
});
