// Synthetic pages only. Run with the repo's Playwright or XFP_PLAYWRIGHT.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.XFP_PLAYWRIGHT || 'playwright');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const negative = 'Furious hateful enemy trash outrage';
const profile = name => `<a data-testid="AppTabBar_Profile_Link" href="/${name}"></a>`;
const switcher = name => `<button data-testid="SideNav_AccountSwitcher_Button"><span>@${name}</span></button>`;
function post(id, author, { text = negative, before = '', after = '', social = '' } = {}) {
  return `<div data-testid="cellInnerDiv" id="cell${id}"><article data-testid="tweet" id="p${id}" style="min-height:80px">
    ${social}<div data-testid="User-Name"><a href="/${author}"><span>@${author}</span></a>
      <a href="/${author}/status/${id}"><time datetime="2026-11-18T23:00:00Z">1h</time></a></div>
    ${before}<div data-testid="tweetText">${text}</div>${after}</article></div>`;
}

function setup({ local = {}, sync = {} } = {}) {
  const watchers = [];
  const messages = [];
  const writes = [];
  function area(data, name) {
    return {
      async get(keys, callback) {
        const selected = keys == null ? Object.keys(data) : [].concat(keys);
        const result = Object.fromEntries(selected.map(key => [key, data[key]]).filter(([, value]) => value !== undefined));
        callback?.(result);
        return result;
      },
      async set(values, callback) {
        const changes = Object.fromEntries(Object.entries(values).map(([key, value]) => {
          const oldValue = data[key];
          data[key] = structuredClone(value);
          return [key, { newValue: value, oldValue }];
        }));
        watchers.forEach(fn => fn(changes, name));
        callback?.();
      },
      async remove(key) { delete data[key]; }
    };
  }
  window.chrome = {
    storage: {
      sync: area({ vibeFilterSettings: { useAI: false, showScores: true }, ...sync }, 'sync'),
      local: area(local, 'local'),
      onChanged: { addListener(fn) { watchers.push(fn); } }
    },
    runtime: {
      getManifest: () => ({ version: '1.7.0' }),
      onMessage: { addListener(fn) { messages.push(fn); } },
      async sendMessage(message) {
        if (message.type === 'XFP_SECRETARY' && message.action === 'list') return { schemaVersion: 1, revision: 1, config: {}, items: window.queueItems || [], now: Date.now() };
        if (message.type === 'XFP_SECRETARY') { window.queued.push(structuredClone(message)); return window.queueFull ? { ok: true, saved: false, full: true } : { ok: true, saved: true, revision: window.queued.length }; }
        if (message.type !== 'XFP_SCORE_BATCH') throw Error('Unexpected scoring call');
        window.scoreRequests.push(...message.texts);
        const scores = await Promise.all(message.texts.map(text => {
          if (!text.startsWith('fixture-delay')) return null;
          return new Promise(resolve => (window.pendingScores[text] ||= []).push(resolve));
        }));
        return { scores, provider: 'fixture', providerName: 'Fixture' };
      }
    },
    tabs: { query: async () => [] }
  };
  window.receive = message => new Promise(resolve => messages.forEach(fn => fn(message, {}, resolve)));
  window.writes = writes;
  window.tweetDB = {
    ready: Promise.resolve(),
    saveTweet: async tweet => { writes.push(structuredClone(tweet)); },
    getStats: async () => ({ tweetCount: writes.length })
  };
  window.pendingScores = {};
  window.queued = [];
  window.scoreRequests = [];
}

