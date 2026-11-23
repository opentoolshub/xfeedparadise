// Static checks for the quiet hidden-post rows and context banner. Behaviour
// (grouping, focus, no movement on Show) runs in verification/check-page-context.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const rule = selector => {
  const start = css.indexOf(selector + ' {');
  assert.notEqual(start, -1, `missing rule ${selector}`);
  return css.slice(start, css.indexOf('}', start + selector.length));
};
const variables = block => Object.fromEntries([...block.matchAll(/--xfp-context-([a-z]+):\s*(#[0-9a-f]{6})/g)].map(match => [match[1], match[2]]));
const luminance = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
  .map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (a, b) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

const dark = variables(rule('.xfp-context-banner,\n.xfp-stub'));
const light = variables(rule('.xfp-context-banner[data-theme="light"],\n.xfp-stub[data-theme="light"]'));

test('row text and actions reach 4.5:1 on every X background', () => {
  // X themes: Lights out, Dim (both detected as dark) and Default.
  for (const [background, colors] of [['#000000', dark], ['#15202b', dark], ['#ffffff', light]]) {
    for (const name of ['fg', 'muted', 'accent']) {
      const ratio = contrast(colors[name], background);
      assert.ok(ratio >= 4.5, `${name} ${colors[name]} on ${background} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test('rows sit on the page background with no box', () => {
  const base = rule('.xfp-context-banner,\n.xfp-stub');
  assert.match(base, /background:\s*transparent/);
  assert.doesNotMatch(base, /border(-radius)?:/);
  assert.doesNotMatch(rule('.xfp-context-banner button,\n.xfp-stub button'), /border:\s*[1-9]/);
  assert.match(base, /padding:\s*6px 16px/, 'X post gutter');
  assert.match(base, /font:\s*400 15px\/20px/, 'X body type');
});

test('controls keep a visible focus ring, touch size and a stable width', () => {
  assert.match(rule('.xfp-context-banner button:focus-visible,\n.xfp-stub button:focus-visible,\n.xfp-context-settings :is(input, select):focus-visible'),
    /outline:\s*2px solid var\(--xfp-context-accent/);
  assert.match(css, /@media \(hover: none\) \{\s*\.xfp-context-banner button,\s*\.xfp-stub button \{\s*min-width: 44px;\s*min-height: 44px;/);
  assert.match(rule('}\n\n.xfp-stub button'), /min-width:\s*68px/);
  assert.match(rule('.xfp-grouped'), /display:\s*none !important/);
});
