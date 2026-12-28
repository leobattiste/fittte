/** Barber-card photo layout in fractions of the card's inner width. Shared by both apps. */
export const PHOTO_PREVIEW_LIMIT = 4;
export const PHOTO_HEIGHT = 0.35;

export function photoFan(count: number) {
  if (count < 2) return count ? [{ left: 0, width: 1 }] : [];

  // A slight overlap keeps the edges at the card padding and most of each cut visible.
  const width = 1 / count + 0.035;
  const step = (1 - width) / (count - 1);
  return Array.from({ length: count }, (_, index) => ({ left: index * step, width }));
}