async function fixture(browser, { host = 'x.com', route = '/home', posts = '', nav = profile('Mine'),
  background = '#fff', local, sync, touch } = {}) {
  const context = await browser.newContext({
    viewport: { width: 960, height: 680 },
    hasTouch: !!touch
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', req => req.request().isNavigationRequest()
    ? req.fulfill({ contentType: 'text/html', body: `<!doctype html><body style="background:${background};margin:0">${nav}<main data-testid="primaryColumn"><section role="region" id="posts">${posts}</section></main>` })
    : req.abort());
  await page.goto(`https://${host}${route}`);
  await page.evaluate(setup, { local, sync });
  await page.addStyleTag({ content: read('styles.css') });
  for (const file of ['mobile.js', 'providers.js', 'filter.js', 'page-context.js', 'wind-down-core.js', 'wind-down-mode.js']) {
    await page.addScriptTag({ content: read(file) });
  }
  await page.addScriptTag({ content: read('content.js') });
  await page.locator('.xfp-floating-panel').waitFor({ state: 'attached' });

  let checks = 0;
  async function check(condition, data) {
    await page.waitForFunction(condition, data, { timeout: 5000 });
    checks++;
  }
  async function settings(settings) {
    await page.evaluate(settings => window.receive({ type: 'UPDATE_SETTINGS', settings }), settings);
  }
  async function navigate(url, posts) {
    await page.evaluate(({ url, posts }) => {
      history.pushState({}, '', url);
      if (posts !== undefined) document.querySelector('#posts').innerHTML = posts;
    }, { url, posts });
  }
  async function add(posts, target = '#posts') {
    await page.evaluate(({ posts, target }) => document.querySelector(target).insertAdjacentHTML('beforeend', posts), { posts, target });
  }
  async function state(id, expected) {
    try {
      await check(({ id, expected }) => {
        const article = document.getElementById('p' + id);
        if (!article) return false;
        const row = article.previousElementSibling;
        return ({
          hidden: !!article.closest('.xfp-hidden'),
          dim: !!article.closest('.xfp-dimmed'),
          stub: article.hidden && row?.matches('.xfp-stub') && row.textContent.includes('Hidden by XFeed Paradise'),
          shown: !article.hidden && row?.matches('.xfp-stub') && row.textContent.includes('Shown by you'),
          threshold: !article.hidden && row?.matches('.xfp-stub') && row.textContent.includes('Below threshold'),
          visible: !article.hidden && !article.closest('.xfp-hidden, .xfp-dimmed')
        })[expected];
      }, { id, expected });
    } catch (error) {
      throw new Error(`${page.url()} post ${id} expected ${expected}; page errors: ${errors.join(', ')}`, { cause: error });
    }
  }
  async function banner(text) {
    try {
      await check(text => {
        const banner = document.querySelector('.xfp-context-banner');
        return text ? banner?.firstElementChild.textContent.includes(text) : !banner;
      }, text);
    } catch (error) {
      throw new Error(`${page.url()} wanted banner "${text}"; got "${await page.locator('.xfp-context-banner').allTextContents()}"`, { cause: error });
    }
  }
  async function close() {
    assert.deepEqual(errors, []);
    await context.close();
    return checks;
  }

  return { page, check, settings, navigate, add, state, banner, close };
}

async function browsingAndParticipation(browser) {
  const ownRepost = post(3, 'bystander', { social: '<a href="/Mine"><span data-testid="socialContext">Ha republicado</span></a>' });
  const f = await fixture(browser, { posts: post(1, 'another') + post(2, 'MINE') + ownRepost });
  const { page, check, settings, navigate, add, state, banner } = f;
  await state(1, 'hidden');
  await state(2, 'visible');
  await state(3, 'visible');
  await banner(null);
  await check(() => document.querySelector('.xfp-floating-badge').textContent === '1');

  await settings({ filterMode: 'dim' });
  await state(1, 'dim');
  await state(2, 'visible');
  await settings({ filterMode: 'label' });
  await state(1, 'stub');
  await banner(null);
  await settings({ enabled: false });
  await state(1, 'visible');
  await settings({ enabled: true, filterMode: 'hide' });
  await state(1, 'hidden');

  await navigate('/mine/likes');
  await banner('Filter paused on your profile');
  await state(1, 'visible');
  await check(() => document.querySelector('#p1 .xfp-vibe-indicator') &&
    document.querySelector('.xfp-floating-btn').ariaLabel.includes('Filter paused here') &&
    getComputedStyle(document.querySelector('.xfp-floating-badge')).display === 'none');
  await navigate('/i/bookmarks');
  await banner('Filter paused on bookmarks');
  await state(1, 'visible');
  await navigate('/another');
  await state(1, 'stub');
  await banner('1 post hidden');
  await navigate('/i/lists/9');
  await state(1, 'hidden');
  await banner(null);

  const ancestors = post(10, 'parent') + post(11, 'middle');
  const focal = post(12, 'another');
  const reply = post(13, 'someone');
  await navigate('/another/status/12', ancestors + focal + reply);
  await state(10, 'visible');
  await state(11, 'visible');
  await state(12, 'visible');
  await state(13, 'hidden');
  await banner(null);
  await add(post(14, 'mine'));
  await banner('You’re in this thread');
  await state(13, 'stub');
  await state(14, 'visible');
  await page.evaluate(() => document.querySelector('#cell14').remove());
  await banner('You’re in this thread');
  await page.evaluate(() => document.querySelector('#cell12').remove());
  await state(13, 'visible');

  const addressedToYou = '<div data-testid="replyingTo">En réponse à <a href="/MINE">@MINE</a></div>';
  await navigate('/another/status/12?thread=2', ancestors + post(12, 'another', { before: addressedToYou }) + reply);
  await state(13, 'stub');
  await banner('1 reply hidden');
  await check(() => document.querySelector('.xfp-context-banner').nextElementSibling?.id === 'posts');
  await page.evaluate(() => document.querySelector('.xfp-context-banner').remove());
  await banner('1 reply hidden');
  await navigate('/another/status/12/photo/1');
  await state(13, 'visible');
  await banner('Filter paused on this view');

  await navigate('/home', post(25, 'another'));
  await state(25, 'hidden');
  await page.evaluate(() => {
    const article = document.querySelector('#cell25');
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.append(dialog);
    dialog.append(article);
  });
  await state(25, 'visible');
  await add(post(26, 'another'), '[role=dialog]');
  await state(26, 'visible');
  await check(() => !window.writes.some(tweet => tweet.id === '26'));

  await navigate('/messages', post(28, 'another'));
  await banner('Filter paused on messages');
  await state(28, 'visible');
  await check(() => !window.writes.some(tweet => tweet.id === '28'));
  return f.close();
}

async function overridesAndLateScores(browser) {
  const f = await fixture(browser, {
    host: 'twitter.com', route: '/search?q=first', background: '#15202b', touch: true,
    sync: { vibeFilterSettings: { useAI: true, showScores: true } },
    posts: post(31, 'another') + post(32, 'another', { text: 'fixture-delay-32' }) +
      '<div style="height:1200px"></div>' + post(33, 'another', { text: 'fixture-delay-33' })
  });
  const { page, check, settings, navigate, add, state, banner } = f;
  await state(31, 'stub');
  await banner('1 result hidden');
  await check(() => document.querySelector('.xfp-context-banner').dataset.theme === 'dark');
  const expand = page.getByRole('group', { name: /Hidden by XFeed Paradise/ }).getByRole('button', { name: 'Show', exact: true });
  await expand.focus();
  await page.keyboard.press('Enter');
  await state(31, 'shown');
  await check(() => document.activeElement.textContent === 'Hide' && document.activeElement.ariaExpanded === 'true');
  await page.keyboard.press('Enter');
  await state(31, 'stub');
  await check(() => document.activeElement.textContent === 'Show' && document.activeElement.ariaExpanded === 'false' &&
    document.activeElement.getBoundingClientRect().height >= 44);
  await page.keyboard.press('Enter');
  await state(31, 'shown');

  await check(() => pendingScores['fixture-delay-32']?.length && pendingScores['fixture-delay-33']?.length);
  await page.evaluate(() => {
    pendingScores['fixture-delay-32'][0](-82);
    pendingScores['fixture-delay-33'][0](-82);
  });
  await state(32, 'threshold');
  await state(33, 'stub');
  await page.locator('#p32').locator('xpath=preceding-sibling::*[1]').getByRole('button', { name: 'Hide' }).click();
  await state(32, 'stub');

  await settings({ filterMode: 'dim' });
  await state(32, 'dim');
  await banner('2 results dimmed');
  await page.locator('#p32 [data-testid="tweetText"]').tap();
  await check(() => document.querySelector('#cell32').classList.contains('xfp-revealed'));
  await state(31, 'visible');
  await settings({ filterMode: 'hide' });
  await state(31, 'shown');
  await state(32, 'stub');

  await page.getByRole('button', { name: 'Show all', exact: true }).click();
  await banner('Showing all on this visit');
  await state(32, 'visible');
  await add(post(34, 'newpost'));
  await state(34, 'visible');
  await navigate('/search?q=second');
  await banner('3 results hidden');
  await state(31, 'shown');
  await state(34, 'stub');
  await page.getByRole('button', { name: 'Always show in search' }).click();
  await banner('Filter paused on search');
  await state(34, 'visible');
  await check(async () => (await chrome.storage.sync.get('xfp_context_search')).xfp_context_search === 'off');
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await page.getByLabel('Search', { exact: true }).selectOption('disclose');
  await state(34, 'stub');

  await navigate('/notifications/mentions', post(35, 'another') + '<div data-testid="notification" id="native">Followed you</div>');
  await banner('1 mention hidden');
  await state(35, 'stub');
  await check(() => document.querySelector('#native').getBoundingClientRect().height > 0);
  await page.evaluate(() => {
    document.body.style.backgroundColor = '#000';
    document.querySelector('#p35 a[href*="/status/"]').href = '/another/status/31';
  });
  await state(35, 'shown');
  await check(() => document.querySelector('.xfp-context-banner').dataset.theme === 'dark');

  await page.evaluate(() => document.querySelector('#p35 a[href*="/status/"]').remove());
  await state(35, 'visible');
  await check(() => !document.querySelector('#cell35 .xfp-stub'));

  await navigate('/search?q=late', post(36, 'another', { text: 'fixture-delay' }));
  await state(36, 'visible');
  await check(() => !!window.pendingScores['fixture-delay']?.length);
  await navigate('/i/bookmarks', post(36, 'another') + post(37, 'another'));
  await banner('Filter paused on bookmarks');
  await page.evaluate(() => pendingScores['fixture-delay'][0](-95));
  await check(() => !VibeFilter.batchProcessing);
  await state(36, 'visible');
  await check(() => !document.querySelector('#p36 .xfp-vibe-indicator').textContent.includes('-95'));
  return f.close();
}

async function refinementHandoff(browser) {
  const pendingNav = post(51, 'another', { text: 'fixture-delay-route' });
  const f = await fixture(browser, {
    sync: { vibeFilterSettings: { useAI: true, showScores: true } },
    posts: pendingNav
  });
  const { page, check, settings, navigate, add, state } = f;
  const waitForRequest = text => check(text => pendingScores[text]?.length === 1, text);
  const resolve = (text, score = -85) => page.evaluate(({ text, score }) => pendingScores[text][0](score), { text, score });

  // Replace a pending card across routes. One transport result belongs to
  // the new eligible card with the same ID and text.
  await waitForRequest('fixture-delay-route');
  await navigate('/explore', pendingNav);
  await check(() => writes.filter(tweet => tweet.id === '51').length === 2);
  await resolve('fixture-delay-route');
  await state(51, 'hidden');
  await check(() => pendingScores['fixture-delay-route'].length === 1 &&
    writes.filter(tweet => tweet.id === '51' && tweet.scoredWithAI).length === 1);

  // Recycle a node to another post on the same route, with the original
  // pending post mounted in a new cell.
  const pendingRecycle = post(52, 'another', { text: 'fixture-delay-recycle' });
  await add(pendingRecycle);
  await waitForRequest('fixture-delay-recycle');
  await page.evaluate(post => {
    const article = document.querySelector('#p52');
    article.id = 'p53';
    article.querySelector('a[href*="/status/"]').href = '/another/status/53';
    article.querySelector('[data-testid="tweetText"]').textContent = 'Wonderful progress';
    document.querySelector('#posts').insertAdjacentHTML('beforeend', post);
  }, pendingRecycle.replace('id="cell52"', 'id="replacement52"'));
  await check(() => writes.filter(tweet => tweet.id === '52').length === 2);
  await resolve('fixture-delay-recycle');
  await state(52, 'hidden');
  await state(53, 'visible');
  await check(() => !writes.some(tweet => tweet.id === '53' && tweet.scoredWithAI));

  // A late result cannot apply to changed text even when the ID is unchanged.
  await add(post(54, 'another', { text: 'fixture-delay-old-text' }));
  await waitForRequest('fixture-delay-old-text');
  await page.evaluate(() => {
    document.querySelector('#p54 [data-testid="tweetText"]').textContent = 'Wonderful progress';
  });
  await check(() => writes.some(tweet => tweet.id === '54' && tweet.text === 'Wonderful progress'));
  await resolve('fixture-delay-old-text');
  await check(() => !VibeFilter.batchProcessing);
  await state(54, 'visible');
  await check(() => !writes.some(tweet => tweet.id === '54' && tweet.scoredWithAI));

  // Cache the finished request while filtering is off, then reconcile it
  // into the same mounted card when filtering is enabled again.
  await add(post(55, 'another', { text: 'fixture-delay-disabled' }));
  await waitForRequest('fixture-delay-disabled');
  await settings({ enabled: false });
  await resolve('fixture-delay-disabled');
  await check(() => !VibeFilter.batchProcessing && !writes.some(tweet => tweet.id === '55' && tweet.scoredWithAI));
  await state(55, 'visible');
  await settings({ enabled: true });
  await state(55, 'hidden');
  await check(() => writes.filter(tweet => tweet.id === '55' && tweet.scoredWithAI).length === 1);
  return f.close();
}

async function isolatedStubRemoval(browser) {
  const f = await fixture(browser, { route: '/search?q=stub', posts: post(56, 'another') });
  const { page, check, state, settings, banner } = f;
  await state(56, 'stub');
  await banner('1 result hidden');
  // Let initialization finish. Then remove just the row, with no navigation,
  // settings change, or non-extension mutation to trigger a rescan.
  await page.locator('.xfp-load-more-container').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    window.originalPost = document.querySelector('#p56');
    window.originalPost.previousElementSibling.remove();
  });
  await check(() => {
    const article = document.querySelector('#p56');
    return article === window.originalPost && article.hidden &&
      article.previousElementSibling?.querySelector('button')?.ariaExpanded === 'false' &&
      document.querySelectorAll('.xfp-stub').length === 1;
  });
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await state(56, 'shown');
  await settings({ enabled: false });
  await state(56, 'visible');
  await check(() => !document.querySelector('.xfp-stub'));
  return f.close();
}

