// Run: node --test tests/*.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('extension: play only clicks when paused, like never un-likes', () => {
  const posted = [];
  const clicks = [];
  let command;
  let pageChanged;
  const track = { song: 'A', artist: 'B', albumArt: null, isPlaying: true };
  const seen = () => ({ ...track });
  const port = {
    postMessage: (m) => posted.push({ ...m }),
    onMessage: { addListener: (f) => (command = f) },
    onDisconnect: { addListener() {} },
  };
  const page = vm.createContext({
    chrome: { runtime: { connect: () => port } },
    document: { querySelector: (s) => ({ click: () => clicks.push(s) }) },
    MutationObserver: class {
      constructor(f) { pageChanged = f; }
      observe() {}
    },
    setInterval: () => 1,
    setTimeout: (f) => f(),
  });
  vm.runInContext(source('extension/link.js'), page);
  let liked = true;
  page.linkSite({ read: seen, liked: () => liked, buttons: { toggle: 'T', next: 'N', like: 'L' } });

  command({ action: 'report' });
  command({ action: 'play' });
  command({ action: 'like' });
  command({ action: 'constructor' });
  assert.deepEqual(clicks, []);
  assert.deepEqual(posted, [{ ...track, isLiked: true }]);

  command({ action: 'pause' });
  command({ action: 'next' });
  liked = false;
  command({ action: 'like' });
  assert.deepEqual(clicks, ['T', 'N', 'L']);
  assert.equal(posted.at(-1).isLiked, false);

  const before = posted.length;
  track.song = 'C';
  pageChanged();
  pageChanged();
  assert.deepEqual(posted.slice(before).map((m) => m.song), ['C']);
});

test('spicetify: reports the track, and a failed playlist save keeps the choice', async () => {
  const sent = [];
  const calls = [];
  const store = {};
  let socket;
  class WebSocket {
    static OPEN = 1;
    readyState = 1;
    constructor() { socket = this; }
    send(m) { sent.push(JSON.parse(m)); }
  }
  const item = { uri: 'spotify:track:1', name: 'Song', artists: [{ name: 'X' }, { name: 'Y' }], metadata: { image_url: 'spotify:image:abc' } };
  const page = vm.createContext({
    WebSocket,
    console: { error() {} },
    setTimeout() {},
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) },
    Spicetify: {
      showNotification: (text) => calls.push(text),
      Platform: {
        PlayerAPI: {
          getState: () => ({ item, isPaused: true }),
          getEvents: () => ({ addListener() {} }),
          resume: () => calls.push('resume'),
          pause: () => calls.push('pause'),
        },
        PlaylistAPI: { add: async () => { throw new Error('offline'); } },
        LibraryAPI: { add: async ({ uris }) => calls.push(uris[0]) },
      },
    },
  });
  vm.runInContext(source('spicetify/custom-apps/soundcloud-mini-player/bridge.js'), page);
  socket.onopen();
  assert.deepEqual(sent, [
    { type: 'request-spotify-config' },
    { song: 'Song', artist: 'X, Y', albumArt: 'https://i.scdn.co/image/abc', isPlaying: false, isLiked: false },
  ]);

  const say = (m) => socket.onmessage({ data: JSON.stringify(m) });
  await say({ type: 'spotify-config', savePlaylistUri: 'spotify:playlist:p', savePlaylistName: 'Mine' });
  await say({ action: 'toggle' });
  await say({ action: 'like' });
  await settle();
  assert.deepEqual(calls, ['resume', 'spotify:track:1', 'Could not add to Mine. Saved to Liked Songs']);
  assert.equal(page.__soundcloudMiniPlayerBridge.savePlaylist.savePlaylistUri, 'spotify:playlist:p');
  assert.equal(sent.length, 3);
  assert.equal(sent[2].isLiked, true);
});

test('extension: "show" brings the tab forward, everything else goes to the page', () => {
  const calls = [];
  const posted = [];
  let ws;
  let connect;
  class WebSocket {
    static OPEN = 1;
    readyState = 1;
    constructor() { ws = this; }
    send() {}
  }
  const page = vm.createContext({
    WebSocket,
    setTimeout() {},
    chrome: {
      runtime: { onConnect: { addListener: (f) => (connect = f) }, onMessage: { addListener() {} } },
      tabs: { update: (id, how, done) => { calls.push([id, how.active]); done({ windowId: 9 }); } },
      windows: { update: (id, how) => calls.push([id, how.focused]) },
    },
  });
  vm.runInContext(source('extension/background.js'), page);
  const listen = { addListener() {} };
  connect({ sender: { tab: { id: 4 } }, postMessage: (m) => posted.push(m.action), onMessage: listen, onDisconnect: listen });
  ws.onmessage({ data: '{"action":"show"}' });
  ws.onmessage({ data: '{"action":"next"}' });
  assert.deepEqual(calls, [[4, true], [9, true]]);
  assert.deepEqual(posted, ['next']);
});

test('youtube music: reads the bar, and shows the ad line while an ad plays', () => {
  const BAR = 'ytmusic-player-bar';
  const texts = { [`${BAR} .title`]: 'Song', [`${BAR} .byline`]: ' Ann • Album • 2020 ' };
  const cover = { getAttribute: () => 'https://lh3.googleusercontent.com/x=w60-h60-l90-rj' };
  let site;
  const page = vm.createContext({
    linkSite: (s) => (site = s),
    document: {
      querySelector(s) {
        const [old] = s.split(', ');
        if (old in texts) return { textContent: texts[old] };
        if (s === 'video') return { paused: false };
        if (s.includes('img')) return cover;
        return { getAttribute: () => 'LIKE' };
      },
    },
  });
  vm.runInContext(source('extension/youtube-music.js'), page);
  assert.deepEqual({ ...site.read() }, {
    song: 'Song', artist: 'Ann', albumArt: 'https://lh3.googleusercontent.com/x=w544-h544-l90-rj', isPlaying: true,
  });
  assert.equal(site.liked(), true);
  texts[`${BAR} .title`] = '';
  texts[`${BAR} .byline`] = 'Video will play after ad';
  assert.equal(site.read().song, 'Video will play after ad');
  assert.equal(site.read().artist, '');
  texts[`${BAR} .byline`] = '';
  assert.equal(site.read(), null);
});

test('youtube music: reads the new player bar too', () => {
  const NEW = 'ytmusic-miniplayer';
  const page = {
    [`${NEW} .ytmusicTrackInfoTitle`]: { textContent: 'Song' },
    [`${NEW} .ytmusicTrackInfoByline`]: { textContent: 'Ann • 2M views' },
    [`${NEW} .ytmusicTrackInfoThumbnail`]: { getAttribute: () => 'https://i.ytimg.com/vi/x/hqdefault.jpg' },
    [`${NEW} like-button-view-model button`]: { getAttribute: (name) => (name === 'aria-pressed' ? 'true' : null) },
    video: { paused: true },
  };
  let site;
  vm.runInContext(source('extension/youtube-music.js'), vm.createContext({
    linkSite: (s) => (site = s),
    document: { querySelector: (list) => list.split(', ').map((s) => page[s]).find(Boolean) ?? null },
  }));
  assert.deepEqual({ ...site.read() }, {
    song: 'Song', artist: 'Ann', albumArt: 'https://i.ytimg.com/vi/x/hqdefault.jpg', isPlaying: false,
  });
  assert.equal(site.liked(), true);
  for (const action of ['toggle', 'next', 'previous', 'like']) assert.ok(site.buttons[action].includes(NEW));
});
