const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  session,
  desktopCapturer,
  globalShortcut,
  shell,
  screen,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL, fileURLToPath } = require('url');
const { startBridge } = require('./server.js');
const { ACTIONS, readKeys, keysLabel } = require('./shortcuts.js');

const APP_DISPLAY_NAME = 'SoundCloud Mini Player';

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-transparent-visuals');
  app.commandLine.appendSwitch(
    'enable-features',
    'PulseaudioLoopbackForScreenShare,WebRTCPipeWireCapturer',
  );
  if (app.isPackaged) app.commandLine.appendSwitch('no-sandbox');
}

if (typeof app.setName === 'function') {
  try {
    app.setName(APP_DISPLAY_NAME);
  } catch (_) {
    /* ignore */
  }
}
try {
  process.title = APP_DISPLAY_NAME;
} catch (_) {
  /* ignore */
}

// Closing the card only hides it, so people open the app again. A second copy could not get the
// port and would show no track; bring back the first one instead.
if (!app.requestSingleInstanceLock()) process.exit(0);
app.on('second-instance', () => app.whenReady().then(showPlayer));

// Handle both development and packaged environments
const isPackaged = app.isPackaged || process.argv.includes('--portable');
const getAppBasePath = () => {
  if (!isPackaged) return __dirname;
  const exeDir = path.dirname(process.execPath);
  const resources = typeof process.resourcesPath === 'string' ? process.resourcesPath : '';
  for (const dir of [exeDir, resources]) {
    if (dir && fs.existsSync(path.join(dir, 'gifs'))) return dir;
  }
  return exeDir;
};

/**
 * GIFs live outside the app folder so a portable build can still be updated/replaced
 * without losing the user's library. Documents is writable and survives moving the exe.
 */
function getGifsDir() {
  const home = os.homedir();
  const documents = path.join(home, 'Documents');
  const base = fs.existsSync(documents) ? documents : home;
  return path.join(base, 'SoundCloud Mini Player');
}

const GIFS_DIR = getGifsDir();
const GIF_CONFIG_PATH = path.join(GIFS_DIR, 'config.json');

/** Legacy in-app folder — picked up once so existing libraries move over. */
const LEGACY_GIFS_DIR = path.join(getAppBasePath(), 'gifs');

const DEFAULT_SPOTIFY_CONFIG = {
  savePlaylistUri: '',
  savePlaylistName: '',
};

function getSpotifyDir() {
  if (isPackaged) return path.join(app.getPath('userData'), 'spotify');
  return path.join(getAppBasePath(), 'spotify');
}

function getSpotifyConfigPath() {
  return path.join(getSpotifyDir(), 'config.json');
}

function getSaveTargetLogPath() {
  return path.join(getSpotifyDir(), 'save-target.txt');
}

function normalizePlaylistUri(input) {
  if (!input) return '';
  const s = String(input).trim();
  if (!s) return '';
  if (s.startsWith('spotify:playlist:')) return s;
  const urlMatch = s.match(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]+)/i);
  if (urlMatch) return `spotify:playlist:${urlMatch[1]}`;
  if (/^[a-zA-Z0-9]{10,}$/.test(s)) return `spotify:playlist:${s}`;
  return s;
}