async function identityFallbacks(browser) {
  const f = await fixture(browser, { nav: '', local: { xfp_me: 'MINE' }, route: '/mine/media', posts: post(40, 'other') });
  const { page, check, navigate, state, banner } = f;
  await banner('Filter paused on your profile');
  await state(40, 'visible');
  await navigate('/home', post(41, 'mine') + post(42, 'other'));
  await state(41, 'visible');
  await state(42, 'hidden');
  await page.evaluate(({ profile, switcher }) => {
    document.body.insertAdjacentHTML('afterbegin', profile + switcher);
  }, { profile: profile('Mine'), switcher: switcher('Other') });
  await state(41, 'hidden');
  await state(42, 'visible');
  await check(async () => (await chrome.storage.local.get('xfp_me')).xfp_me === 'other');
  await page.evaluate(() => chrome.storage.sync.set({ xfp_context_alwaysShowOwnPosts: false }));
  await state(42, 'hidden');
  await page.evaluate(() => {
    document.querySelector('[data-testid="AppTabBar_Profile_Link"]').remove();
    document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]').remove();
  });
  await navigate('/logout');
  await check(async () => !(await chrome.storage.local.get('xfp_me')).xfp_me);
  await page.evaluate(() => chrome.storage.sync.set({ xfp_context_alwaysShowOwnPosts: true }));
  await navigate('/home', '<div><div data-testid="UserAvatar-Container-newme"><a href="/NewMe"></a></div>' +
    '<div><div data-testid="tweetTextarea_0"></div></div></div>' + post(43, 'newme'));
  await check(async () => (await chrome.storage.local.get('xfp_me')).xfp_me === 'newme');
  await state(43, 'visible');
  return f.close();
}

