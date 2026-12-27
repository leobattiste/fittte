import qrcode from "qrcode-generator";

/** A QR code as rows of dark and light squares. `level` is how much of it can be covered or worn and still scan: "H" leaves room for a logo. */
export function qrSquares(text: string, level: "M" | "Q" | "H" = "M"): boolean[][] {
  const q = qrcode(0, level); q.addData(unescape(encodeURIComponent(text)), "Byte"); q.make();
  return Array.from({ length: q.getModuleCount() }, (_, y) => Array.from({ length: q.getModuleCount() }, (_, x) => q.isDark(y, x)));
}
/** The dark squares as one shape for an SVG `path`, one unit per square; side by side squares are joined. */
export function qrPath(squares: boolean[][]) {
  let d = "";
  squares.forEach((row, y) => { for (let x = 0; x < row.length; x++) { if (!row[x]) continue; const from = x; while (row[x + 1]) x++; d += `M${from} ${y}h${x - from + 1}v1h-${x - from + 1}z`; } });
  return d;
}
