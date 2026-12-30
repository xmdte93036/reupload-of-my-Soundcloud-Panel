// The parts of the Electron app (Windows) that need no window. Run: node --test tests/*.js
const test = require('node:test');
const assert = require('node:assert');
const { ACTIONS, readKeys, keysLabel } = require('../shortcuts.js');
const { leadColor, coverTheme } = require('../cover-color.js');
const { isTrusted } = require('../server.js');

test('key presses become shortcuts, and a plain letter is refused', () => {
  assert.equal(readKeys({ key: 'p', code: 'KeyP', control: true, alt: true }), 'Control+Alt+P');
  assert.equal(readKeys({ key: '8', code: 'Numpad8', control: true }), 'Control+num8');
  assert.equal(readKeys({ key: '(', code: 'Digit9', control: true, shift: true }), 'Control+Shift+9');
  assert.equal(readKeys({ key: 'a', code: 'KeyQ', control: true }), 'Control+A'); // AZERTY
  assert.equal(readKeys({ key: 'F9', code: 'F9' }), 'F9');
  assert.equal(readKeys({ key: 'p', code: 'KeyP', shift: true }), '');
  assert.equal(readKeys({ key: 'Control', code: 'ControlLeft', control: true }), null);
  assert.equal(readKeys({}), null);
});

test('shortcuts read well in the menu', () => {
  assert.equal(keysLabel(ACTIONS[0].keys), 'Ctrl + Numpad 8');
  assert.equal(keysLabel('Super+numadd'), 'Win + Numpad +');
});

const pixels = (r, g, b, n) => Array.from({ length: n }, () => [r, g, b, 255]).flat();

test('the strongest hue of a cover wins, and grey covers stay neutral', () => {
  const [r, g, b] = leadColor([...pixels(70, 60, 50, 80), ...pixels(10, 30, 200, 20)]);
  assert.ok(b === 1 && r < 0.1 && g < 0.2);
  for (const v of [0, 128, 255]) assert.ok(Math.min(...leadColor(pixels(v, v, v, 50))) > 0.7);
  assert.match(coverTheme([1, 0, 0])['--card-bg'], /rgba\(66, 0, 0, 0\.96\)/);
});

test('only music pages, extensions and local programs may connect', () => {
  for (const ok of [undefined, 'https://soundcloud.com', 'moz-extension://abc', 'chrome-extension://abc']) assert.ok(isTrusted(ok));
  for (const bad of ['null', 'https://evil.example', 'https://soundcloud.com.evil.example']) assert.ok(!isTrusted(bad));
});
