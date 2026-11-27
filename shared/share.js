// shared/share.js — a list as a file or a link, to move it to another
// device or give it to someone; and reading such a file or link back.
//
// File: {"playalongList": 1, "list": {name, date, sets}}, where each item also
// carries the tune's title, so the file can be read by people and still finds
// tunes whose key has changed.
// Lists file for the server (lists.json): {"playalongLists": 1, "lists": [list...]}
// with each list as in a list file.
// Link: a list file, compressed, after "#list=" on the Lists page's address.

import {listDate, readDate} from './lists.js';

const FORMAT = 1;

// What goes in the file: no id, which belongs to one browser. `date` is the
// list's day, e.g. "2024-05-12" (for a gig, the gig's date).
export function listData(list, titleOf = () => undefined) {
  const {name, sets} = list;
  const date = listDate(list);
  return {
    playalongList: FORMAT,
    list: {
      name,
      ...(date ? {date} : {}),
      sets: sets.map(set => ({name: set.name, items: set.items.map(item => ({...item, title: titleOf(item.tune)}))})),
    },
  };
}

export const listFileText = (list, titleOf) => JSON.stringify(listData(list, titleOf), null, 1) + '\n';

export const listsFileText = (lists, titleOf) =>
  JSON.stringify({playalongLists: FORMAT, lists: lists.map(list => listData(list, titleOf).list)}, null, 1) + '\n';

// The lists in a lists file, each read as readList does.
export function readListsFile(data, tunes = []) {
  if (data?.playalongLists !== FORMAT || !Array.isArray(data.lists)) throw new Error('This isn’t a playalong lists file.');
  return data.lists.map(list => readList({playalongList: FORMAT, list}, tunes).list);
}

// Read a list file or link's contents. Throws if it isn't one.
// Tunes are matched by key, then by title, in `tunes` (every library's tunes).
export function readList(data, tunes = []) {
  const list = data?.list;
  if (data?.playalongList !== FORMAT || !Array.isArray(list?.sets)) throw new Error('This isn’t a playalong list.');
  const keys = new Set(tunes.map(tune => tune.key));
  const byTitle = new Map(tunes.map(tune => [tune.title.toLowerCase(), tune.key]));
  let unmatched = 0;
  const sets = list.sets.map(set => ({
    name: String(set.name || 'Set'),
    items: (set.items || []).map(({title, ...item}) => {
      if (!keys.size || keys.has(item.tune)) return item;
      const key = title && byTitle.get(String(title).toLowerCase());
      if (key) return {...item, tune: key};
      unmatched += 1;
      return item;
    }),
  }));
  const date = readDate(list.date);
  return {list: {name: String(list.name || 'Imported list'), ...(date ? {date} : {}), sets}, unmatched};
}

// ---- Links ----

const toBase64Url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function squeeze(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

// "z" + compressed, or "j" + plain where the browser can't compress.
export async function encodeLink(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream === 'function') return 'z' + toBase64Url(await squeeze(bytes, new CompressionStream('deflate-raw')));
  return 'j' + toBase64Url(bytes);
}

export async function decodeLink(text) {
  const bytes = fromBase64Url(text.slice(1));
  if (text[0] === 'z') return JSON.parse(new TextDecoder().decode(await squeeze(bytes, new DecompressionStream('deflate-raw'))));
  if (text[0] === 'j') return JSON.parse(new TextDecoder().decode(bytes));
  throw new Error('This link isn’t a playalong list.');
}

// ---- Short links: just the sets and tunes ----
// Each tune is its library (by place in libraries.json), its place in that
// library's file and two letters worked out from its title, so the tune's
// details (tempo, start...) come from the server and a reordered file still
// finds the right tunes. Loops, speeds and descriptions are left out.
// Text after "c":
//   3~List_name~Set_1!0c3k.01az.19b0~Set_2!...
// (fields split by "~", a set's name and tunes by "!", tunes by "."; spaces
// as "_"; each tune is one base 36 character for the library, its index in
// base 36, then the two check letters).

export function titleCheck(title) {
  let hash = 2166136261;
  for (const char of String(title).toLowerCase()) hash = Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0;
  return (hash % 1296).toString(36).padStart(2, '0');
}

const tidy = text => String(text).replace(/[~!]/g, ' ').replace(/_/g, ' ').trim().replace(/ /g, '_');
const untidy = text => text.replace(/_/g, ' ');

// tunes: every library's tunes; libraries: the library names in order.
// Returns {code, left} (left: items whose tune isn't known).
export function shortLink(list, tunes, libraries) {
  const byKey = new Map(tunes.map(tune => [tune.key, tune]));
  let left = 0;
  const sets = list.sets.map(set => tidy(set.name) + '!' + set.items.map(item => {
    const tune = byKey.get(item.tune);
    const library = tune ? libraries.indexOf(tune.library) : -1;
    if (library < 0 || library > 35) { left += 1; return null; }
    return library.toString(36) + tune.index.toString(36) + titleCheck(tune.title);
  }).filter(Boolean).join('.'));
  const fields = ['3', tidy(list.name), ...sets];
  return {code: 'c' + fields.map(encodeURIComponent).join('~'), left};
}

// Read a short link (without its "c") into a list, matching its tunes in `tunes`.
export function readShortLink(text, tunes, libraries) {
  // Decoded as a whole first: some apps re-encode characters like "~" in links.
  const [version, name, ...sets] = decodeURIComponent(text).split('~');
  if (version !== '3') throw new Error('This link isn’t a playalong list.');
  const at = new Map(tunes.map(tune => [`${tune.library} ${tune.index}`, tune]));
  let unmatched = 0;
  const list = {
    name: untidy(name) || 'Shared list',
    sets: sets.map(field => {
      const [setName, refs = ''] = field.split('!');
      const items = refs.split('.').filter(Boolean).map(ref => {
        const library = libraries[parseInt(ref[0], 36)];
        const index = parseInt(ref.slice(1, -2), 36), check = ref.slice(-2);
        const here = at.get(`${library} ${index}`);
        const tune = here && titleCheck(here.title) === check ? here
          : tunes.find(t => t.library === library && titleCheck(t.title) === check);
        if (!tune) { unmatched += 1; return null; }
        return {tune: tune.key};
      }).filter(Boolean);
      return {name: untidy(setName) || 'Set', items};
    }),
  };
  return {list, unmatched};
}

// ---- Plain text, for printing ----
// The list's name, then each set with its tunes numbered; the key (and a time
// signature other than 4/4) after each tune, its catalog number (in brackets) and arranger after it, and an item's
// description. tuneOf(key) gives the tune, or undefined if it isn't known.
export function listText(list, tuneOf = () => undefined) {
  const lines = [list.name, '='.repeat(list.name.length)];
  for (const set of list.sets) {
    lines.push('');
    if (list.sets.length > 1) lines.push(set.name);
    set.items.forEach((item, i) => {
      const tune = tuneOf(item.tune);
      const extras = [tune?.keySignature, tune?.time && tune.time !== '4/4' ? tune.time : null].filter(Boolean);
      const name = tune ? tune.title + (tune.catalog ? ` (${tune.catalog})` : '') + (tune.arranger ? `, arr. ${tune.arranger}` : '') : item.tune;
      let line = `${String(i + 1).padStart(2)}. ${name}`;
      if (extras.length) line += `  (${extras.join(', ')})`;
      if (item.label) line += ` - ${item.label}`;
      lines.push(line);
    });
    if (!set.items.length) lines.push('    (no tunes)');
  }
  return lines.join('\n') + '\n';
}
