const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function load() {
  const context = { URL, console, chrome: { storage: { sync: { get() {}, set() {} }, onChanged: { addListener() {} } } } };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read('filter.js'), context);
  return context.window;
}

const { XFPBlockedSources: B, VibeFilter } = load();
const nyt = { blockedSourcePresets: ['nyt'], blockedSources: [] };

test('blocked sources are off by default', () => {
  assert.deepEqual([...VibeFilter.settings.blockedSourcePresets], []);
  assert.deepEqual([...VibeFilter.settings.blockedSources], []);
  assert.equal(B.hasRules(VibeFilter.settings), false);
  assert.equal(B.match({ handles: ['nytimes'], links: ['https://www.nytimes.com/x'] }, VibeFilter.settings), null);
  assert.equal(B.match({ handles: ['nytimes'] }, {}), null);
});

test('NYT preset hides NYT accounts, case-insensitively, including quoted authors', () => {
  assert.deepEqual({ ...B.match({ handles: ['NYTimes'] }, nyt) }, { label: 'The New York Times', reason: 'account' });
  assert.equal(B.match({ handles: ['@nytopinion'] }, nyt)?.reason, 'account');
  assert.equal(B.match({ handles: ['friend', 'nytpolitics'] }, nyt)?.reason, 'account');
  assert.equal(B.match({ handles: ['nytimesfan', 'notnytimes', 'friend'] }, nyt), null);
});

test('NYT preset hides links to nytimes.com, its subdomains and nyti.ms', () => {
  for (const link of [
    'https://www.nytimes.com/2026/12/20/us/story.html',
    'https://cooking.nytimes.com/recipes/1',
    'From nytimes.com',
    'nytimes.com/2026/12/20/us/sto…',
    'https://nyti.ms/3abc',
    'Read this: nyti.ms/3abc today',
    'NYTIMES.COM',
    '(nytimes.com)',
    'https://www.nytimes.com/2026/12/20/us/very-long-sto…',
    'Headline here From nytimes.com',
    'Sources: (nytimes.com), example.org',
    'see nytimes.com, then rest',
    '(https://nytimes.com)',
    'https://user@nytimes.com:443/a',
    'From nytimes.com: a story',
    '"nytimes.com"',
    '\u201cnytimes.com\u201d'
  ]) {
    assert.equal(B.match({ handles: ['friend'], links: [link] }, nyt)?.reason, 'link', link);
  }
});

test('lookalike domains and mentions are not NYT', () => {
  for (const link of [
    'https://notnytimes.com/a', 'https://nytimes.com.evil.example/a', 'nytimes.community',
    'I disagree with @nytimes here', 'the nytimes building', 'https://t.co/abc123', 'mail me at x@nytimes.com',
    // Domains elsewhere in a URL are not its source (credentials, path, query, fragment).
    'https://nytimes.com@notnyt.example/story', 'https://example.org/articles/nytimes.com',
    'https://example.org/?next=https://nytimes.com/story', 'https://example.org/a#nytimes.com',
    'see example.org/articles/nytimes.com today', 'example.org/?u=nyti.ms/abc',
    'read https://example.org/?next=https://nytimes.com/story now',
    // Punctuation is valid inside URLs and must not split one into two hosts.
    'https://example.org/articles/(nytimes.com)', 'https://example.org/?topics=other,nytimes.com',
    'https://example.org/#other;nytimes.com', 'see (https://example.org/a,nytimes.com) now',
    'example.org/articles/(nytimes.com)', 'example.org/?topics=a;nytimes.com',
    'https://example.org\\@nytimes.com/', 'https://example.org:443/nytimes.com',
    // Quotes and angle brackets can sit inside a URL too.
    'https://example.org/path"nytimes.com', 'https://example.org/?q=<nytimes.com>',
    'https://example.org/#x\u201cnytimes.com', 'see https://example.org/path"nytimes.com" now'
  ]) {
    assert.equal(B.match({ handles: ['friend'], links: [link] }, nyt), null, link);
    assert.equal(B.match({ handles: ['friend'], hrefs: [link] }, nyt), null, `href ${link}`);
  }
});

test('hrefs count only by their parsed hostname', () => {
  for (const href of ['https://www.nytimes.com/a', 'https://cooking.nytimes.com/r', 'https://nyti.ms/x', 'https://user@nytimes.com:443/a']) {
    assert.equal(B.match({ hrefs: [href] }, nyt)?.reason, 'link', href);
  }
  for (const href of ['https://example.org/path%22nytimes.com', 'https://example.org/?q=%3Cnytimes.com%3E',
    'https://nytimes.com@example.org/', '/nytimes.com', 'javascript:nytimes.com', 'not a url nytimes.com']) {
    assert.equal(B.match({ hrefs: [href] }, nyt), null, href);
  }
});

test('Google News publisher names match the NYT preset', () => {
  assert.equal(B.match({ publisher: 'The New York Times' }, nyt)?.reason, 'publisher');
  assert.equal(B.match({ publisher: 'New York Post' }, nyt), null);
});

test('custom list accepts domains, URLs and @accounts and reports invalid entries', () => {
  const parsed = B.parseList('Example.com\n@SomeOne, https://www.foo.org/path\n\nnot a domain\n@bad-handle!\nexample.com');
  assert.deepEqual([...parsed.entries], ['example.com', '@someone', 'foo.org']);
  assert.deepEqual([...parsed.invalid], ['not a domain', '@bad-handle!']);
  const settings = { blockedSourcePresets: [], blockedSources: parsed.entries };
  assert.deepEqual({ ...B.match({ handles: ['someone'] }, settings) }, { label: '@someone', reason: 'account' });
  assert.equal(B.match({ links: ['https://news.example.com/a'] }, settings)?.label, 'example.com');
  assert.equal(B.match({ links: ['https://nytimes.com/a'] }, settings), null);
});

test('unknown presets are ignored', () => {
  assert.equal(B.hasRules({ blockedSourcePresets: ['nope'] }), false);
});

test('preset list is small and documented in the README', () => {
  const preset = B.PRESETS.nyt;
  assert.ok(preset.handles.length <= 25);
  const readme = read('README.md');
  assert.match(readme, /Blocked sources/);
  for (const handle of preset.handles) assert.match(readme, new RegExp(`@${handle}\\b`), handle);
});

test('content scripts and popup use the shared matcher, loaded before them', () => {
  const manifest = JSON.parse(read('manifest.json'));
  for (const script of manifest.content_scripts) {
    const index = script.js.indexOf('filter.js');
    assert.ok(index >= 0);
    for (const file of ['content.js', 'content-googlenews.js']) {
      if (script.js.includes(file)) assert.ok(script.js.indexOf(file) > index);
    }
  }
  assert.match(read('content.js'), /XFPBlockedSources\.match\(/);
  assert.match(read('content-googlenews.js'), /XFPBlockedSources\.match\(/);
  const popup = read('popup.html');
  assert.ok(popup.indexOf('src="filter.js"') >= 0 && popup.indexOf('src="filter.js"') < popup.indexOf('src="popup.js"'));
  assert.match(popup, /id="blockNyt"/);
  assert.doesNotMatch(popup, /id="blockNyt"[^>]*checked/);
});
