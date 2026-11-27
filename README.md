# playalong

A web page for practising and gigging along to recordings. Make lists of tunes
(split into sets if you like: a gig's set list, or the bits to practise) and play
through them. Each tune plays at its performance tempo, and you can loop a
section and slow it down. It works on a phone.

It is plain JavaScript, HTML and CSS, with nothing to install or build, and no
server code: your lists are kept in your browser. It started from
[applib](https://github.com/atdotslashdot/applib).

```
index.html              forwards to the Play page
pages/play/             play a list; edit it (add tunes, drag to reorder)
pages/lists/            make, copy, rename, empty and delete lists; the site's lists; backup and restore
pages/tunes/            change tunes' details, add tunes, download the tunes file
site.js                 the site name and menu
style.css               styles shared by every page
settings.js             remembers a page's settings (and puts them in the address)
shared/library.js       loads libraries.json and each library's tunes
shared/lists.js         your lists, saved in the browser, with undo
shared/list-tools.js    copy, empty, delete, export, print and share a list; the site's lists
shared/player.js        plays a tune: start point, loop, speed, count-in
shared/storage.js       safe use of the browser's storage
shared/files.js         downloading a file, and reading one you choose
shared/backup.js        everything kept in the browser, as one file
shared/share.js         a list as a file or a link, and reading it back
shared/time.js          times in seconds ↔ "1:02:03"
shared/dom.js           small helpers for building pages
tests/                  open in the browser to check the shared code
libraries.example.json  example list of libraries (used if libraries.json is missing)
libraries/example/      an example library
```

## Adding your own music

Your libraries, recordings and lists are not part of this repository (see
`.gitignore`). On the web server, next to the site's files:

```
libraries.json              the libraries
libraries/<name>/tunes.json a library's tunes (Tunes page → Download tunes file)
libraries/<name>/mp3/       its recordings
lists.json                  the lists everyone sees, in order
lists/<name>.json           one of those lists (a file from Export)
```

1. **`libraries.json`** names each library. `name` is its folder, and is part of
   every tune's key, so don't change it; `title` is what's shown.

   ```json
   {"libraries": [{"name": "standards", "title": "Standards"}]}
   ```

2. **`libraries/standards/tunes.json`** lists its tunes, and the mp3s go in
   `libraries/standards/mp3/`:

   ```json
   {
     "tunes": [
       {"title": "First tune", "file": "first.mp3", "bpm": 120, "target_bpm": 100},
       {"title": "Not recorded yet"}
     ]
   }
   ```

   | field        | meaning |
   |--------------|---------|
   | `title`      | shown in the list |
   | `catalog`    | optional: the band's number for the chart, e.g. `V16`. Shown in brackets after the title; searching for it finds the tune |
   | `arranger`   | optional: who arranged it, to tell two arrangements of a tune apart. Shown after the title |
   | `file`       | the recording: its name in the library's `mp3/` folder. If there's no file, the tune is greyed out and skipped. |
   | `bpm`        | the recording's tempo |
   | `bpm_estimated` | optional: `true` if `bpm` was worked out from the recording and not checked by ear (shown as ≈; tapping or typing a bpm on the Tunes page clears it) |
   | `target_bpm` | the performance tempo. The tune plays at `target_bpm / bpm` speed. |
   | `key`        | optional: the key, e.g. `Bb` (shown in the lists) |
   | `time`       | optional: the time signature, e.g. `3/4`; `4/4` if not given (shown when it isn't 4/4) |
   | `start`      | optional: the seconds into the recording where the music begins, e.g. `7` or `6.5` (with a pickup, its first note). Playing and Restart start here. |
   | `pickup`     | optional: notes before the first bar line, in the time signature's notes (crotchets in 4/4, `0.5` for a quaver; quavers in 6/8). The count-in ends where the pickup comes in. |
   | `id`         | optional: a fixed name for the tune. A tune's key is the library's name, `/`, then its `id`, else `file`, else `title`, so give one if you'll rename files. |

3. **The site's lists** (optional) are list files in `lists/`, the files Export
   makes, named in **`lists.json`** in the order they're shown. `title` is
   optional, and shown in place of the list's own name:

   ```json
   {"lists": [{"name": "summer-gig", "title": "Summer gig"}]}
   ```

   To add a list someone sends you, put their file in `lists/` and add its line.
   To change one, edit it on the Play page, Export it (the file has the
   same name as the one on the site) and replace its file.

## Using it

- **Tunes page:** tap a tune to change its title, recording, key, time signature,
  tempos and where the music starts (play it and press **Mark start here**), or
  add a new tune. Changes are kept in this browser and used straight away; to
  make them permanent press **Download tunes file** and copy the file to the
  server in place of the old one. Once the server has them, the browser forgets
  its copy by itself.
- **Moving or sharing a list (Lists page):** **Export** downloads one list as a
  file, and **Import a list from a file…** adds it in another browser. **Share
  link** gives a link (on a phone, the share menu) that opens the Lists page and
  offers to add the list. The link is short: it holds just the sets and which
  tunes are in them (by their place in the tunes file, with a check on the
  title), and everything else comes from the server's tunes file. A list whose
  tunes have parts, speeds or descriptions gets a longer link that holds them. An imported list is always added as a new list (a
  name already in use gets "(2)"), so nothing is overwritten; tunes are matched
  by their key, then by title. Every list has a date (today when it's made; change it
  on its card to the gig's date), lists are shown newest date first, and a list
  file keeps the date, so you can also write files for old lists by hand, e.g.

  ```json
  {"playalongList": 1, "list": {"name": "Summer gig", "library": "main",
    "date": "2024-05-12",
    "sets": [{"name": "Set 1", "items": [{"title": "My Tune"}, {"title": "Another Tune"}]}]}}
  ```

  (tunes can be given by `title` alone.)
- **Backup (Lists page):** download everything kept in this browser as one file,
  and restore it later or on another device.

- **Lists page:** make a list (1–3 sets; the name tells you what it's for). Copy
  last gig's list to start the next one, or to cut it down to what needs
  practice, or Empty a list to start again. Every
  change is saved at once; **Undo** puts back the last change.
- **The site's lists:** lists named in `lists.json` appear for everyone, after your own
  lists. You can edit them like your own: the changes stay in this browser (marked
  "changed in this browser" on the Lists page) until you Export the list and replace
  its file on the site; **Restore from site** drops them. **Copy to my lists** makes
  a separate list of your own, called "… (local copy)" while the site has one of that name.
- **Tunes in more than one library:** a tune whose title (and arranger) another
  library also has shows its library's name after it, wherever it appears, so you
  can tell which one a list holds. Giving one an arranger tells them apart instead.
- **All tunes A–Z:** every library also appears in the Play page's list menu as
  "All tunes A–Z", made fresh from the library file each time, so tunes you add
  to the file show up by themselves. ⚙ → Hide tunes with no recording.
- **Carrying on:** every list remembers the last tune you played; open it again
  and that tune is ready, so press ▶ to carry on down the list.
- **Play page, Edit:** add tunes to each set (choose the library under From, or All libraries; search, then "Add all" adds every tune shown), drag ≡ to reorder (also between
  sets), or use ⋯ to clone, move or remove a tune, or **Edit tune…** to open it on
  the Tunes page (closing the editor brings you back). Press Done when finished.
- **Search this list:** type above the list to show only matching tunes (by title
  or description); tap one to play it, and the whole list comes back with it
  highlighted.
- **Playing:** tap a tune. When it ends the next one starts (or waits, with
  ⚙ → Stop after each tune). ⏮ goes back to the start of the tune, then to
  the one before.
- **Count-in:** tapping a tune, ▶ from the start of the music (or the loop), and
  **↺ Restart** (which goes back there first) play after a count-in of 1 or 2 bars in the tune's time signature at the speed
  it plays, ending early for a tune's pickup (⚙: its length, a click, and counting in each time the loop
  goes round). The ▶ button shows the bar and beat as it counts (2·3 is bar 2,
  beat 3). Carrying on after a pause in the middle plays straight away.
- **Loop:** A and B set the loop at the current position, Loop turns it on and off,
  and the markers on the bar can be dragged. With the loop off the whole tune plays,
  but A and B are kept with the list's item (in All tunes A–Z, with the tune), so Loop
  brings them back. The box between A and B is the loop's note (e.g. "bars 9–16"),
  shown under the title in the list; it's grey while the loop is off. Under the bar, A and B's
  times can be typed or moved a tenth of a second with ◀ ▶ (hold one down to
  keep moving). **Zoom in** makes
  the bar show just the loop (its start and end times are shown under it), so
  the markers can be dragged exactly.
- **Practising part of a tune:** while a tune plays (from any list), set a loop
  with A and B if you want one, choose a speed, and press **+ Practice**. Pick a
  list (or make a new one); the loop's note goes with it. Add the same tune as
  often as you like: each item keeps its own part, speed and note. Parts are
  times (`1:05` or `1:05.3`); leave To empty to just start from From.
- **In a list:** what you set while an item plays is the item: moving A
  or B, turning the loop on or off, or changing the speed is saved to it straight
  away (a note under the player says so; **Undo** takes it back), and so is the
  loop's note.
- **Speed:** − and + change it by 1 bpm (hold one down to keep going); tap the
  tempo to go back to 100%.

## Browser caching

So that browsers always pick up edited files, have the web server send
`Cache-Control: no-cache` for the site's files. On Apache (with `mod_headers`):

```apache
<Directory "/path/to/playalong">
    <FilesMatch "\.(html|js|css|json)$">
        Header set Cache-Control "no-cache"
    </FilesMatch>
</Directory>
```
