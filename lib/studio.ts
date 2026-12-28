import type { BarberDetail, MyBarber } from "./barbers";
import { dollars } from "./format";
import { t } from "./i18n";
import { draw as paint, type Design as Sketch, type StudioContext } from "./studio-draw";
import { shopOf as draftShop, type Side } from "./studio-model";
import { studioPdf } from "./studio-pdf";

export * from "./studio-model";
export type Design = Omit<Sketch, "photo"> & { photo: HTMLImageElement | null };
export const draw = (canvas: CanvasRenderingContext2D, side: Side, design: Design) => paint(canvas as StudioContext, side, design);
export const shopOf = (barber: MyBarber | BarberDetail, person: { name: string; username: string | null }, instagram: string, site: string) =>
  draftShop(barber, person, instagram, site, dollars);

/** One side as a finished picture. */
export function picture(side: Side, d: Design): HTMLCanvasElement {
  const el = document.createElement("canvas"); el.width = side.w; el.height = side.h;
  draw(el.getContext("2d")!, side, d); return el;
}
/** Ten cards on a letter page, with marks to cut along. */
export function tenUp(card: HTMLCanvasElement): HTMLCanvasElement {
  const el = document.createElement("canvas"); el.width = 2550; el.height = 3300;
  const c = el.getContext("2d")!; c.fillStyle = "#FFFFFF"; c.fillRect(0, 0, 2550, 3300);
  const x0 = 225, y0 = 150; c.fillStyle = "#9A9A9A";
  for (let i = 0; i <= 2; i++) for (const y of [y0 - 80, y0 + 3000 + 20]) c.fillRect(x0 + i * 1050 - 1, y, 2, 60);
  for (let j = 0; j <= 5; j++) for (const x of [x0 - 80, x0 + 2100 + 20]) c.fillRect(x, y0 + j * 600 - 1, 60, 2);
  for (let j = 0; j < 5; j++) for (let i = 0; i < 2; i++) c.drawImage(card, x0 + i * 1050, y0 + j * 600);
  return el;
}
export const fileOf = (el: HTMLCanvasElement, type: "image/png" | "image/jpeg") => new Promise<Blob>((ok, no) => el.toBlob((b) => (b ? ok(b) : no(new Error(t("We couldn't make the file. Try again.")))), type, 0.94));

/** A PDF with one picture a page, at its real size on paper. */
export async function pdfOf(pages: { el: HTMLCanvasElement; dpi: number }[]): Promise<Blob> {
  const photos = await Promise.all(pages.map(async ({ el, dpi }) => ({
    w: el.width, h: el.height, dpi, jpeg: new Uint8Array(await (await fileOf(el, "image/jpeg")).arrayBuffer()),
  })));
  return new Blob([studioPdf(photos)], { type: "application/pdf" });
}
