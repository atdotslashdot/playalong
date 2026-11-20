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
```

## Adding a page

1. Copy `pages/hello/` to `pages/<name>/` and edit it.
2. Add a line for it to the list in `site.js`.

To group pages under a dropdown, give a menu entry `items` instead of a
`path` (one level only; see `site.js`). On a page in a dropdown, that
dropdown's pages also appear as tabs under the menu, so moving between them
takes one click. A page can appear in the menu more than once: it's shown
under the place you clicked to get there, or the first place it appears if
you arrived another way. A menu link can also open a page with settings
already chosen:
`path: 'pages/form/?key=F'`.

## Sharing code between pages

Put code that several pages use in `shared/`, and import it from a page with
`import {plural} from '../../shared/format.js'`. A shared file only exports
things: importing it never changes the page by itself.

To load a data file from shared code, build the address from the file's own
location, so it works from every page:
`fetch(new URL('../data/notes.json', import.meta.url))`.

## Browser caching

So that browsers always pick up edited files (no `?v=1` strings needed), have
the web server send `Cache-Control: no-cache` for the site's files. On Apache
(with `mod_headers`), in the site config:

```apache
<Directory "/path/to/applib">
    <FilesMatch "\.(html|js|css)$">
        Header set Cache-Control "no-cache"
    </FilesMatch>
</Directory>
```

The inner `<FilesMatch>` block can also go in a `.htaccess` file, if the server
allows `AllowOverride FileInfo` there.
