# applib

A starting point for a multi-page website in plain JavaScript, HTML and CSS.
There is nothing to install or build. Copy the folder to a web server and open it.

```
index.html       the home page
site.js          the list of pages; builds the menu on every page
style.css        styles shared by every page
settings.js      optional: remembers a page's form settings (see the top of the file)
pages/hello/     an example page: index.html + main.js
pages/form/      an example page that uses settings.js
.htaccess        optional Apache cache settings (switched off: see the file)
html/            link to the live site folder (not in git; files are copied there, never deleted)
```

## Adding a page

1. Copy `pages/hello/` to `pages/<name>/` and edit it.
2. Add a line for it to the list in `site.js`.
