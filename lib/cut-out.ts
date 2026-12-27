/** Finds the person in a photo and puts something else behind them, in the browser: the photo isn't sent anywhere. The iPhone app does the same with Apple's Vision. */
export const BACKDROPS = [["white", "White", "#FFFFFF"], ["gray", "Gray", "#DADADC"], ["black", "Black", "#111111"], ["blur", "Blurred", ""]] as const;
export type Backdrop = (typeof BACKDROPS)[number][0];

interface Segmenter { setOptions(o: { modelSelection: number }): void; onResults(f: (r: { segmentationMask: CanvasImageSource }) => void): void; send(i: { image: HTMLCanvasElement }): Promise<void>; close(): Promise<void> }
const load = () => new Promise<new (c: { locateFile: (f: string) => string }) => Segmenter>((ok, no) => {
  const w = window as unknown as { SelfieSegmentation?: new (c: { locateFile: (f: string) => string }) => Segmenter };
  if (w.SelfieSegmentation) return ok(w.SelfieSegmentation);
  const s = Object.assign(document.createElement("script"), { src: "/vision/selfie_segmentation.js", crossOrigin: "anonymous" });
  s.onload = () => (w.SelfieSegmentation ? ok(w.SelfieSegmentation) : no(new Error("vision"))); s.onerror = () => { s.remove(); no(new Error("vision")); };
  document.head.append(s);
});
const canvas = (w: number, h: number) => { const el = document.createElement("canvas"); el.width = w; el.height = h; return el; };

export interface CutOut { photo: HTMLCanvasElement; /** The person's shape: opaque where they are. */ shape: HTMLCanvasElement }
/** Null when nobody is in the photo. */
export async function cutOut(url: string): Promise<CutOut | null> {
  const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = () => no(new Error("photo")); i.src = `${url}${url.includes("?") ? "&" : "?"}studio=1`; });
  const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
  const photo = canvas(w, h); photo.getContext("2d")!.drawImage(img, 0, 0, w, h);
  const Segment = await load(), seg = new Segment({ locateFile: (f) => `/vision/${f}` });
  try {
    seg.setOptions({ modelSelection: 0 });
    const small = canvas(256, 256);
    await new Promise<void>((ok, no) => { seg.onResults((r) => { small.getContext("2d")!.drawImage(r.segmentationMask, 0, 0, 256, 256); ok(); }); seg.send({ image: photo }).catch(no); });
    // The finder answers with a small soft shape. Its edge is made firmer, then grown to the photo's size with a little softness.
    const c = small.getContext("2d")!, d = c.getImageData(0, 0, 256, 256), solid = d.data.some((_, i) => i % 4 === 3 && d.data[i] < 250);
    let on = 0;
    for (let i = 0; i < d.data.length; i += 4) { const v = (solid ? d.data[i + 3] : d.data[i]) / 255, a = Math.min(1, Math.max(0, (v - 0.35) / 0.4)), s = a * a * (3 - 2 * a); if (s > 0.5) on++; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; d.data[i + 3] = Math.round(s * 255); }
    if (on < 65536 * 0.02) return null;
    c.putImageData(d, 0, 0);
    const shape = canvas(w, h), x = shape.getContext("2d")!; x.imageSmoothingQuality = "high"; x.filter = `blur(${Math.max(1, Math.round(w / 700))}px)`; x.drawImage(small, 0, 0, w, h);
    return { photo, shape };
  } finally { void seg.close().catch(() => {}); }
}
/** The person on a new background, on a canvas of the photo's size. */
export function place({ photo, shape }: CutOut, on: Backdrop): HTMLCanvasElement {
  const { width: w, height: h } = photo, person = canvas(w, h), p = person.getContext("2d")!;
  p.drawImage(photo, 0, 0); p.globalCompositeOperation = "destination-in"; p.drawImage(shape, 0, 0);
  const out = canvas(w, h), c = out.getContext("2d")!;
  if (on === "blur") { const r = Math.round(w / 45); c.filter = `blur(${r}px)`; c.drawImage(photo, -r * 2, -r * 2, w + r * 4, h + r * 4); c.filter = "none"; }
  else { c.fillStyle = BACKDROPS.find(([k]) => k === on)![2]; c.fillRect(0, 0, w, h); }
  c.drawImage(person, 0, 0);
  return out;
}
