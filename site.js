// site.js — the site's name and list of pages, and the menu built from them.
//
// Every page loads this file, and it fills the page's <nav id="menu"> with the
// site name (a link to the home page) and a link to each page. To add a page,
// make a folder in pages/ and add a line below. To remove one, delete its
// folder and its line.

export const title = 'applib';

export const pages = [
  {title: 'Hello', path: 'pages/hello/'},
  {title: 'Form', path: 'pages/form/'},
];

// The site's root folder, worked out from where this file is, so the site
// works at any address (for example example.com/tools/myapp/).
const root = new URL('./', import.meta.url);

function link(text, path) {
  const a = document.createElement('a');
  a.href = new URL(path, root).href;
  a.textContent = text;
  if (a.pathname === location.pathname.replace(/index\.html$/, '')) a.setAttribute('aria-current', 'page');
  return a;
}

const menu = document.getElementById('menu');
if (menu) {
  const home = link(title, '');   // put an <img> in here for a logo
  home.className = 'site-title';
  menu.append(home, ...pages.map(page => link(page.title, page.path)));
}