function resolveAppIconPath() {
  const candidates = [
    path.join(__dirname, 'assets', 'wd.png'),
    path.join(__dirname, 'assets', 'wd.ico'),
    path.join(__dirname, 'extension', 'icons', 'icon128.png'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch (_) {
      /* ignore */
    }
  }
  return null;
}

// Create gifs directory if it doesn't exist (for portable mode)
function ensureGifsDirectory() {
  try {
    fs.mkdirSync(GIFS_DIR, { recursive: true });

    // Move an existing bundled library to the writable user folder once.
    if (LEGACY_GIFS_DIR !== GIFS_DIR && fs.existsSync(LEGACY_GIFS_DIR)) {
      for (const name of fs.readdirSync(LEGACY_GIFS_DIR)) {
        if (!/\.gif$/i.test(name)) continue;
        const from = path.join(LEGACY_GIFS_DIR, name);
        const to = path.join(GIFS_DIR, name);
        if (!fs.existsSync(to) && fs.statSync(from).isFile()) fs.copyFileSync(from, to);
      }
    }

    if (!fs.existsSync(GIF_CONFIG_PATH)) {
      fs.writeFileSync(GIF_CONFIG_PATH, JSON.stringify({
        enabled: true,
        files: [],
        gifRotateMs: 10000,
        fallbackLoopMs: 10000,
      }, null, 2));
    }
    console.log(`GIF folder: ${GIFS_DIR}`);
  } catch (err) {
    console.warn('Failed to create GIFs directory:', err.message);
  }
}

function readGifConfig() {
  if (!fs.existsSync(GIF_CONFIG_PATH)) return { enabled: true };
  try {
    const cfg = JSON.parse(fs.readFileSync(GIF_CONFIG_PATH, 'utf8'));
    return { ...cfg, enabled: cfg.enabled !== false };
  } catch (e) {
    console.warn('gifs/config.json:', e.message);
    return { enabled: true };
  }
}

function writeGifConfig(patch) {
  const next = { ...readGifConfig(), ...patch };
  try {
    fs.writeFileSync(GIF_CONFIG_PATH, JSON.stringify(next, null, 2));
  } catch (err) {
    console.warn('Failed to write gifs/config.json:', err.message);
  }
  return next;
}

function writeSaveTargetLog(cfg) {
  const label = cfg.savePlaylistUri
    ? `${cfg.savePlaylistName || 'Playlist'}\n${cfg.savePlaylistUri}`
    : 'Liked Songs (default)';
  try {
    fs.writeFileSync(
      getSaveTargetLogPath(),
      `${label}\nupdated ${new Date().toISOString()}\n`,
      'utf8',
    );
  } catch (err) {
    console.warn('Failed to write save-target.txt:', err.message);
  }
}

function ensureSpotifyDirectory() {
  const dir = getSpotifyDir();
  const configPath = getSpotifyConfigPath();
  try {
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(configPath)) {
      fs.writeFileSync(configPath, JSON.stringify(DEFAULT_SPOTIFY_CONFIG, null, 2));
      writeSaveTargetLog(DEFAULT_SPOTIFY_CONFIG);
    }
  } catch (err) {
    console.warn('Failed to create Spotify config directory:', err.message);
  }
}

function readSpotifyConfig() {
  ensureSpotifyDirectory();
  const configPath = getSpotifyConfigPath();
  if (!fs.existsSync(configPath)) return { ...DEFAULT_SPOTIFY_CONFIG };
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return {
      savePlaylistUri: normalizePlaylistUri(raw.savePlaylistUri || ''),
      savePlaylistName: typeof raw.savePlaylistName === 'string' ? raw.savePlaylistName.trim() : '',
    };
  } catch (e) {
    console.warn('spotify/config.json:', e.message);
    return { ...DEFAULT_SPOTIFY_CONFIG };
  }
}

function writeSpotifyConfig(patch) {
  ensureSpotifyDirectory();
  const current = readSpotifyConfig();
  const next = {
    savePlaylistUri:
      patch.savePlaylistUri != null
        ? normalizePlaylistUri(patch.savePlaylistUri)
        : current.savePlaylistUri,
    savePlaylistName:
      patch.savePlaylistName != null ? String(patch.savePlaylistName).trim() : current.savePlaylistName,
  };
  try {
    fs.writeFileSync(getSpotifyConfigPath(), JSON.stringify(next, null, 2));
  } catch (err) {
    console.warn('Failed to write spotify/config.json:', err.message);
  }
  writeSaveTargetLog(next);
  return next;
}

