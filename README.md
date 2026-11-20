# applib

A starter for multi-page web apps in plain JavaScript: no frameworks, no
jQuery, no build step and no npm dependencies.

- **One folder per page.** Every page is a real HTML document at a real path
  (`/pages/demo-form/`), so links, bookmarks and back/forward are the
  browser's own. Pages can be added to or removed from a site without
  touching the others.
- **Clean URLs, remembered settings.** A page's settings are remembered in the
  browser (localStorage), so returning to `/pages/demo-form/` picks up where
  you left off.
- **Snapshot links.** *Copy snapshot link* gives a longer URL holding the
  settings that differ from the defaults
  (`/pages/demo-form/?key=F&low=3`). Opening it applies those settings,
  remembers them and tidies the address bar back to the clean URL.
- **Reset to defaults** clears the page's remembered settings.

## Running it

```sh
python3 tools/serve.py          # http://127.0.0.1:8000/ (0 = any free port)
```

The server sends `Cache-Control: no-cache`, so browsers revalidate each file
and never run a stale module. You don't need `?v=` cache-busting strings. Any
static server works in production; pages are real folders, so no rewrite rules
are needed.

## Layout

```
index.html      home page (lists the pages in site.js)
site.js         site manifest: the pages and their menu titles
lib/            the framework, shared by every page
  page.js       startPage(): settings, binding, toolbar, render
  fields.js     typed fields and the URL/storage codec
  bind.js       form controls ⇄ settings, matched by name="…"
  store.js      remembered settings per page (localStorage)
  nav.js        site menu and links between pages
  dom.js        $, $$, h(), template()
  base.css      colour tokens (light/dark), nav, toolbar, forms
shared/         domain code shared by some pages
pages/<id>/     index.html + main.js (+ page.css) for each page
tools/serve.py  development server
tests/          codec tests and headless-Chrome page checks
```

## Writing a page

`pages/my-page/index.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My page · applib</title>
  <link rel="stylesheet" href="../../lib/base.css">
  <script type="module" src="main.js"></script>
</head>
<body>
  <nav data-site-nav aria-label="Site"></nav>      <!-- optional -->
  <main>
    <h1>My page</h1>
    <div data-page-toolbar></div>                  <!-- optional -->
    <form class="settings">
      <label>Tempo <input name="tempo" type="number" min="40" max="240"></label>
      <label class="inline"><input name="click" type="checkbox"> Click</label>
    </form>
    <p id="out"></p>
  </main>
</body>
</html>
```

`pages/my-page/main.js`:

```js
import {startPage} from '../../lib/page.js';
import {number, boolean} from '../../lib/fields.js';

startPage({
  id: 'my-page',                 // storage key; keep it stable
  version: 1,                    // bump if stored settings change meaning
  fields: [number('tempo', 120, {min: 40, max: 240}), boolean('click', true)],
  normalise: state => state,     // optional cross-field rules
  aliases: {bpm: 'tempo'},       // optional: renamed link keys keep working
  setup(ctx) {},                 // optional, once: build options, wire buttons
  render(state, ctx) {           // after every change
    document.getElementById('out').textContent = `${state.tempo} bpm`;
  },
});
```

Then add `{id: 'my-page', title: 'My page', path: 'pages/my-page/'}` to
`site.js`. To remove a page, delete its folder and that line.

### Fields

| Helper | Value | Bound control |
| --- | --- | --- |
| `number(key, default, {min, max, step})` | number | number or range `<input>`, `<select>` |
| `boolean(key, default)` | true/false | checkbox |
| `select(key, default, values)` | one of `values` | `<select>`, radio group |
| `list(key, default, values)` | several of `values` | checkbox group, `<select multiple>` |
| `text(key, default, {maxLength})` | string | `<input>`, `<textarea>` |

`default` and `values` may be functions, for options built at runtime. Every
value is checked: a bad link or stale stored value falls back to the default.
Extra options (last argument): `parse(raw)` for custom formats, `read()` and
`write(value)` for controls that aren't plain form fields, and `live: true` to
commit typed text on every keystroke. Typed boxes normally commit on Enter or
when you leave the box, so a cross-field rule never interrupts typing.

### Settings come from, in order

1. the query string (a snapshot link), after which the URL is tidied;
2. `history.state` (reload, back/forward);
3. remembered settings (localStorage, key `applib:<id>`);
4. the field defaults.

Visiting a page without changing anything stores nothing. If storage is
blocked, the page still works from links and history.

### `ctx`

`ctx.state`, `ctx.set({...})`, `ctx.reset()`, `ctx.snapshotUrl()`,
`ctx.defaults()`, and `ctx.signal` (an AbortSignal for listeners).

### Pages that know about each other

Put shared code in `shared/`. To link to another page, use `href(id,
settings)` from `lib/nav.js`. For example, `href('demo-second', {key: 'F'})`
is a snapshot link that opens the Transposer in F. A page that imports neither
`nav.js` nor `site.js` can be moved into another site unchanged.

## Tests

```sh
node tests/fields.test.mjs                          # codec
node tests/browser.cjs tests/pages.browser.cjs      # pages in headless Chrome
```

The browser runner starts `tools/serve.py` on a free port and gives each check
a fresh browser context with empty storage. Checks drive real navigation from
Node: `goto`, `reload`, `back`, `eval`, `waitFor` and `blockStorage`.
`package.json` exists only to mark `lib/*.js` as ES modules for Node.