async function popupPreferences(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(setup, { local: { popupSettingsExpanded: true } });
  // Later holds two ready entries: one the person saved, one wind-down saved.
  await page.addInitScript(() => {
    const entry = (id, extra) => ({ id: 'x:' + id, site: 'x', canonicalUrl: 'https://x.com/friend/status/' + id, schemaVersion: 1, revision: 1, title: 'Post ' + id,
      capturedAt: Date.now() - 7200000, dueAtUtc: Date.now() - 3600000, localDate: null, scheduleKind: 'instant', status: 'scheduled', ready: true, importance: false, ...extra });
    window.queueItems = [entry(11, { auto: 'wind-down', reason: 'Wind-down: saved for the morning' }), entry(12, { auto: 'wind-down', reason: 'Wind-down: saved for the morning' }), entry(13, {}),
      // Saved by wind-down and not due for a few seconds yet; Later's quiet hours would keep it from being "ready" anyway.
      entry(14, { auto: 'wind-down', reason: 'Wind-down: saved for the morning', dueAtUtc: Date.now() + 5000, ready: false })];
  });
  const files = new Set(['popup.html', 'popup.js', 'page-context.js', 'providers.js', 'secretary.js', 'secretary-ui.js', 'wind-down-core.js', 'wind-down-mode.js']);
  await page.route('**/*', request => {
    const url = new URL(request.request().url());
    const file = url.pathname.slice(1);
    if (url.origin !== 'https://fixture.invalid' || !files.has(file)) return request.abort();
    return request.fulfill({ contentType: file.endsWith('.html') ? 'text/html' : 'text/javascript', body: read(file) });
  });
  await page.goto('https://fixture.invalid/popup.html');
  const search = page.getByRole('combobox', { name: 'Search', exact: true });
  const profiles = page.getByRole('combobox', { name: 'Other profiles', exact: true });
  await search.waitFor();
  assert.equal(await search.inputValue(), 'disclose');
  assert.equal(await page.getByRole('combobox', { name: 'Your profile', exact: true }).inputValue(), 'off');
  await search.selectOption('off');
  await profiles.selectOption('normal');
  assert.deepEqual(await page.evaluate(() => chrome.storage.sync.get(['xfp_context_search', 'xfp_context_profile'])), {
    xfp_context_search: 'off', xfp_context_profile: 'normal'
  });
  await page.evaluate(() => chrome.storage.sync.set({ xfp_context_search: 'normal' }));
  assert.equal(await search.inputValue(), 'normal');
  // Later keeps what wind-down saved out of its "ready" count and list, in a group of its own that clears in one click.
  const later = () => page.evaluate(() => {
    const root = document.querySelector('[data-xfp-secretary="owned"]').shadowRoot;
    return { cue: root.querySelector('#cue').textContent, groups: [...root.querySelectorAll('section h3')].map(node => node.textContent),
      ready: [...[...root.querySelectorAll('section')].find(section => section.querySelector(':scope > h3')?.textContent.startsWith('Ready')).querySelectorAll('.item a')].map(node => node.textContent),
      summary: [...root.querySelectorAll('p')].find(node => node.textContent.startsWith('Review digest'))?.textContent };
  });
  await page.waitForFunction(() => document.querySelector('[data-xfp-secretary="owned"]')?.shadowRoot.querySelector('#cue')?.textContent.includes('ready'));
  const shown = await later();
  assert.equal(shown.cue, '1 ready · 2 saved for the morning · Later');
  assert.deepEqual(shown.ready, ['Post 13']);
  assert.ok(shown.groups.includes('Ready (1)') && shown.groups.includes('Saved for the morning (3)'), shown.groups.join(', '));
  assert.match(shown.summary, /1 ready · 0 scheduled · 0 saved · 3 saved for the morning$/);
  // The third comes due while the popup is open: the cue follows at the next refresh, with nothing else changed.
  await page.waitForTimeout(5200);
  await page.evaluate(() => chrome.storage.local.set({ xfpSecretaryV1: { touched: Date.now() } }));
  await page.waitForFunction(() => document.querySelector('[data-xfp-secretary="owned"]').shadowRoot.querySelector('#cue').textContent === '1 ready · 3 saved for the morning · Later');
  await page.evaluate(() => [...document.querySelector('[data-xfp-secretary="owned"]').shadowRoot.querySelectorAll('button')].find(node => node.textContent === 'Clear saved for the morning').click());
  await page.waitForFunction(() => window.queued.some(message => message.action === 'clear-auto'));
  assert.equal(await page.evaluate(() => window.queued.filter(message => message.action === 'clear-auto').length), 1);
  // Wind-down: off by default; the schedule saves on change; start and stop take one click each.
  const windDown = () => page.evaluate(async () => (await chrome.storage.sync.get('xfpWindDownV1')).xfpWindDownV1);
  assert.equal(await page.locator('#windDownEnabled').isChecked(), false);
  assert.equal(await page.locator('#windDownSummary').textContent(), 'Off. Turn it on to follow these times every day.');
  await page.locator('#windDownBedtime').evaluate(node => { node.value = '22:30'; node.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(async () => (await chrome.storage.sync.get('xfpWindDownV1')).xfpWindDownV1?.bedtime === 1350);
  assert.equal((await windDown()).enabled, false, 'changing a time does not turn it on');
  // Set the value and fire one change event, as a person's edit does.
  await page.locator('#windDownWake').evaluate(node => { node.value = '22:30'; node.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelector('#windDownSummary').textContent.startsWith('Not saved'));
  assert.equal((await windDown()).wake, 420, 'an impossible window is not saved');
  assert.equal(await page.locator('#windDownWake').inputValue(), '07:00', 'and the control goes back to what is stored');
  await page.locator('#windDownEnabled').check();
  await page.waitForFunction(async () => (await chrome.storage.sync.get('xfpWindDownV1')).xfpWindDownV1?.enabled === true);
  await page.locator('#windDownEnabled').uncheck();
  await page.waitForFunction(async () => (await chrome.storage.sync.get('xfpWindDownV1')).xfpWindDownV1?.enabled === false);
  await page.locator('#windDownNow').click();
  await page.waitForFunction(() => document.querySelector('#windDownNow').textContent === 'End wind-down');
  assert.ok((await windDown()).manualUntil > Date.now());
  assert.match(await page.locator('#windDownSummary').textContent(), /^On now · calm posts only on Home\. Held posts go to Later\.$/);
  await page.locator('#windDownNow').click();
  await page.waitForFunction(() => document.querySelector('#windDownNow').textContent === 'Wind down now');
  assert.equal((await windDown()).manualUntil, null);
  // The summary is readable: at least 12px.
  assert.ok(parseFloat(await page.locator('#windDownSummary').evaluate(node => getComputedStyle(node).fontSize)) >= 12);
  assert.deepEqual(errors, []);
  await context.close();
  return 19;
}

async function windDownHolds(browser) {
  // A manual wind-down is the full calm rule at any hour, so this does not depend on the clock.
  const on = { enabled: false, bedtime: 1380, leadMinutes: 60, wake: 420, calmAuthors: [], avoidAuthors: [], skipUntil: null, manualUntil: Date.now() + 3600000 };
  const kind = 'Wonderful lunch with a kind friend today';
  const { page, check, state, navigate, close } = await fixture(browser, {
    sync: { xfpWindDownV1: on, vibeFilterSettings: { useAI: false, showScores: true, filterMode: 'label' } },
    posts: post(71, 'slowrivers', { text: 'Rain on the lake at dusk, quietly.' }) + post(72, 'friend', { text: kind }) +
      post(73, 'Mine', { text: kind }) + post(74, 'angry') + post(75, 'weather', { text: 'Rain of missiles on the city overnight, dozens dead. Wonderful.' })
  });
  const rowStarts = (id, text) => check(({ id, text }) => document.getElementById('p' + id).hidden &&
    document.getElementById('p' + id).previousElementSibling?.textContent.startsWith(text), { id, text });
  await state(71, 'visible');
  await state(73, 'visible');   // own posts stay protected
  await rowStarts(72, 'Saved for later');
  await rowStarts(75, 'Saved for later');   // one calm word beside conflict words is not calm
  await check(() => window.queued.length === 2 && window.queued.every(m => m.action === 'defer' && m.reason === 'Wind-down: saved for later' && m.dueAtUtc > Date.now()) &&
    window.queued[0].url.endsWith('/friend/status/72'));
  await state(74, 'stub');      // below the ordinary threshold: hidden as before, and not offered to Later
  await check(() => [...document.querySelectorAll('.xfp-toast')].some(toast => toast.textContent.includes('Wind-down · calm posts only on Home')));
  await check(() => sessionStorage.length === 0 && localStorage.length === 0);   // nothing is written where the site could read it
  // Later no longer holds post 75 (removed or cleared there): its row stops claiming a save.
  await page.evaluate(() => chrome.storage.local.set({ xfpSecretaryV1: { schemaVersion: 1, items: { 'x:72': { id: 'x:72', status: 'scheduled', auto: 'wind-down' } } } }));
  await rowStarts(75, 'Held for wind-down');
  await rowStarts(72, 'Saved for later');
  // Show reveals one held post, as for any hidden post.
  await page.evaluate(() => document.getElementById('p72').previousElementSibling.querySelector('button').click());
  await check(() => !document.getElementById('p72').hidden);
  // Places the person went on purpose are left alone: nothing is held or saved there.
  await page.evaluate(() => { window.queued.length = 0; });
  for (const [url, id] of [['/search?q=lunch', 76], ['/notifications', 77], ['/friend', 78], ['/friend/status/79', 79], ['/explore', 83], ['/i/lists/123', 84], ['/i/communities/9', 85], ['/someone/lists', 86]]) {
    await navigate(url, post(id, 'friend', { text: kind }));
    await state(id, 'visible');
  }
  await check(() => window.queued.length === 0);
  // Back on Home, with the queue at a bound: the post is held and the row says so.
  await page.evaluate(() => { window.queueFull = true; });
  await navigate('/home', post(80, 'friend', { text: kind }));
  await rowStarts(80, 'Held for wind-down');
  // "End wind-down" from the popup reaches the page through storage.
  await page.evaluate(on => chrome.storage.sync.set({ xfpWindDownV1: { ...on, manualUntil: null } }), on);
  await check(() => !document.getElementById('p80').hidden && !document.getElementById('p80').previousElementSibling?.matches('.xfp-stub'));
  // Default Hide mode removes held posts from view and still offers them to Later.
  const hide = await fixture(browser, { sync: { xfpWindDownV1: on }, posts: post(81, 'friend', { text: kind }) + post(82, 'slowrivers', { text: 'A poem about the moon' }) });
  await hide.state(81, 'hidden');
  await hide.state(82, 'visible');
  await hide.check(() => window.queued.length === 1 && window.queued[0].url.endsWith('/friend/status/81'));
  // With the main filter off, wind-down holds nothing and says nothing.
  const off = await fixture(browser, { sync: { xfpWindDownV1: on, vibeFilterSettings: { enabled: false } }, posts: post(91, 'friend', { text: kind }) });
  await off.check(() => !document.getElementById('p91').hidden && !document.querySelector('.xfp-toast') && window.queued.length === 0);
  // A stored setting that cannot be read leaves the extension working with wind-down off.
  const broken = await fixture(browser, { sync: { xfpWindDownV1: { bedtime: 'late' } }, posts: post(95, 'friend', { text: kind }) + post(96, 'angry') });
  await broken.state(95, 'visible');
  await broken.state(96, 'hidden');
  // Later's own page controls collapse a post the person scheduled, but never an automatic save:
  // otherwise Show, ending wind-down and other pages would all leave the post blank.
  const later = await fixture(browser, { posts: post(97, 'friend', { text: kind }) + post(98, 'friend', { text: kind }) });
  await later.page.evaluate(() => {
    const entry = (id, extra) => ({ id: 'x:' + id, site: 'x', canonicalUrl: 'https://x.com/friend/status/' + id, schemaVersion: 1, revision: 1, title: 't',
      capturedAt: Date.now(), dueAtUtc: Date.now() + 3600000, localDate: null, scheduleKind: 'instant', status: 'scheduled', ready: false, ...extra });
    window.queueItems = [entry(97, { auto: 'wind-down', reason: 'Wind-down: saved for the morning' }), entry(98, {})];
  });
  await later.page.addStyleTag({ content: read('secretary.css') });
  for (const file of ['secretary.js', 'secretary-ui.js']) await later.page.addScriptTag({ content: read(file) });
  await later.check(() => document.getElementById('p98').classList.contains('xfp-secretary-deferred'));
  await later.check(() => !document.getElementById('p97').classList.contains('xfp-secretary-deferred') &&
    getComputedStyle(document.querySelector('#p97 [data-testid="tweetText"]')).display !== 'none');
  return await close() + await hide.close() + await off.close() + await broken.close() + await later.close();
}

const windDownManual = () => ({ enabled: false, bedtime: 1380, leadMinutes: 60, wake: 420, calmAuthors: [], avoidAuthors: [], skipUntil: null, manualUntil: Date.now() + 3600000 });

async function windDownScores(browser) {
  const settings = { xfpWindDownV1: windDownManual(), vibeFilterSettings: { useAI: true, showScores: true, filterMode: 'label' } };
  const tools = page => ({
    slow: (condition, data) => page.waitForFunction(condition, data, { timeout: 40000 }),
    sentFor: id => page.evaluate(id => window.queued.filter(m => m.url.endsWith('/status/' + id)).length, id),
    asked: value => page.evaluate(value => window.scoreRequests.filter(t => t === value).length, value),
    rowStarts: (id, label) => page.waitForFunction(({ id, label }) => document.getElementById('p' + id)?.previousElementSibling?.textContent.startsWith(label), { id, label }, { timeout: 40000 })
  });

  // 1. The provider answers slowly: the request stays out until the test resolves it.
  const slowText = 'fixture-delay-slow lunch with a kind friend';
  const late = await fixture(browser, { sync: settings, posts: post(69, 'friend', { text: slowText }) });
  const a = tools(late.page);
  await late.check(slowText => !!window.pendingScores[slowText]?.length, slowText);
  await a.rowStarts(69, 'Held for wind-down');
  // Past the retry point it is not asked for a second time: that would be paid for twice.
  await late.page.waitForTimeout(6500);
  assert.deepEqual([await a.asked(slowText), await a.sentFor(69)], [1, 0], 'a request still out is not repeated, and nothing is saved yet');
  await late.page.evaluate(slowText => window.pendingScores[slowText][0](60), slowText);
  await a.rowStarts(69, 'Saved for later');
  assert.deepEqual([await a.asked(slowText), await a.sentFor(69)], [1, 1]);

  // 2. The provider never returns a score for this post (the fixture answers null).
  const text = 'Wonderful lunch with a kind friend today';
  const never = await fixture(browser, { sync: settings, posts: post(63, 'friend', { text }) });
  const started = Date.now(), b = tools(never.page);
  await b.rowStarts(63, 'Held for wind-down');
  await never.check(text => window.scoreRequests.includes(text), text);
  assert.deepEqual([await b.sentFor(63), await b.asked(text)], [0, 1]);
  // After a few seconds it is asked for once more, and still not saved.
  await b.slow(text => window.scoreRequests.filter(t => t === text).length === 2, text);
  assert.equal(await b.sentFor(63), 0, 'not saved at the retry');
  // The page recycles the post's element. The wait belongs to the post, so it does not start again.
  await never.page.waitForTimeout(6000);   // recycle well into the wait, so a wait that started again would end clearly late
  await never.page.evaluate(() => document.getElementById('cell63').remove());
  await never.page.waitForTimeout(300);
  await never.add(post(63, 'friend', { text }));
  await b.rowStarts(63, 'Held for wind-down');
  // Still no score: saved on the score it has, about 25 seconds after it was first held.
  await b.rowStarts(63, 'Saved for later');
  const elapsed = Date.now() - started;
  assert.ok(elapsed > 20000 && elapsed < 29000, 'saved about 25 seconds after it was first held, not after the recycle: ' + elapsed);
  assert.deepEqual([await b.sentFor(63), await b.asked(text)], [1, 2], 'saved once; asked once at first and once more, not again after the recycle');
  return await late.close() + await never.close() + 8;
}

async function windDownGuards(browser) {
  const kind = 'lunch with a kind friend';
  // 1. A held post is not offered to Later until its AI score is in.
  const scored = await fixture(browser, {
    sync: { xfpWindDownV1: windDownManual(), vibeFilterSettings: { useAI: true, showScores: true, filterMode: 'label' } },
    posts: post(61, 'friend', { text: 'fixture-delay-fine ' + kind }) + post(62, 'friend', { text: 'fixture-delay-low ' + kind })
  });
  const sentFor = (page, id) => page.evaluate(id => window.queued.filter(m => m.url.endsWith('/status/' + id)).length, id);
  await scored.check(kind => pendingScores['fixture-delay-fine ' + kind]?.length && pendingScores['fixture-delay-low ' + kind]?.length, kind);
  await scored.check(() => [61, 62].every(id => document.getElementById('p' + id).hidden));
  await scored.page.waitForTimeout(600);   // long enough for a premature save to have been sent
  assert.equal(await scored.page.evaluate(() => window.queued.length), 0, 'nothing is saved while the score is out');
  await scored.check(() => [61, 62].every(id => document.getElementById('p' + id).previousElementSibling?.textContent.startsWith('Held for wind-down')));
  await scored.page.evaluate(kind => { pendingScores['fixture-delay-fine ' + kind][0](60); pendingScores['fixture-delay-low ' + kind][0](-85); }, kind);
  await scored.check(() => document.getElementById('p61').previousElementSibling?.textContent.startsWith('Saved for later'));
  await scored.check(() => document.getElementById('p62').previousElementSibling?.textContent.startsWith('Hidden by XFeed Paradise'));
  assert.deepEqual([await sentFor(scored.page, 61), await sentFor(scored.page, 62)], [1, 0], 'a post the model rates below the threshold is never saved');

  // 2. One request per post, however often the page is re-read, even when Later refuses it.
  const once = await fixture(browser, {
    sync: { xfpWindDownV1: windDownManual(), vibeFilterSettings: { useAI: false, showScores: true, filterMode: 'label' } },
    posts: post(60, 'slowrivers', { text: 'Rain on the lake at dusk, quietly.' })
  });
  await once.page.evaluate(() => { window.queueFull = true; });
  await once.navigate('/home', post(64, 'friend', { text: 'Wonderful ' + kind }));
  await once.check(() => document.getElementById('p64').previousElementSibling?.textContent.startsWith('Held for wind-down') && window.queued.length === 1);
  for (const id of [65, 66, 67]) {
    await once.add(post(id, 'slowrivers', { text: 'Rain on the lake at dusk, quietly.' }));
    await once.state(id, 'visible');
  }
  await once.page.evaluate(() => window.receive({ type: 'UPDATE_SETTINGS', settings: { showScores: false } }));
  await once.page.evaluate(() => window.receive({ type: 'UPDATE_SETTINGS', settings: { showScores: true } }));
  await once.page.waitForTimeout(400);
  assert.equal(await sentFor(once.page, 64), 1, 'the same post is offered once');

  // 3. The notice is shown once per phase, not on every change or re-read.
  const told = await fixture(browser, {
    sync: { xfpWindDownV1: windDownManual(), vibeFilterSettings: { useAI: false, showScores: true, filterMode: 'label' } },
    posts: post(68, 'friend', { text: 'Wonderful ' + kind })
  });
  await told.check(() => [...document.querySelectorAll('.xfp-toast')].some(toast => toast.textContent.includes('Wind-down · calm posts only on Home')));
  await told.page.evaluate(() => {
    window.toasts = 0;
    new MutationObserver(records => { for (const record of records) for (const node of record.addedNodes) if (node.classList?.contains('xfp-toast')) window.toasts++; })
      .observe(document.body, { childList: true });
  });
  // The same wind-down, written again (as another tab or the popup would). Each write reaches the notice code; the added post only lets the page settle.
  for (let n = 1; n <= 3; n++) {
    await told.page.evaluate(n => chrome.storage.sync.get('xfpWindDownV1').then(stored => chrome.storage.sync.set({ xfpWindDownV1: { ...stored.xfpWindDownV1, calmAuthors: ['calm' + n] } })), n);
    await told.add(post(68 + n, 'slowrivers', { text: 'Rain on the lake at dusk, quietly.' }));
    await told.state(68 + n, 'visible');
  }
  await told.page.waitForTimeout(400);
  assert.equal(await told.page.evaluate(() => window.toasts), 0, 'the notice is not repeated within a phase');
  // Ending wind-down and starting it again is a new occasion, and is announced.
  await told.page.evaluate(() => chrome.storage.sync.get('xfpWindDownV1').then(stored => chrome.storage.sync.set({ xfpWindDownV1: { ...stored.xfpWindDownV1, manualUntil: null } })));
  await told.check(() => !document.getElementById('p68').hidden);
  await told.page.evaluate(() => chrome.storage.sync.get('xfpWindDownV1').then(stored => chrome.storage.sync.set({ xfpWindDownV1: { ...stored.xfpWindDownV1, manualUntil: Date.now() + 3600000 } })));
  await told.check(() => window.toasts === 1);
  return await scored.close() + await once.close() + await told.close() + 4;
}

(async () => {
  const browser = await chromium.launch({
    channel: process.env.XFP_CHROME_CHANNEL || 'chrome', chromiumSandbox: true, headless: true
  });
  try {
    const checks = await browsingAndParticipation(browser) + await overridesAndLateScores(browser) +
      await identityFallbacks(browser) + await popupPreferences(browser) +
      await refinementHandoff(browser) + await isolatedStubRemoval(browser) + await windDownHolds(browser) + await windDownScores(browser) + await windDownGuards(browser);
    console.log(`PASS: ${checks} sandboxed Chrome fixture checks, plus keyboard, settings and zero page errors`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
