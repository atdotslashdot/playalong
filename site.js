// site.js — the list of pages, and the menu built from it.
//
// Every page loads this file, and it fills the page's <nav id="menu"> with a
// link to each page. To add a page, make a folder in pages/ and add a line
// below. To remove one, delete its folder and its line.

export const pages = [
  {title: 'Home', path: ''},
  {title: 'Hello', path: 'pages/hello/'},
  {title: 'Form', path: 'pages/form/'},
];

// The site's root folder, worked out from where this file is, so the site
// works at any address (for example example.com/tools/myapp/).
const root = new URL('./', import.meta.url);

const menu = document.getElementById('menu');
if (menu) {
  for (const page of pages) {
    const link = document.createElement('a');
    link.href = new URL(page.path, root).href;
    link.textContent = page.title;
    if (link.pathname === location.pathname.replace(/index\.html$/, '')) link.setAttribute('aria-current', 'page');
    menu.append(link);
  }
}
