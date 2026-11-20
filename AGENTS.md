# Project guidance

applib is a starter for multi-page web apps in plain JavaScript. Read
`README.md` (page contract, fields, settings order) before changing behaviour.

## Constraints

- Native JavaScript, HTML and CSS only: no frameworks, jQuery, npm
  dependencies, bundlers or build step. `package.json` exists only to mark
  `lib/*.js` as ES modules for Node; do not add dependencies to it.
- ES modules with relative imports. No globals shared between scripts and no
  ordered `<script>` chains.
- No `?v=` cache-busting strings: `tools/serve.py` sends `Cache-Control:
  no-cache`. Production hosts should revalidate the same way.
- Web components only for a reusable widget that clearly needs one; pages
  stay plain `setup`/`render` modules.

## Pages

- One folder per page (`pages/<id>/index.html` + `main.js`, optional
  `page.css`), registered by one line in `site.js`. Adding or removing a page
  must not require edits elsewhere.
- `lib/` stays page-agnostic: no page IDs, element IDs or page-specific rules
  in it. Domain code shared by several pages goes in `shared/`.
- A page that imports neither `lib/nav.js` nor `site.js` must work on its own
  (see `tests/fixtures/standalone/`). The nav and toolbar are optional.
- Settings: the state object is the source of truth; controls are bound by
  `name="<field key>"`. Do not drive pages by dispatching synthetic events.

## Links and stored settings

- Field keys and page `id`s are public: they appear in snapshot links and
  storage keys (`applib:<id>`). Keep them stable; when renaming a link key, add
  an `aliases` entry. Bump a page's `version` when stored settings change
  meaning.
- Every value from a link or storage passes through the field codec and falls
  back to its default. Snapshot links contain only non-default settings.
- Storage can be unavailable: pages must still work from links and history.
- Cookies are not used: settings are only needed in the browser.

## Validation

- Codec: `node tests/fields.test.mjs`.
- Pages: `node tests/browser.cjs tests/pages.browser.cjs` (starts the server
  on a free port; fresh browser context and empty storage per check).
- For a bug, add a check that fails before the fix and passes after it. Check
  layout at phone width (16px gutter, no horizontal scroll) and in dark mode
  when CSS changes.
- Run `git diff --check` before reporting changes complete. Report what was
  checked and any limitation.