function userDesktopDir() {
  if (process.platform === 'linux') {
    const envDir = process.env.XDG_DESKTOP_DIR;
    if (envDir) return envDir.replace(/^["']|["']$/g, '').replace(/^\$HOME/, os.homedir());
    try {
      const raw = fs.readFileSync(path.join(os.homedir(), '.config', 'user-dirs.dirs'), 'utf8');
      const m = raw.match(/^XDG_DESKTOP_DIR="?(.+?)"?\s*$/m);
      if (m) return m[1].replace(/^\$HOME/, os.homedir()).replace(/^["']|["']$/g, '');
    } catch (_) {
      /* default below */
    }
  }
  return path.join(os.homedir(), 'Desktop');
}

function quoteDesktopExec(value) {
  return `"${String(value).replace(/"/g, '\\"')}"`;
}

function writeAppDesktopShortcut() {
  const dir = userDesktopDir();
  if (!dir || !fs.existsSync(dir)) return;
  const icon = resolveAppIconPath();
  // The portable .exe unpacks itself to a temporary folder; the variable names the real file.
  const target = process.env.APPIMAGE || process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  try {
    if (process.platform === 'linux') {
      const execLine = isPackaged
        ? quoteDesktopExec(target)
        : `${quoteDesktopExec(target)} ${quoteDesktopExec(__dirname)}`;
      const lines = [
        '[Desktop Entry]',
        'Type=Application',
        `Name=${APP_DISPLAY_NAME}`,
        `Comment=${APP_DISPLAY_NAME}`,
        `Exec=${execLine}`,
        'Terminal=false',
        'Categories=AudioVideo;Player;',
      ];
      if (icon) lines.push(`Icon=${icon}`);
      const file = path.join(dir, `${APP_DISPLAY_NAME}.desktop`);
      if (!fs.existsSync(file)) {
        fs.writeFileSync(file, `${lines.join('\n')}\n`, 'utf8');
        fs.chmodSync(file, 0o755);
      }
    } else if (process.platform === 'win32') {
      const link = path.join(dir, `${APP_DISPLAY_NAME}.lnk`);
      const opts = {
        target,
        cwd: isPackaged ? path.dirname(target) : __dirname,
        description: APP_DISPLAY_NAME,
      };
      if (!isPackaged) opts.args = '.';
      if (icon && !isPackaged) opts.icon = icon;
      if (!fs.existsSync(link)) {
        shell.writeShortcutLink(link, 'create', opts);
      } else if (!fs.existsSync(shell.readShortcutLink(link).target)) {
        shell.writeShortcutLink(link, 'replace', opts); // 3.3.0 pointed it at that temporary folder
      }
    }
  } catch (err) {
    console.warn('App desktop shortcut:', err.message);
  }
}

/** Sum Graphic Control Extension delays (GIF89a) — one full loop for typical GIFs. */
function gifLoopDurationMs(absPath) {
  if (!absPath || !fs.existsSync(absPath)) return null;
  let buf;
  try {
    buf = fs.readFileSync(absPath);
  } catch {
    return null;
  }
  if (buf.length < 14) return null;
  const sig = buf.toString('ascii', 0, 3);
  if (sig !== 'GIF') return null;
  let totalCs = 0;
  for (let i = 0; i <= buf.length - 8; i++) {
    if (buf[i] === 0x21 && buf[i + 1] === 0xf9 && buf[i + 2] === 0x04) {
      const delay = buf.readUInt16LE(i + 4);
      totalCs += delay === 0 ? 10 : delay;
    }
  }
  if (totalCs <= 0) return null;
  return totalCs * 10;
}

function listGifFilenames() {
  const cfg = readGifConfig();
  // Tray toggle: off means no GIF at all, even with files on disk.
  if (!cfg.enabled) return [];
  let fromConfig = [];
  if (Array.isArray(cfg.files)) fromConfig = cfg.files;
  else if (Array.isArray(cfg.gifs)) fromConfig = cfg.gifs;

  const safeList = fromConfig
    .map((name) => path.basename(String(name)))
    .filter((name) => /\.gif$/i.test(name));

  if (safeList.length) {
    return [...new Set(safeList)].filter((name) =>
      fs.existsSync(path.join(GIFS_DIR, name)),
    );
  }

  if (!fs.existsSync(GIFS_DIR)) return [];
  return fs
    .readdirSync(GIFS_DIR)
    .filter((f) => /\.gif$/i.test(f) && fs.statSync(path.join(GIFS_DIR, f)).isFile());
}

function pickRandomGifFileUrl(excludeBase) {
  let names = listGifFilenames();
  if (excludeBase) {
    const ex = path.basename(String(excludeBase));
    names = names.filter((n) => n !== ex);
  }
  if (!names.length) {
    names = listGifFilenames();
  }
  if (!names.length) return null;
  const pick = names[Math.floor(Math.random() * names.length)];
  return { href: pathToFileURL(path.join(GIFS_DIR, pick)).href, base: pick };
}

/** Stable order; advance to next file after each loop (wraps). */
function sortedGifFilenames() {
  const names = listGifFilenames();
  return [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

function pickNextGifFileUrl(currentBase) {
  const names = sortedGifFilenames();
  if (!names.length) return null;
  const cur = currentBase ? path.basename(String(currentBase)) : null;
  if (names.length === 1) {
    const n = names[0];
    return { href: pathToFileURL(path.join(GIFS_DIR, n)).href, base: n };
  }
  let idx = cur ? names.indexOf(cur) : -1;
  if (idx < 0) idx = 0;
  else idx = (idx + 1) % names.length;
  const pick = names[idx];
  return { href: pathToFileURL(path.join(GIFS_DIR, pick)).href, base: pick };
}

/** Streaming artwork CDNs often refuse requests without a site referer (file:// Electron has none). */
function ensureSoundCloudCdnReferer() {
  if (ensureSoundCloudCdnReferer._done) return;
  ensureSoundCloudCdnReferer._done = true;
  const filter = {
    urls: [
      '*://*.sndcdn.com/*',
      '*://*.sndcdns.com/*',
      '*://*.soundcloud.com/*',
      '*://*.scdn.co/*',
      '*://*.spotifycdn.com/*',
      '*://*.spotify.com/*',
    ],
  };
  // Lets the "cover" theme read the colours of an image from another site.
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    if (details.resourceType !== 'image') return callback({});
    const responseHeaders = { ...details.responseHeaders };
    for (const name of Object.keys(responseHeaders)) {
      if (name.toLowerCase() === 'access-control-allow-origin') delete responseHeaders[name];
    }
    responseHeaders['Access-Control-Allow-Origin'] = ['*'];
    callback({ responseHeaders });
  });
  session.defaultSession.webRequest.onBeforeSendHeaders(filter, (details, callback) => {
    const url = details.url || '';
    const referer =
      /spotify|scdn\.co/i.test(url) ? 'https://open.spotify.com/' : 'https://soundcloud.com/';
    callback({
      requestHeaders: {
        ...details.requestHeaders,
        Referer: referer,
      },
    });
  });
}

let mainWindow;
let tray = null;
let isQuitting = false;

/** The tab (or Spotify) the card follows, and what it plays. */
let source = null;
const NO_TRACK = { song: '', artist: '', albumArt: null, isPlaying: false, isLiked: false };
let track = { ...NO_TRACK };
let listening = false;

const toCard = (channel, value) => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, value);
};
const isOpen = (client) => client?.readyState === 1;
const spotifyConfigMessage = () => ({ type: 'spotify-config', ...readSpotifyConfig(), timestamp: Date.now() });

function onBridgeMessage(message, client) {
  if (message.type === 'request-spotify-config') {
    if (client.trusted) client.send(JSON.stringify(spotifyConfigMessage()));
    return;
  }
  if (message.type === 'spotify-config') {
    if (client.trusted) writeSpotifyConfig(message);
    return;
  }
  if (typeof message.song !== 'string' && typeof message.isPlaying !== 'boolean') return;
  // A paused tab must not talk over the one that is playing.
  if (client !== source && !message.isPlaying && track.isPlaying && isOpen(source)) return;
  if (client !== source || (typeof message.song === 'string' && message.song !== track.song)) {
    track = { ...NO_TRACK, isPlaying: client === source && track.isPlaying };
  }
  source = client;
  for (const key of ['song', 'artist']) if (typeof message[key] === 'string') track[key] = message[key];
  for (const key of ['isPlaying', 'isLiked']) if (typeof message[key] === 'boolean') track[key] = message[key];
  if ('albumArt' in message) track.albumArt = typeof message.albumArt === 'string' ? message.albumArt : null;
  toCard('track-update', track);
}

function onBridgeClose(client) {
  if (client !== source) return;
  source = null;
  track.isPlaying = false;
  toCard('track-update', track);
}

function sendBridgeCommand(action) {
  if (!isOpen(source)) {
    toCard('track-update', track); // the card already flipped its play button; put it back
    return;
  }
  const command = { action, timestamp: Date.now() };
  if (action === 'like' && source.trusted) {
    const { savePlaylistUri, savePlaylistName } = readSpotifyConfig();
    if (savePlaylistUri) Object.assign(command, { savePlaylistUri, savePlaylistName });
  }
  source.send(JSON.stringify(command));
}

const SIZES = { full: [360, 105], mini: [142, 105] };
/** How the card was left. `keys` holds only the shortcuts that were changed, by action. */
let prefs = { mini: false, x: null, y: null, keys: {} };
const prefsPath = () => path.join(app.getPath('userData'), 'prefs.json');

function readPrefs() {
  try {
    const saved = JSON.parse(fs.readFileSync(prefsPath(), 'utf8'));
    prefs.mini = saved.mini === true;
    if (Number.isInteger(saved.x) && Number.isInteger(saved.y)) ({ x: prefs.x, y: prefs.y } = saved);
    for (const { action } of ACTIONS) {
      if (typeof saved.keys?.[action] === 'string') prefs.keys[action] = saved.keys[action];
    }
  } catch {
    /* first run, or unreadable: the defaults */
  }
}

function writePrefs() {
  try {
    fs.writeFileSync(`${prefsPath()}.new`, JSON.stringify(prefs, null, 2));
    fs.renameSync(`${prefsPath()}.new`, prefsPath());
  } catch (err) {
    console.warn('Could not save prefs.json:', err.message);
  }
}

/** Words that take the place of the title for a while. */
let notice = '';
let noticeTimer = null;
function say(text, ms = 2000) {
  clearTimeout(noticeTimer);
  notice = text;
  noticeTimer = text ? setTimeout(say, ms, '') : null;
  if (!text) stopChanging();
  layoutCard();
  toCard('notice', text);
}

// Mini mode has no room for words, so it opens up while there is something to say.
const isMini = () => prefs.mini && !notice;

/** Sizes the card and puts it where it was left, but never off the edge of the nearest screen. */
function layoutCard() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const [width, height] = SIZES[isMini() ? 'mini' : 'full'];
  const now = mainWindow.getBounds();
  const want = { x: prefs.x ?? now.x, y: prefs.y ?? now.y, width, height };
  const area = screen.getDisplayMatching(want).bounds;
  want.x = Math.max(area.x, Math.min(want.x, area.x + area.width - width));
  want.y = Math.max(area.y, Math.min(want.y, area.y + area.height - height));
  if (now.width !== width || now.height !== height) {
    // Smallest first: a minimum above the maximum is refused.
    mainWindow.setMinimumSize(...SIZES.mini);
    mainWindow.setMaximumSize(width, height);
    mainWindow.setMinimumSize(width, height);
  }
  if (now.x !== want.x || now.y !== want.y || now.width !== width || now.height !== height) mainWindow.setBounds(want);
  toCard('mini', isMini());
}

let moveTimer = null;
function rememberPlace() {
  clearTimeout(moveTimer);
  moveTimer = setTimeout(() => {
    // Not while it is opened up for a notice: that may have pushed it aside.
    if (!mainWindow || mainWindow.isDestroyed() || (prefs.mini && notice)) return;
    const { x, y } = mainWindow.getBounds();
    if (x === prefs.x && y === prefs.y) return;
    Object.assign(prefs, { x, y });
    writePrefs();
  }, 400);
}

function runAction(action) {
  sendBridgeCommand(action === 'playPause' ? (track.isPlaying ? 'pause' : 'play') : action);
}

const keysOf = ({ action, keys }) => prefs.keys[action] ?? keys;
/** Actions whose shortcut another program has. */
const taken = new Set();

function register(entry, keys) {
  try {
    return globalShortcut.register(keys, () => runAction(entry.action));
  } catch {
    return false; // not a real shortcut, from an edited file
  }
}

function registerGlobalHotkeys() {
  globalShortcut.unregisterAll();
  taken.clear();
  for (const entry of ACTIONS) if (!register(entry, keysOf(entry))) taken.add(entry.action);
  refreshTrayMenu();
}

/** The shortcut being changed from the tray. */
let changing = null;
function startChanging(entry) {
  showPlayer();
  globalShortcut.unregisterAll(); // or the old keys would act instead of arriving here
  changing = entry;
  say(`${entry.name}: press keys`, 8000);
}

function stopChanging() {
  if (!changing) return;
  changing = null;
  registerGlobalHotkeys();
}

/** A key pressed on the card while a shortcut is being changed. */
function onCardKey(event, input) {
  if (!changing || input.type !== 'keyDown') return;
  event.preventDefault();
  if (input.key === 'Escape') return say('');
  const keys = readKeys(input);
  if (keys === null) return;
  const entry = changing;
  const same = ACTIONS.find((other) => other !== entry && keysOf(other) === keys);
  let answer = 'Shortcut saved';
  if (!keys) answer = 'Add Ctrl, Alt or Win';
  else if (same) answer = `Used by ${same.name}`;
  else if (!register(entry, keys)) answer = 'Used by another app';
  else {
    prefs.keys[entry.action] = keys;
    writePrefs();
  }
  stopChanging();
  say(answer);
}

function showPlayer() {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow() {
  ensureSoundCloudCdnReferer();
  const iconPath = resolveAppIconPath();
  mainWindow = new BrowserWindow({
    width: SIZES.full[0],
    height: SIZES.full[1],
    // Without a remembered place it opens in the middle.
    ...(prefs.x === null ? {} : { x: prefs.x, y: prefs.y }),
    backgroundColor: '#00000000',
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    title: APP_DISPLAY_NAME,
    icon: iconPath || undefined,
    resizable: false,
    minimizable: false,
    maximizable: false,
    show: true,
    // Linux: 'toolbar' windows are excluded from the taskbar/pager by the WM.
    // skipTaskbar alone is unreliable on Cinnamon/Mint.
    ...(process.platform === 'linux' ? { type: 'toolbar' } : {}),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  if (process.platform === 'win32' || process.platform === 'linux') {
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    mainWindow.setSkipTaskbar(true);
  }

  // Some WMs re-add the taskbar entry after hide/show; re-assert it.
  mainWindow.on('show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setSkipTaskbar(true);
  });

  mainWindow.loadFile('index.html');
  mainWindow.webContents.on('did-finish-load', () => {
    toCard('connection-status', listening);
    if (track.song) toCard('track-update', track);
    layoutCard();
  });
  mainWindow.webContents.on('before-input-event', onCardKey);
  mainWindow.on('blur', () => {
    // Keys would go to another program. The closing tray menu can take the focus for a moment.
    setTimeout(() => changing && !mainWindow?.isFocused() && say(''), 500);
  });
  mainWindow.on('move', rememberPlace);

  let resizeTimeout = null;
  mainWindow.on('resize', () => {
    if (resizeTimeout) clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(() => {
      layoutCard();
    }, 100);
  });

  mainWindow.on('close', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    mainWindow.hide();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (!isQuitting && app.isReady()) {
      createWindow();
      if (mainWindow) mainWindow.hide();
    }
  });
}

function createTray() {
  if (tray) return tray;
  const iconPath = resolveAppIconPath();
  if (!iconPath) return null;

  tray = new Tray(iconPath);
  tray.setToolTip(APP_DISPLAY_NAME);
  tray.on('double-click', showPlayer);

  refreshTrayMenu();
  return tray;
}

/** Rebuilds the menu so its toggles show their state (some Linux trays draw checkboxes faintly). */
function refreshTrayMenu() {
  if (!tray) return;
  const gifOn = readGifConfig().enabled;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Show Player',
        click: showPlayer,
      },
      {
        label: `Mini Mode  ${prefs.mini ? '[✓]' : '[  ]'}`,
        type: 'checkbox',
        checked: prefs.mini,
        click: (item) => {
          prefs.mini = item.checked;
          writePrefs();
          refreshTrayMenu();
          layoutCard();
        },
      },
      {
        label: 'Shortcuts',
        submenu: [
          ...ACTIONS.map((entry) => ({
            label: `${entry.name}:  ${keysLabel(keysOf(entry))}${taken.has(entry.action) ? '  (in use elsewhere)' : ''}`,
            click: () => startChanging(entry),
          })),
          { type: 'separator' },
          {
            label: 'Reset to Defaults',
            click: () => {
              prefs.keys = {};
              writePrefs();
              registerGlobalHotkeys();
              say('Shortcuts reset');
            },
          },
        ],
      },
      {
        label: `Use GIFs  ${gifOn ? '[✓]' : '[  ]'}`,
        type: 'checkbox',
        checked: gifOn,
        click: (item) => {
          const cfg = writeGifConfig({ enabled: item.checked });
          refreshTrayMenu();
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('gifs:enabled-changed', cfg.enabled);
          }
        },
      },
      {
        label: 'Open GIF Folder',
        click: () => {
          shell.openPath(GIFS_DIR);
        },
      },
      {
        label: 'Hide Player',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.hide();
          }
        },
      },
      { type: 'separator' },
      {
        label: 'Exit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
}

