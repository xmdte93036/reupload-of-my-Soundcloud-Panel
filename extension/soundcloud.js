{
  const q = (selector) => document.querySelector(selector);
  const label = (el) => (el?.title || el?.textContent || '').trim();

  linkSite({
    read() {
      // Only the player bar: the rest of the page shows tracks that are not playing.
      const song = label(q('.playbackSoundBadge__titleLink'));
      if (!song) return null;
      const cover = q('.playbackSoundBadge__avatar span.sc-artwork')?.style.backgroundImage;
      const url = cover?.match(/url\("?(https:[^")]+)/)?.[1];
      return {
        song,
        artist: label(q('.playbackSoundBadge__lightLink')),
        albumArt: url?.replace(/-(t\d+x\d+|large|small)(\.\w+)$/, '-t500x500$2') ?? null,
        isPlaying: !!q('.playControl.playing'),
      };
    },
    liked: () => !!q('.playbackSoundBadge__like.sc-button-selected'),
    buttons: {
      toggle: '.playControl',
      next: '.skipControl__next',
      previous: '.skipControl__previous',
      like: '.playbackSoundBadge__like',
    },
  });
}
