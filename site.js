// site.js — the site's name and list of pages, and the menu built from them.
//
// Every page loads this file, and it fills the page's <nav id="menu"> with the
// site name (a link to the home page) and a link to each page. To add a page,
// make a folder in pages/ and add a line below. To remove one, delete its
// folder and its line.
//
// An entry with items instead of a path is a dropdown of those pages (one
// level only). Its pages also show those pages as tabs under the menu. A page
// can be listed in more than one place (see "place" below).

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

const isHere = path => new URL(path, root).pathname === location.pathname.replace(/index\.html$/, '');
const contains = entry => entry.items ? entry.items.some(item => isHere(item.path)) : isHere(entry.path);

// A page listed in several places is shown under one of them: the place
// clicked to get here (remembered for this browser tab), otherwise the first
// place it appears. Only that place is highlighted, and it decides the tabs.
let clicked;
try { clicked = Number(sessionStorage.getItem('menu-place')); } catch { /* storage blocked */ }
const place = contains(pages[clicked] || {}) ? clicked : pages.findIndex(contains);

// A link to a page; `at` is the menu place it belongs to (its index in pages).
function link(text, path, at) {
  const a = document.createElement('a');
  a.href = new URL(path, root).href;
  a.textContent = text;
  a.dataset.place = at;
  if (at === place && isHere(path)) a.setAttribute('aria-current', 'page');
  return a;
}

function dropdown(entry, at) {
  const group = document.createElement('details');
  group.setAttribute('name', 'menu');   // only one dropdown open at a time
  const button = document.createElement('summary');
  button.textContent = entry.title;
  const list = document.createElement('div');
  list.append(...entry.items.map(item => link(item.title, item.path, at)));
  if (at === place) group.className = 'current';
  group.append(button, list);
  return group;
}

const menu = document.getElementById('menu');
if (menu) {
  const home = link(title, '', -1);   // put an <img> in here for a logo
  home.className = 'site-title';
  menu.append(home, ...pages.map((entry, at) => entry.items ? dropdown(entry, at) : link(entry.title, entry.path, at)));

  // Section tabs: on a page shown under a dropdown, that dropdown's pages
  // appear as a row of tabs under the menu.
  const section = pages[place];
  if (section?.items) {
    const tabs = document.createElement('nav');
    tabs.id = 'tabs';
    tabs.setAttribute('aria-label', section.title);
    tabs.append(...section.items.map(item => link(item.title, item.path, place)));
    menu.after(tabs);
  }

  // Remember which place a menu link or tab was clicked in.
  document.addEventListener('click', event => {
    const a = event.target.closest?.('a[data-place]');
    if (a) try { sessionStorage.setItem('menu-place', a.dataset.place); } catch { /* storage blocked */ }
  });

  // Clicking anywhere else closes an open dropdown.
  document.addEventListener('click', event => {
    for (const group of menu.querySelectorAll('details[open]')) if (!group.contains(event.target)) group.open = false;
  });
}
