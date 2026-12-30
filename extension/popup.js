const HELP = {
  on: ['Connected', 'The mini player follows this browser.'],
  waiting: ['Mini player not found', 'Start the SoundCloud Mini Player app. This connects by itself.'],
  none: ['No music tab', 'Open SoundCloud, Spotify or YouTube Music. Reload the tab if it was already open.'],
};

function refresh() {
  chrome.runtime.sendMessage('status', (state) => {
    const kind = state?.connected ? 'on' : state?.tabs ? 'waiting' : 'none';
    document.body.className = kind;
    [document.getElementById('state').textContent, document.getElementById('help').textContent] = HELP[kind];
  });
}

document.getElementById('version').textContent = `v${chrome.runtime.getManifest().version}`;
refresh();
setInterval(refresh, 1000);
