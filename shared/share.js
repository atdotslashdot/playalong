// shared/share.js — a list as a file or a link, to move it to another
// device or give it to someone; and reading such a file or link back.
//
// File: {"playalongList": 1, "list": {name, kind, library, sets}}, where each
// item also carries the tune's title, so the file can be read by people and
// still finds tunes whose key has changed.
// Link: the same, compressed, after "#list=" on the Lists page's address.

const FORMAT = 1;

// What goes in the file: no id or dates, which belong to one browser.
export function listData(list, titleOf = () => undefined) {
  const {name, kind, library, sets} = list;
  return {
    playalongList: FORMAT,
    list: {
      name, kind, library,
      sets: sets.map(set => ({name: set.name, items: set.items.map(item => ({...item, title: titleOf(item.tune)}))})),
    },
  };
}

export const listFileText = (list, titleOf) => JSON.stringify(listData(list, titleOf), null, 1) + '\n';

// Read a list file or link's contents. Throws if it isn't one.
// Tunes are matched by key, then by title, in `tunes` (the library's tunes).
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
  return {list: {name: String(list.name || 'Imported list'), kind: list.kind === 'practice' ? 'practice' : 'gig', library: list.library, sets}, unmatched};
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
