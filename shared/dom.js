// shared/dom.js — small helpers for building pages.

// A new element, with an optional class and text: el('li', 'item', 'Hello').
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
