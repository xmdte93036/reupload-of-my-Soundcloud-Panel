// Carries messages between music tabs and the desktop player. The sockets live here, not in the
// tabs, because browsers hide a page's origin (Firefox) or may block its local connections (Chrome).
const PLAYER = 'ws://127.0.0.1:8765';
const RETRY_MS = 3000;

// One socket per tab, so the player can tell which tab is playing.
const sockets = new Map();

function connect(port) {
  if (!sockets.has(port)) return; // the tab closed while we waited
  const ws = new WebSocket(PLAYER);
  sockets.set(port, ws);
  ws.onopen = () => {
    if (sockets.get(port) === ws) port.postMessage({ action: 'report' });
  };
  ws.onmessage = (event) => {
    if (sockets.get(port) !== ws) return;
    const message = JSON.parse(event.data);
    if (message.action === 'show') show(port.sender.tab.id);
    else port.postMessage(message);
  };
  ws.onclose = () => setTimeout(connect, RETRY_MS, port);
}

// A page cannot bring its own tab forward, so this happens here.
function show(tabId) {
  chrome.tabs.update(tabId, { active: true }, (tab) => {
    if (tab) chrome.windows.update(tab.windowId, { focused: true });
  });
}

const isOpen = (ws) => ws.readyState === WebSocket.OPEN;

chrome.runtime.onConnect.addListener((port) => {
  sockets.set(port, null);
  port.onMessage.addListener((track) => {
    const ws = sockets.get(port);
    if (isOpen(ws)) ws.send(JSON.stringify(track));
  });
  port.onDisconnect.addListener(() => {
    const ws = sockets.get(port);
    sockets.delete(port);
    ws.close();
  });
  connect(port);
});

// The popup asks for the state.
chrome.runtime.onMessage.addListener((_request, _sender, reply) => {
  reply({ tabs: sockets.size, connected: [...sockets.values()].some(isOpen) });
});
