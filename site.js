// site.js — the site's name and list of pages, and the menu built from them.
//
// Every page loads this file, and it fills the page's <nav id="menu"> with the
// site name (a link to the home page) and a link to each page. To add a page,
// make a folder in pages/ and add a line below. To remove one, delete its
// folder and its line.
//
// An entry with items instead of a path is a dropdown of those pages (one
// level only). A page can be listed in more than one place.

export const title = 'applib';

export const pages = [
  {title: 'Hello', path: 'pages/hello/'},
  {title: 'Examples', items: [
    {title: 'Form', path: 'pages/form/'},
    {title: 'Hello', path: 'pages/hello/'},
  ]},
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

function dropdown(entry) {
  const group = document.createElement('details');
  group.setAttribute('name', 'menu');   // only one dropdown open at a time
  const button = document.createElement('summary');
  button.textContent = entry.title;
  const list = document.createElement('div');
  list.append(...entry.items.map(item => link(item.title, item.path)));
  if (list.querySelector('[aria-current]')) group.className = 'current';
  group.append(button, list);
  return group;
}

const menu = document.getElementById('menu');
if (menu) {
  const home = link(title, '');   // put an <img> in here for a logo
  home.className = 'site-title';
  menu.append(home, ...pages.map(entry => entry.items ? dropdown(entry) : link(entry.title, entry.path)));

  // Clicking anywhere else closes an open dropdown.
  document.addEventListener('click', event => {
    for (const group of menu.querySelectorAll('details[open]')) if (!group.contains(event.target)) group.open = false;
  });
}
