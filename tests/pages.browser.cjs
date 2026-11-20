'use strict';
// Run: node tests/browser.cjs tests/pages.browser.cjs
// Each check gets a fresh browser context (empty storage).
const assert = require('node:assert/strict');

const FORM = 'pages/demo-form/', SECOND = 'pages/demo-second/';
const text = selector => `document.querySelector(${JSON.stringify(selector)}).textContent`;
const field = name => `document.querySelector('[name="${name}"]').value`;
// Simulate a user edit: set the control, then fire the given events.
const edit = (name, value, events = ['input', 'change']) =>
  `(() => { const c = document.querySelector('[name="${name}"]'); c.value = ${JSON.stringify(value)};` +
  events.map(type => `c.dispatchEvent(new Event('${type}', {bubbles: true}));`).join('') + '})()';
const stored = id => `JSON.parse(localStorage.getItem('applib:${id}'))`;

module.exports = [
  {name: 'defaults, nav marks the current page, nothing stored', async run(page) {
    await page.goto(FORM);
    assert.match(await page.eval(text('#summary')), /key C, frets 0–12, medium, blue\./);
    assert.equal(await page.eval(`document.querySelector('[aria-current="page"]').textContent`), 'Form demo');
    assert.equal(await page.eval(stored('demo-form')), null);
  }},

  {name: 'snapshot link applies settings, tidies the URL, survives reload and a fresh visit', async run(page) {
    await page.goto(FORM + '?key=F&low=3&colours=red,green&marks=0&unrelated=keep');
    assert.ok((await page.url()).endsWith('/pages/demo-form/?unrelated=keep'), await page.url());
    assert.equal(await page.eval(field('key')), 'F');
    assert.match(await page.eval(text('#summary')), /key F, frets 3–12, medium, red, green\./);
    await page.reload();
    assert.equal(await page.eval(field('key')), 'F');
    await page.goto(FORM);
    assert.equal(await page.eval(field('low')), '3');
    // Copy snapshot link: clipboard is unavailable headless, so the link box shows it.
    await page.eval(`document.querySelector('[data-action="snapshot"]').click()`);
    await page.waitFor(`!document.querySelector('.toolbar-link').hidden`);
    const link = new URL(await page.eval(`document.querySelector('.toolbar-link').value`));
    assert.equal(link.pathname, '/pages/demo-form/');
    assert.equal(link.search, '?key=F&low=3&colours=red%2Cgreen&marks=0', 'only non-default settings');
  }},

  {name: 'invalid link values fall back to defaults', async run(page) {
    await page.goto(FORM + '?key=X&low=99&size=huge&colours=purple');
    assert.match(await page.eval(text('#summary')), /key C, frets 0–12, medium, blue\./);
  }},

  {name: 'edits are remembered across pages and back', async run(page) {
    await page.goto(FORM);
    await page.eval(edit('key', 'G', ['change']));
    await page.eval(`document.querySelector('[name="size"][value="large"]').click()`);
    assert.equal((await page.eval(stored('demo-form'))).state.key, 'G');
    await page.goto(SECOND);
    await page.back();
    assert.equal(await page.eval(field('key')), 'G');
    assert.equal(await page.eval(`document.querySelector('[name="size"]:checked').value`), 'large');
  }},

  {name: 'typed numbers commit on change, not mid-typing', async run(page) {
    await page.goto(FORM + '?low=10');
    await page.eval(edit('high', '1', ['input']));            // half-way through typing 15
    assert.equal(await page.eval(field('high')), '1', 'box left alone while typing');
    assert.match(await page.eval(text('#summary')), /frets 10–12/);
    await page.eval(edit('high', '15', ['input', 'change']));
    assert.match(await page.eval(text('#summary')), /frets 10–15/);
    await page.eval(edit('high', '4', ['change']));            // a finished inverted range swaps
    assert.match(await page.eval(text('#summary')), /frets 4–10/);
    assert.equal(await page.eval(field('low')), '4');
  }},

  {name: 'live text field updates while typing', async run(page) {
    await page.goto(FORM);
    await page.eval(`document.querySelector('[name="label"]').focus()`);
    await page.eval(edit('label', 'Riff', ['input']));
    assert.match(await page.eval(text('#summary')), /^Riff:/);
  }},

  {name: 'reset restores defaults and clears remembered settings', async run(page) {
    await page.goto(FORM + '?key=E&marks=0');
    assert.ok(await page.eval(stored('demo-form')));
    await page.eval(`document.querySelector('[data-action="reset"]').click()`);
    assert.equal(await page.eval(field('key')), 'C');
    assert.equal(await page.eval(`document.querySelector('[name="marks"]').checked`), true);
    assert.equal(await page.eval(stored('demo-form')), null);
    await page.reload();
    assert.equal(await page.eval(field('key')), 'C');
  }},

  {name: 'link into another page carries a setting; aliases still work', async run(page) {
    await page.goto(FORM + '?key=A');
    await page.goto(await page.eval(`document.getElementById('transpose-link').href`));
    assert.equal(await page.eval(field('key')), 'A');
    await page.goto(SECOND + '?key=B♭&semitones=2');
    assert.equal(await page.eval(text('#result')), 'B♭ + 2 semitones = C');
  }},

  {name: 'blocked storage: the page still works from links and history', async run(page) {
    await page.blockStorage();
    await page.goto(FORM + '?key=D');
    assert.equal(await page.eval(field('key')), 'D');
    await page.reload();
    assert.equal(await page.eval(field('key')), 'D');
    await page.eval(`document.querySelector('[data-action="reset"]').click()`);
    assert.equal(await page.eval(field('key')), 'C');
  }},

  {name: 'home lists every page; a standalone page works without nav or toolbar', async run(page) {
    await page.goto('', {plain: true});
    await page.waitFor(`document.querySelectorAll('#pages a').length === 2`);
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('[data-site-nav] li a')].map(a => a.textContent)`),
      ['Home', 'Form demo', 'Transposer']);
    await page.goto('tests/fixtures/standalone/?n=4');
    assert.equal(await page.eval(text('#out')), 'n=4');
  }},
];
