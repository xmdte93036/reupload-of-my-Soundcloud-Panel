// Connects Spotify desktop to the mini player. Runs when Spotify starts.
// Uses Platform.PlayerAPI: Spicetify.Player can stay empty for many seconds after Spotify opens.
(() => {
  if (globalThis.__soundcloudMiniPlayerSetSavePlaylist) return;

  const PLAYER = 'ws://127.0.0.1:8765';
  const RETRY_MS = 3000;
  const SAVE_KEY = 'soundcloud-mini-player:save-playlist';

  let ws = null;
  let sent = '';
  let saved = ''; // the track saved last, which may be in a playlist only
  let save = { savePlaylistUri: '', savePlaylistName: '' };
  // True when a playlist was picked while the mini player was closed.
  let unsent = false;

  try {
    ({ unsent = false, ...save } = { ...save, ...JSON.parse(localStorage.getItem(SAVE_KEY)) });
  } catch {
    /* unreadable: start from Liked Songs */
  }

  // The Mini Player page (index.js) reads this.
  const state = { wsUrl: PLAYER, connected: false, track: null, savePlaylist: save };
  globalThis.__soundcloudMiniPlayerBridge = state;

  const isOpen = () => ws?.readyState === WebSocket.OPEN;
  const send = (message) => isOpen() && ws.send(JSON.stringify(message));

  function setSave(uri, name) {
    save = { savePlaylistUri: String(uri || ''), savePlaylistName: String(name || '') };
    state.savePlaylist = save;
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...save, unsent }));
  }

  globalThis.__soundcloudMiniPlayerSetSavePlaylist = (uri, name) => {
    unsent = !isOpen();
    setSave(uri, name);
    send({ type: 'spotify-config', ...save });
  };

  function readTrack(player) {
    const { item, isPaused } = player.getState() ?? {};
    if (!item) return null;
    const meta = item.metadata ?? {};
    const image = meta.image_xlarge_url || meta.image_url || item.images?.at(-1)?.url || '';
    return {
      song: item.name || meta.title || '',
      artist: item.artists?.map((a) => a.name).join(', ') || meta.artist_name || '',
      albumArt: image.startsWith('spotify:image:')
        ? `https://i.scdn.co/image/${image.slice('spotify:image:'.length)}`
        : image.startsWith('https:') ? image : null,
      isPlaying: !isPaused,
      isLiked: meta['collection.in_collection'] === 'true' || item.uri === saved,
    };
  }

  function report(player) {
    const track = readTrack(player);
    state.track = track;
    const key = JSON.stringify(track);
    if (track && key !== sent && isOpen()) {
      send(track);
      sent = key;
    }
  }

  async function saveTrack(player, command) {
    const uri = player.getState()?.item?.uri;
    const say = Spicetify.showNotification;
    if (!uri) return say('No track is playing', true);
    const { PlaylistAPI, LibraryAPI } = Spicetify.Platform;
    const playlist = command.savePlaylistUri || save.savePlaylistUri;
    let missed = '';
    if (playlist) {
      const name = command.savePlaylistName || save.savePlaylistName || 'playlist';
      try {
        await PlaylistAPI.add(playlist, [uri], { after: 'end' });
        saved = uri;
        report(player);
        return say(`Added to ${name}`);
      } catch (error) {
        // Keep the choice: being offline for a moment fails here too.
        console.error('[Mini Player] could not add to playlist', error);
        missed = `Could not add to ${name}. `;
      }
    }
    try {
      await LibraryAPI.add({ uris: [uri] });
      saved = uri;
      report(player);
      say(`${missed}Saved to Liked Songs`, !!missed);
    } catch (error) {
      console.error('[Mini Player] could not save', error);
      say('Could not save the track', true);
    }
  }

  function run(player, message) {
    const playing = player.getState()?.isPaused === false;
    switch (message.type === 'spotify-config' ? 'config' : message.action) {
      case 'config': return setSave(message.savePlaylistUri, message.savePlaylistName);
      case 'play': return player.resume();
      case 'pause': return player.pause();
      case 'toggle': return playing ? player.pause() : player.resume();
      case 'next': return player.skipToNext();
      case 'previous': return player.skipToPrevious();
      case 'like': return saveTrack(player, message);
    }
  }

  function connect(player) {
    ws = new WebSocket(PLAYER);
    ws.onopen = () => {
      state.connected = true;
      sent = '';
      if (unsent) {
        unsent = false;
        setSave(save.savePlaylistUri, save.savePlaylistName);
        send({ type: 'spotify-config', ...save });
      } else {
        send({ type: 'request-spotify-config' });
      }
      report(player);
    };
    ws.onmessage = async (event) => {
      try {
        await run(player, JSON.parse(event.data));
      } catch (error) {
        console.error('[Mini Player] command failed', error);
      }
    };
    ws.onclose = () => {
      state.connected = false;
      setTimeout(connect, RETRY_MS, player);
    };
  }

  (function start() {
    const player = globalThis.Spicetify?.Platform?.PlayerAPI;
    if (!player?.getState || !Spicetify.showNotification) return setTimeout(start, 250);
    player.getEvents().addListener('update', () => report(player));
    connect(player);
  })();
})();
