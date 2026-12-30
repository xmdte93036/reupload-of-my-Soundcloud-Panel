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
  const track = { song: 'A', artist: 'B', albumArt: null, isPlaying: true };
  const port = {
    postMessage: (m) => posted.push({ ...m }),
    onMessage: { addListener: (f) => (command = f) },
    onDisconnect: { addListener() {} },
  };
  const page = vm.createContext({
    chrome: { runtime: { connect: () => port } },
    document: { querySelector: (s) => ({ click: () => clicks.push(s) }) },
    setInterval: () => 1,
    setTimeout: (f) => f(),
  });
  vm.runInContext(source('extension/link.js'), page);
  let liked = true;
  page.linkSite({ read: () => track, liked: () => liked, buttons: { toggle: 'T', next: 'N', like: 'L' } });

  command({ action: 'report' });
  command({ action: 'play' });
  command({ action: 'like' });
  command({ action: 'constructor' });
  assert.deepEqual(clicks, []);
  assert.deepEqual(posted, [track]);

  command({ action: 'pause' });
  command({ action: 'next' });
  liked = false;
  command({ action: 'like' });
  assert.deepEqual(clicks, ['T', 'N', 'L']);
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
    { song: 'Song', artist: 'X, Y', albumArt: 'https://i.scdn.co/image/abc', isPlaying: false },
  ]);

  const say = (m) => socket.onmessage({ data: JSON.stringify(m) });
  await say({ type: 'spotify-config', savePlaylistUri: 'spotify:playlist:p', savePlaylistName: 'Mine' });
  await say({ action: 'toggle' });
  await say({ action: 'like' });
  await settle();
  assert.deepEqual(calls, ['resume', 'spotify:track:1', 'Could not add to Mine. Saved to Liked Songs']);
  assert.equal(page.__soundcloudMiniPlayerBridge.savePlaylist.savePlaylistUri, 'spotify:playlist:p');
  assert.equal(sent.length, 2);
});
