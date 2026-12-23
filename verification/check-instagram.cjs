// Run with the repository's Playwright dependency and its Chromium installed.
const { chromium } = require('playwright');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const card = (id, type, label, caption) =>
      '<article id="' + id + '"><div><a href="/' + type + '/example/"><time>1h</time></a>' +
      '<div><span>' + label + '</span></div><div role="button"><svg width="16" height="16" aria-label="More options"></svg></div>' +
      '</div><p><span>' + caption + '</span></p></article>';
    await page.route('https://www.instagram.com/**', route => route.fulfill({
      contentType: 'text/html',
      body: '<main><article id="pick"><header><span>Suggested for you</span></header></article>' +
        '<article id="friend"><header>Friend</header><p>Suggested for you</p></article>' +
        card('modern', 'p', 'Suggested for you', 'Recommended post') +
        card('clip', 'reel', 'Suggested for you', 'Recommended video') +
        card('caption', 'p', 'Following', 'Suggested for you') +
        '<article id="unknown"><span>Suggested for you</span></article>' +
        '<div role="dialog"><article id="modal">Shared post</article></div></main>',
    }));
    await page.goto('https://www.instagram.com/');
    await page.evaluate(() => {
      window.state = {};
      window.chrome = { storage: {
        sync: { get: async () => state },
        onChanged: { addListener: callback => { window.changed = callback; } },
      } };
    });
    await page.addStyleTag({ path: path.join(root, 'instagram.css') });
    await page.addScriptTag({ path: path.join(root, 'content-instagram.js') });
    const visible = id => page.locator(id).evaluate(el => getComputedStyle(el).display !== 'none');
    async function mode(value, enabled = true) {
      await page.evaluate(([value, enabled]) => {
        state = { instagramHomeMode: value, vibeFilterSettings: { enabled } };
        changed({ instagramHomeMode: {} }, 'sync');
      }, [value, enabled]);
    }
    assert.equal(await visible('#pick'), false, 'default hides a suggested article');
    if (process.env.IG_SCREENSHOT) await page.screenshot({ path: process.env.IG_SCREENSHOT });
    assert.equal(await visible('#modern'), false, 'headerless suggestion');
    assert.equal(await visible('#clip'), false, 'video suggestion on Home');
    assert.ok(await visible('#caption'), 'a caption alone cannot hide a post');
    assert.ok(await visible('#unknown'), 'unrecognized structure stays visible');
    await page.locator('#modern div span').evaluate(el => { el.textContent = 'Following'; });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#modern')).display !== 'none');
    assert.ok(await visible('#friend'));
    await mode('off');
    assert.ok(await visible('#pick'), 'explicit Off overrides the default');
    await mode(undefined, false);
    assert.ok(await visible('#pick'), 'master switch overrides the default');
    await mode('suggested');
    assert.equal(await visible('#pick'), false);
    assert.ok(await visible('#friend'));
    await page.locator('#pick span').evaluate(el => { el.textContent = 'Following'; });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#pick')).display !== 'none');
    await mode('all');
    assert.equal(await visible('#friend'), false);
    assert.ok(await visible('#modal'));
    for (const route of ['/direct/inbox/', '/reels/', '/explore/', '/p/example/', '/profile/']) {
      await page.evaluate(route => history.pushState({}, '', route), route);
      assert.ok(await visible('#friend'), route);
    }
    await page.evaluate(() => history.pushState({}, '', '/'));
    assert.equal(await visible('#friend'), false);
    await mode('all', false);
    assert.ok(await visible('#friend'));
    await mode('off');
    assert.ok(await visible('#pick'));
    // Simulate Safari without Navigation API events and a suspended animation
    // frame. A route-only change must still restore the direct-message surface.
    await page.addInitScript(() => {
      Object.defineProperty(window, 'navigation', { value: undefined });
      window.requestAnimationFrame = () => 0;
      window.chrome = { storage: {
        sync: { get: async () => ({ instagramHomeMode: 'all' }) },
        onChanged: { addListener() {} },
      } };
    });
    await page.reload();
    await page.addStyleTag({ path: path.join(root, 'instagram.css') });
    await page.addScriptTag({ path: path.join(root, 'content-instagram.js') });
    assert.equal(await visible('#friend'), false);
    await page.evaluate(() => history.pushState({}, '', '/direct/inbox/'));
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#friend')).display !== 'none',
      undefined, { polling: 50, timeout: 3000 });
    console.log('Instagram Home modes, reused cards, master switch, dialogs and routes passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
