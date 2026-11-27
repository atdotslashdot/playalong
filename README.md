# playalong

A web page for practising and gigging along to recordings. Make gig set lists
(split into sets, in the order you'll play them) and practice lists, then play
through them. Each tune plays at its performance tempo, and you can loop a
section and slow it down. It works on a phone.

It is plain JavaScript, HTML and CSS, with nothing to install or build, and no
server code: your lists are kept in your browser. It started from
[applib](https://github.com/atdotslashdot/applib).

```
index.html              forwards to the Play page
pages/play/             play a list; edit it (add tunes, drag to reorder)
pages/lists/            make, copy, rename, empty and delete lists; backup and restore
pages/tunes/            change tunes' details, add tunes, download the tunes file
site.js                 the site name and menu
style.css               styles shared by every page
settings.js             remembers a page's settings (and puts them in the address)
shared/library.js       loads playlists.json and the tunes
shared/lists.js         your lists, saved in the browser, with undo
shared/player.js        plays a tune: start point, loop, speed, count-in
shared/storage.js       safe use of the browser's storage
shared/files.js         downloading a file, and reading one you choose
shared/backup.js        everything kept in the browser, as one file
shared/share.js         one list as a file or a link, and reading it back
shared/time.js          times in seconds ↔ "1:02:03"
tests/                  open in the browser to check the shared code
playlists.example.json  example list of libraries (used if playlists.json is missing)
example.json            an example library of tunes
```

## Adding your own music

Your recordings and playlists are not part of this repository: `*.mp3` and
`playlists.json` are in `.gitignore`. Put them on the web server next to the
site's files:

1. Copy your audio files to a folder of your choice, for example `audio/`.
2. Write a playlist file for each set of tunes, for example `standards.json`:

   ```json
   {
     "playlist": [
       {"title": "First tune", "file": "audio/first.mp3", "order": "01", "bpm": 120, "target_bpm": 100},
       {"title": "Not recorded yet", "order": "99"}
     ]
   }
   ```

   | field        | meaning |
   |--------------|---------|
   | `title`      | shown in the list |
   | `catalog`    | optional: the band's number for the chart, e.g. `V16`. Shown in brackets after the title; searching for it finds the tune |
   | `arranger`   | optional: who arranged it, to tell two arrangements of a tune apart. Shown after the title |
   | `file`       | the recording, relative to the playlist file. If there's no file, the tune is greyed out and skipped. |
   | `order`      | optional, old style: `2_05` = set 2, tune 5. Lists page → "Bring in old order numbers" turns these into a gig list. |
   | `bpm`        | the recording's tempo |
   | `bpm_estimated` | optional: `true` if `bpm` was worked out from the recording and not checked by ear (shown as ≈; tapping or typing a bpm on the Tunes page clears it) |
   | `target_bpm` | the performance tempo. The tune plays at `target_bpm / bpm` speed. |
   | `key`        | optional: the key, e.g. `Bb` (shown in the lists) |
   | `time`       | optional: the time signature, e.g. `3/4`; `4/4` if not given (shown when it isn't 4/4) |
   | `start`      | optional: the seconds into the recording where the music begins (e.g. `7` or `6.5`). Playing and Restart start here. |
   | `id`         | optional: a fixed name for the tune. Lists refer to tunes by `id`, else `file`, else `title`, so give one if you'll rename files. |

3. List your playlists in `playlists.json` in the site's root folder:

   ```json
   {
     "playlists": [
       {"name": "standards", "title": "Standards", "file": "standards.json"}
     ]
   }
   ```

   `name` is how your lists refer to the library, so don't change it. Two optional settings:
   - `"targetBpmField": "my_bpm"` reads the performance tempo from a field with another name.
   - `"importOldOrder": true` lets "Bring in old order numbers" also use numbers that
     an earlier version of this page saved in the browser under `uidValues`.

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
  title), and everything else comes from the server's tunes file. For a practice
  list you can choose a longer link that also holds its loops, speeds and
  descriptions. An imported list is always added as a new list (a
  name already in use gets "(2)"), so nothing is overwritten; tunes are matched
  by their key, then by title. Every list has a date (today when it's made; change it
  on its card to the gig's date), lists are shown newest date first, and a list
  file keeps the date, so you can also write files for old lists by hand, e.g.

  ```json
  {"playalongList": 1, "list": {"name": "Summer gig", "kind": "gig", "library": "main",
    "date": "2024-05-12",
    "sets": [{"name": "Set 1", "items": [{"title": "My Tune"}, {"title": "Another Tune"}]}]}}
  ```

  (tunes can be given by `title` alone.)
- **Backup (Lists page):** download everything kept in this browser as one file,
  and restore it later or on another device.

- **Lists page:** make a gig set list (choose 1–3 sets) or a practice list. Copy
  last gig's list to start the next one, or Empty a list to start again. Every
  change is saved at once; **Undo** puts back the last change.
- **All tunes A–Z:** every library also appears in the Play page's list menu as
  "All tunes A–Z", made fresh from the library file each time, so tunes you add
  to the file show up by themselves. Options → Hide tunes with no recording.
- **Carrying on:** every list remembers the last tune you played; open it again
  and that tune is ready, so press ▶ to carry on down the list.
- **Play page, Edit:** add tunes to each set (search, then "Add all" adds every tune shown), drag ≡ to reorder (also between
  sets), or use ⋯ to move or remove a tune. Press Done when finished.
- **Search this list:** type above the list to show only matching tunes (by title
  or description); tap one to play it, and the whole list comes back with it
  highlighted.
- **Playing:** tap a tune. When it ends the next one starts (or waits, with
  Options → Stop after each tune). ⏮ goes back to the start of the tune, then to
  the one before.
- **↺ Restart** goes back to the start of the music (or the loop start) and plays
  after a count-in of 1 or 2 bars in the tune's time signature at the speed
  it plays (Options: its length, a click, and counting in each time the loop
  goes round).
- **Loop:** A and B set the loop at the current position, Loop turns it on and off,
  and the markers on the bar can be dragged. A and B are remembered for each
  tune (in this browser), even with the loop off. Under the bar, A and B's
  times can be typed or moved a tenth of a second with ◀ ▶ (hold one down to
  keep moving). **Zoom in** makes
  the bar show just the loop (its start and end times are shown under it), so
  the markers can be dragged exactly.
- **Practising part of a tune:** while a tune plays (from any list), set a loop
  with A and B if you want one, choose a speed, and press **+ Practice**. Pick a
  practice list (or make a new one), and give it a description (your own words,
  shown under the title in the list). Add the same tune as often as you
  like: each item keeps its own part, speed and description. Parts are times
  (`1:05` or `1:05.3`); untick Loop to just start from From.
- **In a practice list:** what you set while an item plays is the item: moving A
  or B, turning the loop on or off, or changing the speed is saved to it straight
  away (a note under the player says so; **Undo** takes it back). Tap ⋯ to type
  its times, change its description, or clone it.
- **Speed:** − and + change it in steps of 5% of performance tempo; tap the
  percentage to go back to 100%.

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
