# Project guidance

applib is a simple starting point for a multi-page website. Keep it small and
easy to read: see `README.md` for what each file is for.

- Plain JavaScript (ES modules), HTML and CSS only: no frameworks, libraries,
  npm or build step.
- One folder per page in `pages/`, listed by one line in `site.js`.
- Every shared file starts with a short comment saying why it exists.
- Shared code goes in `shared/`; importing a shared file must not change the
  page by itself.
- Don't add `?v=` cache-busting strings: the web server sends
  `Cache-Control: no-cache` (see "Browser caching" in `README.md`).
- Check CSS changes at phone width and in dark mode.
