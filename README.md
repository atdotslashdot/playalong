# applib

A starting point for a multi-page website in plain JavaScript, HTML and CSS.
There is nothing to install or build. Copy the folder to a web server and open it.

```
index.html       the home page
site.js          the site name and list of pages; builds the menu on every page
style.css        styles shared by every page
settings.js      optional: remembers a page's form settings (see the top of the file)
shared/          code used by more than one page
pages/hello/     an example page: index.html + main.js
pages/form/      an example page that uses settings.js
html/            link to the live site folder (not in git; files are copied there, never deleted)
```

## Adding a page

1. Copy `pages/hello/` to `pages/<name>/` and edit it.
2. Add a line for it to the list in `site.js`.

To group pages under a dropdown, give a menu entry `items` instead of a
`path` (one level only; see `site.js`). A page can appear in the menu more than
once, and a menu link can open a page with settings already chosen:
`path: 'pages/form/?key=F'`.

## Sharing code between pages

Put code that several pages use in `shared/`, and import it from a page with
`import {plural} from '../../shared/format.js'`. A shared file only exports
things: importing it never changes the page by itself.

To load a data file from shared code, build the address from the file's own
location, so it works from every page:
`fetch(new URL('../data/notes.json', import.meta.url))`.

## Browser caching

So that browsers always pick up edited files (no `?v=1` strings needed), the
Apache site config sends `Cache-Control: no-cache` for this folder:

```apache
<Directory "/path/to/applib">
    <FilesMatch "\.(html|js|css)$">
        Header set Cache-Control "no-cache"
    </FilesMatch>
</Directory>
```

This needs `mod_headers` (`sudo a2enmod headers`). It goes in the site config
rather than `.htaccess`, because this server doesn't allow `Header` there.
