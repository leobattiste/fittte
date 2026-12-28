/** Barber-card photo layout in fractions of the card's inner width. Shared with the phone app. */
export const PHOTO_PREVIEW_LIMIT = 4;
export const PHOTO_HEIGHT = 0.35;

export function photoFan(count: number) {
  if (count <= 1) {
    return { height: PHOTO_HEIGHT, photos: [{ left: 0, top: 0, width: 1, rotation: 0 }] };
  }

  // Slight overlap leaves most of every cut visible. Account for the rotated
  // corners so the photos reach the padding line without crossing it.
  const width = 1 / count + 0.035;
  const halfWidth = (width * Math.cos(Math.PI / 36) + PHOTO_HEIGHT * Math.sin(Math.PI / 36)) / 2;
  const tiles = Array.from({ length: count }, (_, index) => {
    const fraction = index / (count - 1);
    const tilt = fraction * 2 - 1;
    const rotation = tilt * 5;
    const angle = Math.abs(rotation) * Math.PI / 180;
    const halfHeight = (PHOTO_HEIGHT * Math.cos(angle) + width * Math.sin(angle)) / 2;
    const centerY = 0.016 * Math.abs(tilt);
    const left = halfWidth + fraction * (1 - 2 * halfWidth) - width / 2;
    return { left, width, rotation, centerY, halfHeight };
  });
  const top = Math.min(...tiles.map((tile) => tile.centerY - tile.halfHeight));
  const bottom = Math.max(...tiles.map((tile) => tile.centerY + tile.halfHeight));
  return {
    height: bottom - top,
    photos: tiles.map(({ left, width, rotation, centerY }) => ({
      left, width, rotation, top: centerY - PHOTO_HEIGHT / 2 - top,
    })),
  };
}
