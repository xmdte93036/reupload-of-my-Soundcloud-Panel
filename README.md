# SoundCloud Mini Player

An always-on-top mini player for **SoundCloud**, **Spotify** and **YouTube Music**, written in [Blood](https://blood-lang.org). It shows the current track, moves to the beat, and controls your browser (or Spotify through Spicetify) over a local WebSocket.

**License:** MIT, see [LICENSE](LICENSE).

## Download

| For | Get |
| --- | --- |
| Linux | [`SoundCloud.Mini.Player-4.1.1.AppImage`](https://github.com/xmdte93036/reupload-of-my-Soundcloud-Panel/releases/latest) |
| Firefox | [SD Player Connector](https://addons.mozilla.org/en-US/firefox/addon/sd-player-connector/) on addons.mozilla.org |
| Chrome, Edge, Brave | [`soundcloud-mini-player-chrome.zip`](https://github.com/xmdte93036/reupload-of-my-Soundcloud-Panel/releases/latest) |
| Spotify desktop | [Spicetify app](#spotify-desktop) |
| Windows | [`SoundCloud.Mini.Player.4.1.1.exe`](https://github.com/xmdte93036/reupload-of-my-Soundcloud-Panel/releases/latest). No install: just run it |

## Set it up

1. Start the app. On Windows, run the `.exe`. On Linux:

   ```bash
   chmod +x SoundCloud.Mini.Player-4.1.1.AppImage
   ./SoundCloud.Mini.Player-4.1.1.AppImage
   ```

2. Connect your music:
   - **Firefox:** install the add-on from the link above.
   - **Chrome, Edge, Brave:** unzip the file, then Extensions → Developer mode → **Load unpacked** → the unzipped folder.
   - **Spotify desktop:** see [below](#spotify-desktop). Do not use it together with the browser extension on Spotify.
3. Reload music tabs that were already open, and play something.

The Linux app runs on X11, or on Wayland through XWayland. It uses GTK 3, `parec` for the visualizer and `curl` for cover art. Linux Mint and Ubuntu desktops normally have all three; if not:

```bash
sudo apt install libgtk-3-0 pulseaudio-utils curl
```

## Spotify desktop

Needs [Spicetify](https://spicetify.app).

```bash
git clone https://github.com/xmdte93036/reupload-of-my-Soundcloud-Panel.git
cd reupload-of-my-Soundcloud-Panel
bash scripts/install-spicetify-extension.sh
spicetify apply
```

Then restart Spotify. More in [spicetify/README.md](spicetify/README.md).

## Use it

Drag the card anywhere. It reopens where you left it. Closing it hides it to the tray; only tray → **Exit** quits.

- **Click the cover** to bring the music tab forward (browser only, not Spotify desktop).
- **The thumb turns orange** when the song is already saved.
- **Tray → Mini Mode** shrinks the card to the cover and the play button.
- **The brush** changes the theme. The last one, *cover*, takes its colours from the artwork.

| Keys (numeric keypad) | Action |
| --- | --- |
| Ctrl + 8 | Play / pause |
| Ctrl + 9 | Next |
| Ctrl + 7 | Previous |
| Ctrl + 4 | Save / like |

Change them in tray → **Shortcuts**: pick one, then press the new keys (Esc cancels). They need Ctrl, Alt or Super, except F-keys and media keys.

**Save** goes to Liked Songs. To pick another playlist: Spotify sidebar → **Mini Player** → **Save destination** (needs Spicetify).

**GIFs** can replace the cover. Tray → **Use GIFs** switches them, and **Open GIF Folder** shows where they live (`~/Documents/SoundCloud Mini Player`). `config.json` there takes `enabled`, `files` and `gifRotateMs`. With GIFs off, or none in the folder, you see the track's cover.

The bridge listens on `127.0.0.1:8765` (`SOUNDCLOUD_MINI_PLAYER_WS_PORT` changes it) and only accepts the SoundCloud and Spotify pages, browser extensions and local programs. Pages that hide their address are let in too, because version 3.3 of the Firefox add-on does that; they can report a track but not see or change your save playlist. Opening the app again brings back the copy that is already running. If the card says "Port in use", a copy older than 4.1.1 or another program has the port: exit it from the tray.

## Build it

Get the code with `git` or the [GitHub CLI](https://cli.github.com):

```bash
git clone https://github.com/xmdte93036/reupload-of-my-Soundcloud-Panel.git
# or
gh repo clone xmdte93036/reupload-of-my-Soundcloud-Panel
cd reupload-of-my-Soundcloud-Panel
```

### The app

Needs [Blood](https://github.com/anomalyco/blood) 0.0.28 and Clang 16 or newer.

```bash
sudo apt install clang lld libgtk-3-dev
curl -fsSL https://blood-lang.org/install.sh | sh
export PATH="$HOME/.blood/bin:$PATH"

cd blood
blood test
blood build player.main -o ../soundcloud-mini-player
cd ..
./soundcloud-mini-player
```

The plain program needs the `assets` folder next to it. `./scripts/build-app.sh` packs both into an AppImage in `release/`; it also needs [appimagetool](https://github.com/AppImage/appimagetool/releases).

| File in `blood/` | What it does |
| --- | --- |
| `main.blood` | The loop: browser, clicks, keys, tray, sound, drawing |
| `card.blood` | Draws the card. Sizes and positions are here |
| `theme.blood` | The themes' colours, and the one made from the cover |
| `spectrum.blood` | Sound to bar heights and cover beat |
| `track.blood` | Cleans titles, splits `Artist - Title` and `feat.` |
| `bridge.blood`, `ws.blood` | The WebSocket server |
| `window.blood` | GTK window, tray icon, global keys |
| `settings.blood` | Theme, window, shortcuts, save target and GIF files |
| `snapshot.blood` | Renders every theme to PNG: `blood run player.snapshot.main -- ../assets OUT_DIR` |

### The browser extension

```bash
./scripts/build-extension.sh
```

- **Chrome, Edge, Brave:** load `dist/extension-chrome` unpacked.
- **Firefox:** `about:debugging` → **Load Temporary Add-on** → `dist/extension-firefox/manifest.json`. It is gone after a restart.

| File in `extension/` | What it does |
| --- | --- |
| `background.js` | One connection to the player per music tab |
| `link.js` | Reports the track, runs the player's commands |
| `soundcloud.js`, `spotify.js`, `youtube-music.js` | Where each site keeps its title, cover and buttons. Fix these when a site changes |

`node --test tests/*.js` tests the extension, the Spicetify bridge and parts of the Windows app.

## The Windows app

Windows uses a separate Electron app with the same features. A feature added to one has to be added to the other.

```bash
npm install
npm start          # run it
npm run dist       # release/SoundCloud Mini Player 4.1.1.exe, also from Linux
```

| File | What it does |
| --- | --- |
| `main.js` | Window, tray, shortcuts, settings |
| `index.html` | The card, its themes and the visualizer |
| `server.js` | The WebSocket server |
| `shortcuts.js`, `cover-color.js` | Reading pressed keys; the theme made from the cover |

The `.exe` is not signed, so Windows may say it protected your PC: **More info** → **Run anyway**.

## Contributing

Issues and pull requests are welcome. Contributions are under the MIT license.
