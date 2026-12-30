// Colours for the "cover" theme. The same rules as blood/theme.blood.

/** The colour that stands out most in RGBA pixels, at full brightness, as [r, g, b] from 0 to 1. */
function leadColor(px) {
  // The average of a cover is nearly always mud, so the strongest of twelve hues wins.
  const sums = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
  for (let i = 0; i + 3 < px.length; i += 4) {
    const [r, g, b] = [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255];
    const hi = Math.max(r, g, b);
    const d = hi - Math.min(r, g, b);
    if (!d) continue;
    const hue = hi === r ? 6 + (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d;
    // Half a step over, so that red sits inside one bin instead of on the seam.
    const sum = sums[Math.floor(hue * 2 + 0.5) % 12];
    const weight = d * hi;
    [r, g, b, 1].forEach((v, k) => (sum[k] += v * weight));
  }
  const total = sums.reduce((all, s) => all + s[3], 0);
  if (total <= (px.length / 4) * 0.01) return [0.78, 0.8, 0.84]; // black and white covers
  const best = sums.reduce((a, b) => (b[3] > a[3] ? b : a));
  const hi = Math.max(best[0], best[1], best[2]);
  return best.slice(0, 3).map((v) => v / hi);
}

/** CSS variables for the look around `c`. Always dark, so white text stays readable. */
function coverTheme(c) {
  const mix = (to, t, alpha) =>
    `rgba(${c.map((v) => Math.round((v + (to - v) * t) * 255)).join(', ')}, ${alpha})`;
  return {
    '--card-bg': `radial-gradient(ellipse 115% 90% at 16% -8%, ${mix(0, 0, 0.2)}, ${mix(0, 0, 0)} 56%), linear-gradient(160deg, ${mix(0, 0.74, 0.96)}, ${mix(0, 0.9, 0.97)})`,
    '--card-border': mix(1, 0.3, 0.18),
    '--accent-rim-soft': mix(0, 0, 0.2),
    '--inner-gloss': mix(1, 0.6, 0.1),
    '--bar-a': mix(1, 0.75, 0.95),
    '--bar-b': mix(1, 0.1, 0.62),
    '--bar-c': mix(1, 0.75, 0.18),
    '--album-glow': `0 6px 22px rgba(0, 0, 0, 0.5), 0 0 0 1px ${mix(0, 0, 0.14)}, inset 0 1px 1px ${mix(1, 0.6, 0.12)}`,
  };
}

module.exports = { leadColor, coverTheme };
