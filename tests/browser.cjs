'use strict';
// Browser checks in headless Chrome, with no npm dependencies.
// Usage: node tests/browser.cjs tests/pages.browser.cjs [more...]
//
// A check file exports [{name, async run(page)}]. Unlike a single-page check,
// these drive the browser from Node, so they can follow links, reload and go
// back between real pages. page: goto(path), reload(), back(), eval(expression),
// waitFor(expression), url(), blockStorage(). goto/reload/back wait for
// startPage() to finish unless given {plain: true}.
// Serves the repository over HTTP with tools/serve.py and uses a fresh,
// uncached Chrome profile. Adapted from the bass project's tests/browser.cjs.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), {spawn} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const chrome = process.env.CHROME || ['google-chrome', 'chromium', 'chromium-browser'].find(name =>
  process.env.PATH.split(':').some(dir => fs.existsSync(path.join(dir, name))));
const files = process.argv.slice(2);
if (!files.length || !chrome) throw Error(chrome ? 'Pass one or more tests/*.browser.cjs files' : 'Chrome not found; set CHROME');

function startServer() {
  return new Promise((resolve, reject) => {
    const server = spawn('python3', ['-u', 'tools/serve.py', '0'], {cwd: root});
    server.stdout.on('data', data => { const port = /:(\d+)\//.exec(String(data)); if (port) resolve({server, port: port[1]}); });
    server.on('exit', code => reject(Error('HTTP server exited ' + code)));
  });
}

function startChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'applib-browser-'));
  const proc = spawn(chrome, ['--headless=new', '--remote-debugging-pipe', '--no-first-run', '--disable-gpu',
    '--no-default-browser-check', '--user-data-dir=' + profile, 'about:blank'], {stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe']});
  let id = 0, buffer = '';
  const pending = new Map(), listeners = [];
  proc.stdio[4].on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
      if (message.id && pending.has(message.id)) {
        const {resolve, reject} = pending.get(message.id); pending.delete(message.id);
        message.error ? reject(Error(message.error.message)) : resolve(message.result);
      } else listeners.forEach(listen => listen(message));
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    pending.set(++id, {resolve, reject});
    proc.stdio[3].write(JSON.stringify({id, method, params, ...sessionId && {sessionId}}) + '\0');
  });
  const close = () => new Promise(resolve => {
    proc.once('exit', () => setTimeout(() => {
      try { fs.rmSync(profile, {recursive: true, force: true, maxRetries: 5}); } catch {}
      resolve();
    }, 200));
    proc.kill();
  });
  return {send, listeners, close};
}

async function openPage(browser, base) {
  // A fresh browser context per check: its own storage, nothing shared.
  const {browserContextId} = await browser.send('Target.createBrowserContext');
  const {targetId} = await browser.send('Target.createTarget', {url: 'about:blank', browserContextId});
  const {sessionId} = await browser.send('Target.attachToTarget', {targetId, flatten: true});
  const send = (method, params) => browser.send(method, params, sessionId);
  await send('Page.enable');
  await send('Network.setCacheDisabled', {cacheDisabled: true}).catch(() => {});
  const loaded = () => new Promise(resolve => {
    const listen = m => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') {
      browser.listeners.splice(browser.listeners.indexOf(listen), 1); resolve(); } };
    browser.listeners.push(listen);
  });
  const evaluate = async expression => {
    const {result, exceptionDetails} = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  const page = {
    eval: evaluate,
    async waitFor(expression, ms = 5000) {
      for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 50)))
        if (await evaluate(expression).catch(() => false)) return;
      throw Error('Timed out waiting for ' + expression);
    },
    // Waits for startPage() to finish; {plain: true} for pages without it.
    ready: ({plain = false} = {}) => page.waitFor(`document.readyState === 'complete'` +
      (plain ? '' : ` && !!document.documentElement.dataset.pageReady`)),
    async goto(where, options) { const done = loaded(); await send('Page.navigate', {url: new URL(where, base).href}); await done; await page.ready(options); },
    async reload(options) { const done = loaded(); await send('Page.reload', {ignoreCache: true}); await done; await page.ready(options); },
    // The back/forward cache may restore a page without a load event.
    async back(options) { const from = await page.url(); await evaluate('history.back()');
      await page.waitFor(`location.href !== ${JSON.stringify(from)}`); await page.ready(options); },
    url: () => evaluate('location.href'),
    blockStorage: () => send('Page.addScriptToEvaluateOnNewDocument', {source:
      `Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('blocked', 'SecurityError'); }});`}),
    close: () => browser.send('Target.disposeBrowserContext', {browserContextId}),
  };
  return page;
}

(async () => {
  const {server, port} = await startServer(), browser = startChrome(), base = `http://127.0.0.1:${port}/`;
  let passed = 0, failed = 0;
  try {
    for (const file of files) for (const check of require(path.resolve(file))) {
      const page = await openPage(browser, base), started = Date.now();
      try {
        await check.run(page);
        passed++;
        console.log(`PASS ${((Date.now() - started) / 1000).toFixed(1).padStart(5)}s ${check.name}`);
      } catch (error) {
        failed++;
        console.log(`FAIL ${((Date.now() - started) / 1000).toFixed(1).padStart(5)}s ${check.name}\n    ${String(error.message).split('\n').slice(0, 4).join('\n    ')}`);
      } finally { await page.close().catch(() => {}); }
    }
  } finally { await browser.close(); server.kill(); }
  console.log(`${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})().catch(error => { console.error(error.message); process.exit(2); });
