// The local WebSocket server the browser extension and Spicetify talk to.
const WebSocket = require('ws');

const PORT = Number(process.env.SOUNDCLOUD_MINI_PLAYER_WS_PORT || 8765);
const RETRY_MS = 3000;
const PAGES = ['https://soundcloud.com', 'https://open.spotify.com', 'https://xpui.app.spotify.com'];

/** Pages and extensions that may drive the player. Without this check any web page could. */
function isTrusted(origin) {
  return !origin || PAGES.includes(origin) || /^(chrome|moz)-extension:\/\//.test(origin);
}

/**
 * onMessage(message, client), onClose(client), onListening(isListening).
 * client.trusted is false for a page whose origin the browser hid ("null", sent by version 3.3 of
 * the Firefox add-on): it may report tracks, but not see or change where songs are saved.
 */
function startBridge({ onMessage, onClose, onListening }) {
  const wss = new WebSocket.Server({
    port: PORT,
    host: '127.0.0.1',
    maxPayload: 1024 * 1024,
    verifyClient: ({ origin }) => isTrusted(origin) || origin === 'null',
  });
  wss.on('listening', () => onListening(true));
  wss.on('error', (error) => {
    // Usually another copy of the player has the port; it may go away.
    console.error('Bridge:', error.message);
    onListening(false);
    setTimeout(startBridge, RETRY_MS, { onMessage, onClose, onListening });
  });
  wss.on('connection', (client, request) => {
    client.trusted = isTrusted(request.headers.origin);
    client.on('message', (raw) => {
      let message;
      try {
        message = JSON.parse(raw);
      } catch {
        return;
      }
      if (message && typeof message === 'object') onMessage(message, client);
    });
    client.on('error', (error) => console.warn('Bridge client:', error.message));
    client.on('close', () => onClose(client));
  });
}

module.exports = { startBridge, isTrusted };
