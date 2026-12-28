interface PrintPhoto { w: number; h: number; dpi: number; jpeg: Uint8Array }

/** A print-size PDF. For 10-up files each card uses the same image resource, with trim marks on US Letter. */
export function studioPdf(pages: PrintPhoto[], tenUp = false): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [], offsets: number[] = [];
  let size = 0;
  const put = (value: string | Uint8Array) => {
    const bytes = typeof value === "string" ? Uint8Array.from(value, (char) => char.charCodeAt(0)) : value;
    parts.push(bytes);
    size += bytes.length;
  };
  const object = (n: number, body: string, data?: string | Uint8Array) => {
    offsets[n] = size;
    put(`${n} 0 obj\n${body}\n`);
    if (data) { put("stream\n"); put(data); put("\nendstream\n"); }
    put("endobj\n");
  };
  put("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);
  pages.forEach(({ w, h, dpi, jpeg }, i) => {
    const n = 3 + i * 3, width = Number((w * 72 / dpi).toFixed(2)), height = Number((h * 72 / dpi).toFixed(2));
    const pageW = tenUp ? 612 : width, pageH = tenUp ? 792 : height;
    const image = (x: number, y: number) => `q ${width} 0 0 ${height} ${x} ${y} cm /P Do Q`;
    let drawing = image(0, 0);
    if (tenUp) {
      const left = (pageW - width * 2) / 2, lower = (pageH - height * 5) / 2;
      const top = lower + height * 5, right = left + width * 2;
      const content = ["0.6 G 0.5 w"];
      for (let row = 0; row < 5; row++) for (let column = 0; column < 2; column++) content.push(image(left + column * width, lower + row * height));
      for (let row = 0; row <= 5; row++) {
        const y = lower + row * height;
        content.push(`${left - 19} ${y} m ${left - 5} ${y} l S ${right + 5} ${y} m ${right + 19} ${y} l S`);
      }
      for (let column = 0; column <= 2; column++) {
        const x = left + column * width;
        content.push(`${x} ${top + 5} m ${x} ${top + 19} l S ${x} ${lower - 19} m ${x} ${lower - 5} l S`);
      }
      drawing = content.join("\n");
    }
    object(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /P ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    object(n + 1, `<< /Length ${drawing.length} >>`, drawing);
    object(n + 2, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  });
  const start = size, count = offsets.length;
  put(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map((position) => `${String(position).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`);
  const result = new Uint8Array(size);
  let at = 0;
  for (const bytes of parts) { result.set(bytes, at); at += bytes.length; }
  return result;
}
