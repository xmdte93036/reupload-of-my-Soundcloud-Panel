{
  const BAR = 'ytmusic-player-bar';
  const LIKES = `${BAR} #like-button-renderer`;
  const q = (selector) => document.querySelector(selector);

  linkSite({
    read() {
      const byline = (q(`${BAR} .byline`)?.textContent ?? '').trim();
      // During an ad there is no title, and the line below says so.
      const song = q(`${BAR} .title`)?.textContent.trim() || byline;
      if (!song) return null;
      const cover = q(`${BAR} img.image, ${BAR} .thumbnail-image-wrapper img`)?.getAttribute('src');
      return {
        song,
        // "Artist • Album • Year", or "Artist • 1M views • ..." for videos.
        artist: song === byline ? '' : byline.split('•')[0].trim(),
        // The bar loads a 60 px cover; the size is the end of its address.
        albumArt: cover?.replace(/=w\d+-h\d+.*$/, '=w544-h544-l90-rj') || null,
        isPlaying: q('video')?.paused === false,
      };
    },
    liked: () => q(LIKES)?.getAttribute('like-status') === 'LIKE',
    buttons: {
      toggle: `${BAR} #play-pause-button`,
      next: `${BAR} .next-button`,
      previous: `${BAR} .previous-button`,
      like: `${LIKES} .like button, ${LIKES} button.like, ${LIKES} tp-yt-paper-icon-button.like`,
    },
  });
}
