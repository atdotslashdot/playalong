// Site navigation from the manifest (site.js at the site root). Pages are real
// documents, so links are plain hrefs and the browser handles history.
// The site root is worked out from this file's own URL, so the site can be
// hosted under any sub-path.

import {site, pages} from '../site.js';

export const rootUrl = new URL('../', import.meta.url);

// href('demo-second', {key: 'F'}) — a link to another page, optionally a
// snapshot link with settings (keys as that page's fields name them).
export function href(id, settings = {}) {
  const page = pages.find(entry => entry.id === id);
  if (!page) throw Error('Unknown page: ' + id);
  const url = new URL(page.path, rootUrl);
  for (const [key, v] of Object.entries(settings))
    url.searchParams.set(key, typeof v === 'boolean' ? (v ? '1' : '0') : Array.isArray(v) ? v.join(',') : String(v));
  return url.href;
}

const normalisePath = path => path.replace(/index\.html$/, '');

export function currentPage() {
  const here = normalisePath(location.pathname);
  return pages.find(page => normalisePath(new URL(page.path, rootUrl).pathname) === here);
}

export function renderNav(container = document.querySelector('[data-site-nav]')) {
  if (!container) return;
  const current = currentPage();
  const list = document.createElement('ul');
  for (const page of pages.filter(entry => entry.menu !== false)) {
    const link = document.createElement('a');
    link.href = new URL(page.path, rootUrl).href;
    link.textContent = page.title;
    if (page === current) link.setAttribute('aria-current', 'page');
    const item = document.createElement('li');
    item.append(link);
    list.append(item);
  }
  const home = document.createElement('a');
  home.className = 'site-title';
  home.href = rootUrl.href;
  home.textContent = site.title;
  container.replaceChildren(home, list);
}
