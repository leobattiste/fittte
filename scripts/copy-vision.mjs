// The person-finder for "Change the background" (MediaPipe, Apache 2.0) is served from our own address, never someone else's.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
const from = "node_modules/@mediapipe/selfie_segmentation", to = "public/vision";
mkdirSync(to, { recursive: true });
for (const f of readdirSync(from)) if (/^selfie_segmentation/.test(f) && !/landscape/.test(f)) copyFileSync(`${from}/${f}`, `${to}/${f}`);
