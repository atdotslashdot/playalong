# Project guidance

applib is a simple starting point for a multi-page website. Keep it small and
easy to read: see `README.md` for what each file is for.

- Plain JavaScript (ES modules), HTML and CSS only: no frameworks, libraries,
  npm or build step.
- One folder per page in `pages/`, listed by one line in `site.js`.
- Every shared file starts with a short comment saying why it exists.
- Don't add `?v=` cache-busting strings. This server rejects `AddType`,
  `Header` etc. in `.htaccess` (no `AllowOverride FileInfo`), so keep them
  commented out there.
- Check CSS changes at phone width and in dark mode.
- `html/` links to the live site. After changing site files, copy the new or
  changed files into `html/` with `cp`. Never delete anything in `html/`: the
  live site may hold files that exist only there.
