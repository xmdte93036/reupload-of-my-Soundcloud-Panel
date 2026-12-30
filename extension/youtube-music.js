{
  // YouTube Music shows some people a new player bar (NEW) in place of the old one (BAR).
  const BAR = 'ytmusic-player-bar';
  const NEW = 'ytmusic-miniplayer';
  const LIKES = `${BAR} #like-button-renderer`;
  const q = (selector) => document.querySelector(selector);

  linkSite({
    read() {
      const byline = (q(`${BAR} .byline, ${NEW} .ytmusicTrackInfoByline`)?.textContent ?? '').trim();
      // During an ad there is no title, and the line below says so.
      const song = q(`${BAR} .title, ${NEW} .ytmusicTrackInfoTitle`)?.textContent.trim() || byline;
      if (!song) return null;
      const cover = q(`${BAR} img.image, ${BAR} .thumbnail-image-wrapper img, ${NEW} .ytmusicTrackInfoThumbnail`)?.getAttribute('src');
      return {
        song,
        // "Artist • Album • Year", or "Artist • 1M views • ..." for videos.
        artist: song === byline ? '' : byline.split('•')[0].trim(),
        // The bar loads a 60 px cover; the size is the end of its address.
        albumArt: cover?.replace(/=w\d+-h\d+.*$/, '=w544-h544-l90-rj') || null,
        isPlaying: q('video')?.paused === false,
      };
    },
    liked: () => q(LIKES)?.getAttribute('like-status') === 'LIKE'
      || q(`${NEW} like-button-view-model button`)?.getAttribute('aria-pressed') === 'true',
    buttons: {
      toggle: `${BAR} #play-pause-button, ${NEW} .ytmusicPlayerControlsPlayPauseButton button`,
      next: `${BAR} .next-button, ${NEW} .ytmusicPlayerControlsNextButton button`,
      previous: `${BAR} .previous-button, ${NEW} .ytmusicPlayerControlsPreviousButton button`,
      like: `${LIKES} .like button, ${LIKES} button.like, ${LIKES} tp-yt-paper-icon-button.like, ${NEW} like-button-view-model button`,
    },
  });
}
