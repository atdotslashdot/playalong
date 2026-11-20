// shared/format.js — an example of code used by more than one page.
//
// Files in shared/ only export things; importing one never changes the page.
// To load a data file from here, build its address from this file's own
// location so it works from every page:
//   fetch(new URL('../data/notes.json', import.meta.url))

// plural(1, 'note') → "1 note", plural(3, 'note') → "3 notes"
export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