app.whenReady().then(() => {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.soundcloud.miniplayer.app');
  }
  ensureGifsDirectory();
  ensureSpotifyDirectory();
  writeSaveTargetLog(readSpotifyConfig());
  writeAppDesktopShortcut();
  readPrefs();
  startBridge({
    onMessage: onBridgeMessage,
    onClose: onBridgeClose,
    onListening: (ok) => {
      listening = ok;
      toCard('connection-status', ok);
    },
  });
  ensureSoundCloudCdnReferer();
  // Auto-grant desktop capture with loopback audio for bass visualizer.
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    desktopCapturer
      .getSources({ types: ['screen'] })
      .then((sources) => {
        if (!sources.length) {
          callback({});
          return;
        }
        callback({
          video: sources[0],
          audio: 'loopback',
        });
      })
      .catch(() => callback({}));
  });
  const boot = () => {
    createWindow();
    createTray();
    registerGlobalHotkeys();
  };
  // shortcut: Electron transparent windows need a short delay on Linux compositors
  if (process.platform === 'linux') setTimeout(boot, 300);
  else boot();
});

app.on('window-all-closed', () => {
  // Keep running in tray.
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  if (tray) {
    tray.destroy();
    tray = null;
  }
});

// Renderer uses ipcRenderer.send — must be ipcMain.on, not handle.
ipcMain.on('send-command', (_event, command) => {
  if (command?.action) {
    sendBridgeCommand(command.action);
  }
});

