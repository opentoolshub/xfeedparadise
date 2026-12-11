// Wind-down for feeds: one settings format (winddown.v1), the time logic and the
// calm rating. This file is shared byte for byte between the apps that use it;
// each repository pins its SHA-256 in a test. No dependencies, no I/O.
//
// The goal is `wind_down`. Only the person sets or ends it: the schedule is their
// standing instruction and ships off. A rating judges the post, never the person.
// Written without regular-expression lookbehind so it parses in older browsers.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.WindDown = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const FORMAT = 'winddown.v1';
  const DAY = 1440, MINUTE = 60000;
  const MAX_LEAD = 240, MAX_MANUAL = 480, MAX_AUTHORS = 200, MIN_DAYTIME = 60;
  const SKEW = 15; // minutes of clock difference tolerated between the device that set a value and the one reading it
  const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const defaults = Object.freeze({
    enabled: false, bedtime: 23 * 60, leadMinutes: 60, wake: 7 * 60,
    calmAuthors: Object.freeze([]), avoidAuthors: Object.freeze([]),
    skipUntil: null, manualUntil: null,
  });
  const fail = () => { throw new Error('Invalid wind-down setting'); };
  const minute = value => Number.isInteger(value) && value >= 0 && value < DAY;
  const handle = value => typeof value === 'string' ? value.trim().replace(/^@/, '').toLowerCase() : '';
  function authors(value) {
    if (!Array.isArray(value) || value.length > MAX_AUTHORS) fail();
    const seen = new Set();
    for (const entry of value) {
      const name = handle(entry);
      if (!/^[a-z0-9._-]{1,60}$/.test(name)) fail();
      seen.add(name);
    }
    return [...seen];
  }
  const until = value => value === null || value === undefined ? null : Number.isSafeInteger(value) && value > 0 ? value : fail();

  // Validate and complete a stored or submitted setting. Unknown keys are rejected.
  function settings(value) {
    if (value === null || value === undefined) value = {};
    if (typeof value !== 'object' || Array.isArray(value)) fail();
    for (const key of Object.keys(value)) if (!own(defaults, key)) fail();
    const merged = { ...defaults, ...value };
    if (typeof merged.enabled !== 'boolean' || !minute(merged.bedtime) || !minute(merged.wake)) fail();
    if (!Number.isInteger(merged.leadMinutes) || merged.leadMinutes < 0 || merged.leadMinutes > MAX_LEAD) fail();
    const night = (merged.wake - merged.bedtime + DAY) % DAY;
    // A window needs a night, and must leave some ordinary day.
    if (night === 0 || night + merged.leadMinutes > DAY - MIN_DAYTIME) fail();
    return {
      enabled: merged.enabled, bedtime: merged.bedtime, leadMinutes: merged.leadMinutes, wake: merged.wake,
      calmAuthors: authors(merged.calmAuthors), avoidAuthors: authors(merged.avoidAuthors),
      skipUntil: until(merged.skipUntil), manualUntil: until(merged.manualUntil),
    };
  }

  // Minute of the local day for a Date (or now).
  function localMinutes(date) {
    const d = date instanceof Date ? date : new Date(date ?? Date.now());
    return d.getHours() * 60 + d.getMinutes();
  }

  // What the schedule and tonight's choices mean at this local minute.
  //   goal    'wind_down' or null
  //   phase   'day' | 'easing' (calm first, stimulating held back) | 'night' (calm only)
  //   source  'schedule' | 'manual' | null
  //   skipped true when the person chose "show everything" for this window
  function phase(value, minuteOfDay, nowMs) {
    const s = settings(value);
    if (!minute(minuteOfDay) || !Number.isFinite(nowMs)) fail();
    const night = (s.wake - s.bedtime + DAY) % DAY;
    const sinceBed = (minuteOfDay - s.bedtime + DAY) % DAY;
    const toBed = (s.bedtime - minuteOfDay + DAY) % DAY;
    const toWake = (s.wake - minuteOfDay + DAY) % DAY || DAY;
    const inNight = sinceBed < night;
    const inEasing = !inNight && toBed > 0 && toBed <= s.leadMinutes;
    const scheduled = s.enabled && (inNight || inEasing);
    // Tonight's choices only ever come from apply(); a value further out than apply() can set is ignored.
    const manual = s.manualUntil !== null && s.manualUntil > nowMs && s.manualUntil <= nowMs + (MAX_MANUAL + SKEW) * MINUTE;
    const skipped = s.skipUntil !== null && s.skipUntil > nowMs && s.skipUntil <= nowMs + (DAY + SKEW) * MINUTE;
    const manualLeft = manual ? Math.ceil((s.manualUntil - nowMs) / MINUTE) : 0;
    if (skipped || (!scheduled && !manual)) {
      return { goal: null, phase: 'day', source: null, skipped: skipped && (scheduled || manual), scheduled, endsInMinutes: 0, startsInMinutes: s.enabled && !scheduled ? (toBed - s.leadMinutes + DAY) % DAY : null };
    }
    // Asking for it by hand means the full calm rule, whatever the hour.
    return {
      goal: 'wind_down', phase: manual || inNight ? 'night' : 'easing', source: manual ? 'manual' : 'schedule',
      skipped: false, scheduled, endsInMinutes: Math.max(scheduled ? toWake : 0, manualLeft), startsInMinutes: null,
    };
  }

  // The person's own controls. Nothing else may call these on their behalf.
  //   start  wind down now: for eight hours, or until wake if the schedule is on and that is sooner
  //   stop   show everything: ends a manual wind-down; inside the scheduled window it also
  //          skips the rest of that window (status.scheduled tells the two cases apart)
  //   clear  forget both choices and follow the schedule again
  function apply(value, action, minuteOfDay, nowMs) {
    const s = settings(value);
    const now = phase({ ...s, skipUntil: null, manualUntil: null }, minuteOfDay, nowMs);
    const toWake = (s.wake - minuteOfDay + DAY) % DAY || DAY;
    if (action === 'start') return { ...s, skipUntil: null, manualUntil: nowMs + (s.enabled ? Math.min(toWake, MAX_MANUAL) : MAX_MANUAL) * MINUTE };
    if (action === 'stop') return { ...s, manualUntil: null, skipUntil: now.scheduled ? nowMs + toWake * MINUTE : null };
    if (action === 'clear') return { ...s, skipUntil: null, manualUntil: null };
    return fail();
  }

  // ---- calm rating ----------------------------------------------------------
  const CALM_TAGS = Object.freeze(['calm', 'wind-down', 'winddown', 'sleep', 'peaceful', 'soothing', 'meditation', 'mantra', 'qigong', 'lullaby', 'bedtime']);
  const AVOID_TAGS = Object.freeze(['not-calm', 'stimulating']);
  // Whole words only. The leading boundary is a captured group, not a lookbehind. Longer
  // entries go first so a phrase wins over the single word it starts with.
  const words = list => new RegExp(`(^|[^\\p{L}\\p{N}])(${[...list].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  // One calm word is weak evidence: on a hand-checked sample of public tweets it was right
  // about one time in six, and two different calm words about one time in two. So a calm
  // verdict from words needs two different calm words and nothing stimulating.
  const CALM = words([
    'forest', 'woodland', 'ocean', 'tide', 'shore', 'rain', 'rainfall', 'raindrops', 'rain sounds', 'soundscape', 'river', 'lake', 'meadow', 'garden', 'sunrise', 'sunset', 'dusk', 'dawn', 'moon', 'moonlight', 'starlight', 'night sky', 'snow', 'snowfall', 'birdsong', 'clouds', 'mist',
    'quiet', 'quietly', 'calm', 'calming', 'peaceful', 'serene', 'gentle', 'gently', 'soothing', 'tranquil', 'restful', 'stillness', 'silence', 'slow living', 'unhurried',
    'breath', 'exhale', 'exhalations?', 'inhale', 'relax', 'relaxing', 'relaxation', 'prayer', 'blessings?', 'kindness', 'meditation', 'meditate', 'mantra', 'qigong', 'lullaby', 'bedtime', 'bedtime story', 'audiobook',
    'ambient', 'piano', 'cello', 'harp', 'lo-?fi', 'poem', 'poetry', 'watercolou?r', 'pottery', 'knitting', 'candle', 'candlelight', 'asmr',
  ]);
  const STIMULATING = words([
    'breaking', 'urgent', 'alert', 'outrage', 'outraged', 'scandal', 'slams', 'destroys?', 'war', 'attack', 'shooting', 'gunman', 'missiles?', 'bomb(?:s|ing)?', 'killed', 'kills', 'dead', 'deaths?', 'dying', 'murder', 'layoffs', 'fired', 'furious', 'panic', 'crisis', 'disaster', 'lawsuit', 'arrested', 'protest', 'riot', 'election', 'politics', 'political', 'congress', 'senate', 'president', 'trump', 'biden', 'gop', 'racist', 'racism', 'nazis?',
    'hot take', 'unpopular opinion', 'debate', 'debunk(?:ed|s)?', 'wrong about', 'controversial', 'you won.t believe', 'must[- ]read', 'game[- ]changer',
    'deadline', 'roadmap', 'startup', 'founders?', 'fundrais(?:e|ing)', 'funding', 'valuation', 'hiring', 'productivity', 'benchmarks?', 'launch(?:ed|ing)?', 'announcing', 'release notes', 'changelog',
    'agi', 'llms?', 'gpt', 'openai', 'anthropic', 'arxiv', 'stocks?', 'stock market', 'crypto', 'bitcoin',
  ]);
  // "AI" as written in capitals; lower-case "ai" is a common word in other languages.
  const SIGNALS = /(?:^|[^\p{L}\p{N}'\u2019])AI(?![\p{L}\p{N}])|[\u{1F6A8}\u{203C}\u{1F9F5}\u{1F525}]/gu;
  const CAPITALS = /(?:^|[^\p{L}])\p{Lu}{4,}(?![\p{L}])/gu;
  const count = (text, pattern) => (text.match(pattern) || []).length;
  // Different words only: a word repeated, or the same word in another form (calm, calming;
  // lo-fi, lofi), is still one signal.
  const stem = word => { let w = word.replace(/-/g, '').replace(/our$/, 'or'), last; do { last = w; w = w.replace(/(?:ing|ly|ness|s)$/, ''); } while (w !== last && w.length > 3); return w; };
  const distinct = (text, pattern) => new Set(Array.from(text.matchAll(pattern), match => stem(match[2]))).size;

  // Rate posts against one setting. `item` may carry: text, tags[], author (handle),
  // pick ('calm' | 'not'). Order of trust: the person's own pick, their tags, their
  // author lists, then words and shape. rater() validates the setting once.
  function rater(value) {
    const s = settings(value);
    const calmAuthors = new Set(s.calmAuthors), avoidAuthors = new Set(s.avoidAuthors);
    const result = (verdict, score, reason) => ({ verdict, score, reason });
    return function (item) {
      const post = item || {};
      if (post.pick === 'calm') return result('calm', 100, 'pick');
      if (post.pick === 'not') return result('stimulating', -100, 'pick');
      const tags = (Array.isArray(post.tags) ? post.tags : []).map(tag => String(tag).trim().replace(/^#/, '').toLowerCase());
      if (tags.some(tag => AVOID_TAGS.includes(tag))) return result('stimulating', -100, 'tag');
      if (tags.some(tag => CALM_TAGS.includes(tag))) return result('calm', 100, 'tag');
      const author = handle(post.author);
      if (author && avoidAuthors.has(author)) return result('stimulating', -100, 'author');
      if (author && calmAuthors.has(author)) return result('calm', 100, 'author');
      const raw = String(post.text == null ? '' : post.text).slice(0, 2000);
      const text = raw.toLowerCase();
      const calm = Math.min(3, distinct(text, CALM));
      const stimulating = Math.min(3, distinct(text, STIMULATING) + count(raw, SIGNALS));
      const shape = (count(raw, /!/g) >= 2 ? 10 : 0) + (count(raw, /\?/g) >= 2 ? 10 : 0) + (count(raw, CAPITALS) >= 2 ? 15 : 0);
      const score = Math.max(-100, Math.min(100, calm * 30 - stimulating * 35 - shape));
      // Calm needs two different calm words and nothing stimulating alongside them.
      return result(score >= 60 && !stimulating ? 'calm' : score <= -30 ? 'stimulating' : 'neutral', score, 'words');
    };
  }
  function rate(item, value) { return rater(value)(item); }

  // Does a post with this verdict belong in the feed during this phase?
  function allows(verdict, phaseName) {
    if (phaseName === 'night') return verdict === 'calm';
    if (phaseName === 'easing') return verdict !== 'stimulating';
    return true;
  }

  function clock(minuteOfDay) {
    if (!minute(minuteOfDay)) fail();
    return `${String(Math.floor(minuteOfDay / 60)).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`;
  }
  function parseClock(value) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value));
    return match ? Number(match[1]) * 60 + Number(match[2]) : fail();
  }

  return Object.freeze({ FORMAT, defaults, CALM_TAGS, AVOID_TAGS, settings, localMinutes, phase, apply, rater, rate, allows, clock, parseClock });
});
