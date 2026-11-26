# playalong

A web page for practising along to recordings. Pick a playlist and click a tune
to play it. Each tune can play at the tempo you want to practise at. When it
ends, the next one starts. You can loop a section and slow it down.

It is plain JavaScript, HTML and CSS, with nothing to install or build. It
started from [applib](https://github.com/atdotslashdot/applib).

```
index.html              forwards to the player
pages/player/           the player page
site.js                 the site name and menu
style.css               styles shared by every page
settings.js             remembers the chosen playlist (and puts it in the address)
shared/                 code used by more than one page
playlists.example.json  example list of playlists (used if playlists.json is missing)
example.json            an example playlist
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
   | `file`       | the recording, relative to the playlist file. If there's no file, the tune is greyed out and skipped. |
   | `order`      | the starting play order. It sorts as text, with numbers in numeric order (`1_05`, `2_01`, `9999` all work). |
   | `bpm`        | the recording's tempo |
   | `target_bpm` | the tempo to practise at. The tune plays at `target_bpm / bpm` speed. |

3. List your playlists in `playlists.json` in the site's root folder:

   ```json
   {
     "playlists": [
       {"name": "standards", "title": "Standards", "file": "standards.json"}
     ]
   }
   ```

   `name` appears in the address (`?list=standards`). Two optional settings:
   - `"targetBpmField": "my_bpm"` reads the target tempo from a field with another name.
   - `"importOldOrder": true` brings in order numbers that an earlier version of
     this page saved in the browser under `uidValues`, stored by row number.

## Using the player

- Click a tune's title to play it. Click a column heading to sort, and type in
  Search to filter. "Next" means the next tune shown, in the order shown.
- **Order**: click a number to edit it, then press **Save order** to keep it in
  this browser (each playlist separately). **Set all to ZZZZ** pushes every tune
  to the end, so you only need to number the ones you want.
- **Loop**: press Loop start and Loop end while the tune plays, or type the times,
  or drag the markers on the audio bar. **Restart** goes back to the loop start
  and plays after a 5-second count-in.
- **Speed** changes the playback speed without changing the pitch.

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
