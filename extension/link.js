// Shared by every site: reports the track and runs the player's commands.
// site.read() returns { song, artist, albumArt, isPlaying }, or null when nothing is loaded.
// site.buttons are selectors for toggle, next, previous and like; site.liked() is true when saved.
function linkSite(site) {
  const POLL_MS = 500;
  // Chrome stops a silent background worker after 30 seconds, which would drop the connection.
  const REPEAT_MS = 20000;
  let port;
  let sent = '';
  let sentAt = 0;

  function report() {
    const track = site.read();
    if (!track) return;
    track.isLiked = site.liked();
    const key = JSON.stringify(track);
    if (key === sent && Date.now() - sentAt < REPEAT_MS) return;
    port.postMessage(track);
    sent = key;
    sentAt = Date.now();
  }

  function run(action) {
    if (action === 'report') {
      sent = '';
      report();
      return;
    }
    if (action === 'play' || action === 'pause') {
      if (site.read()?.isPlaying === (action === 'play')) return;
      action = 'toggle';
    }
    if (action === 'like' && site.liked()) return; // a second click would remove it
    if (!Object.hasOwn(site.buttons, action)) return;
    document.querySelector(site.buttons[action])?.click();
    setTimeout(report, 150);
  }

  function open() {
    port = chrome.runtime.connect();
    port.onMessage.addListener((message) => run(message.action));
    port.onDisconnect.addListener(() => {
      sent = '';
      try {
        open();
      } catch {
        observer.disconnect();
        clearInterval(timer); // the extension was updated or removed; a page reload starts the new one
      }
    });
  }

  // Reports a change at once, also in a hidden tab, where browsers slow timers down. The timer
  // catches what this does not see, such as a video that pauses.
  const observer = new MutationObserver(report);
  const timer = setInterval(report, POLL_MS);
  open();
  observer.observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributeFilter: ['class', 'title', 'src', 'aria-label', 'aria-checked', 'aria-pressed', 'like-status'],
  });
}
