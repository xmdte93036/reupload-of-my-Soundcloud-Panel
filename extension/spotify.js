{
  const BAR = '[data-testid="now-playing-widget"]';
  const TOGGLE = '[data-testid="control-button-playpause"]';
  const q = (selector) => document.querySelector(selector);

  function isPlaying() {
    const state = navigator.mediaSession?.playbackState;
    if (state && state !== 'none') return state === 'playing';
    // shortcut: reads the English button label, use another sign if Spotify stops setting the state above.
    return /pause/i.test(q(TOGGLE)?.getAttribute('aria-label') ?? '');
  }

  linkSite({
    read() {
      const song = q(`${BAR} [data-testid="context-item-info-title"]`)?.textContent.trim();
      if (!song) return null;
      const artists = [...document.querySelectorAll(`${BAR} [data-testid="context-item-info-artist"]`)];
      const cover = q(`${BAR} [data-testid="cover-art-image"], ${BAR} img`)?.src;
      return {
        song,
        artist: artists.map((el) => el.textContent.trim()).join(', '),
        // The bar loads a 64 px cover; the same address with this code is the 300 px one.
        albumArt: cover?.replace('ab67616d00004851', 'ab67616d00001e02') ?? null,
        isPlaying: isPlaying(),
      };
    },
    liked: () => q(`${BAR} button[aria-checked]`)?.getAttribute('aria-checked') === 'true',
    buttons: {
      toggle: TOGGLE,
      next: '[data-testid="control-button-skip-forward"]',
      previous: '[data-testid="control-button-skip-back"]',
      like: `${BAR} button[aria-checked], ${BAR} [data-testid="add-button"]`,
    },
  });
}