// The cover is a button, so Windows does not let it drag the window by itself.
let dragFrom = null;
ipcMain.on('drag:start', () => {
  const cursor = screen.getCursorScreenPoint();
  const { x, y } = mainWindow.getBounds();
  dragFrom = { x: x - cursor.x, y: y - cursor.y };
});
ipcMain.on('drag:move', () => {
  if (!dragFrom) return;
  const cursor = screen.getCursorScreenPoint();
  const [width, height] = SIZES[isMini() ? 'mini' : 'full'];
  // With the size: moving alone makes the window grow on scaled Windows screens.
  mainWindow.setBounds({ x: dragFrom.x + cursor.x, y: dragFrom.y + cursor.y, width, height });
});

ipcMain.handle('gifs:is-enabled', () => readGifConfig().enabled);

ipcMain.handle('gifs:get-random', (_evt, opts) => {
  const exclude = opts && opts.exclude ? opts.exclude : null;
  return pickRandomGifFileUrl(exclude);
});

ipcMain.handle('gifs:get-next', (_evt, currentBase) => pickNextGifFileUrl(currentBase));

/** How long to show each GIF before advancing (extension UI rotation). */
ipcMain.handle('gifs:get-rotate-interval-ms', () => {
  const cfg = readGifConfig();
  const primary = Number(cfg.gifRotateMs);
  const fb = Number(cfg.fallbackLoopMs);
  if (Number.isFinite(primary) && primary >= 2000) return Math.round(primary);
  if (Number.isFinite(fb) && fb >= 2000) return Math.round(fb);
  return 10000;
});

ipcMain.on('app:close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.close();
  }
});

ipcMain.handle('gifs:get-duration-ms', (_evt, fileUrl) => {
  const cfg = readGifConfig();
  const fallback = Number(cfg.fallbackLoopMs) || 10000;
  if (typeof fileUrl !== 'string' || !fileUrl.startsWith('file:')) {
    return fallback;
  }
  let filePath;
  try {
    filePath = fileURLToPath(new URL(fileUrl));
  } catch {
    try {
      filePath = fileURLToPath(fileUrl);
    } catch {
      return fallback;
    }
  }
  const base = path.basename(filePath);
  const byFile = cfg.durationMsByFile && typeof cfg.durationMsByFile === 'object' ? cfg.durationMsByFile : {};
  if (byFile[base] != null && Number(byFile[base]) > 0) {
    return Math.round(Number(byFile[base]));
  }
  const parsed = gifLoopDurationMs(filePath);
  return parsed && parsed > 300 ? parsed : fallback;
});

