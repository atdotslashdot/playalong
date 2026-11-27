// shared/dom.js — small helpers for building pages.

// A new element, with an optional class and text: el('li', 'item', 'Hello').
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// A tune's name as a title element: the title, then its catalog number,
// arranger and (when another library has it too) library in their own spans.
// The same parts as tuneName in shared/library.js. With library: false the
// library is left out (for lists that already say which library each tune is from).
export function tuneTitle(tune, {library = true} = {}) {
  const title = el('span', 'title', tune.title);
  if (tune.catalog) title.append(el('span', 'cat', `(${tune.catalog})`));
  if (tune.arranger) title.append(el('span', 'arr', `arr. ${tune.arranger}`));
  if (library && tune.from) title.append(el('span', 'lib', tune.from));
  return title;
}
