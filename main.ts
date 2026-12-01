// u-mfnakmal-cutest-dog-picture-showdown-8c1cf79d: Cutest Dog Picture Showdown
// make.fun entry (program/v1, Node 22).
// The program draws one square PNG of the cutest dog — a golden puppy with
// a bone and a red ball — and writes it to /output/entry.png
// (gate: whole PNG/JPEG, <=1 MiB, <=1024x1024). The picture is drawn from
// scratch with a small software rasterizer and a hand-rolled PNG encoder:
// no assets, no network, no clock, no randomness. Deterministic: the same
// bytes on every run.
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const W = 768;
const H = 768;

// ---- pixel buffer (RGBA) ----
const px = new Uint8Array(W * H * 4);

type RGBA = [number, number, number, number]; // r, g, b, alpha 0..255

function blend(i: number, c: RGBA): void {
  const a = c[3] / 255;
  if (a <= 0) return;
  if (a >= 1) {
    px[i] = c[0];
    px[i + 1] = c[1];
    px[i + 2] = c[2];
    px[i + 3] = 255;
    return;
  }
  const inv = 1 - a;
  px[i] = Math.round(c[0] * a + px[i] * inv);
  px[i + 1] = Math.round(c[1] * a + px[i + 1] * inv);
  px[i + 2] = Math.round(c[2] * a + px[i + 2] * inv);
  px[i + 3] = 255;
}

function setPx(x: number, y: number, c: RGBA): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  blend((y * W + x) * 4, c);
}

// Fill the set of pixels inside a bounding box that satisfy `inside(x, y)`.
function fillBox(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  c: RGBA,
  inside: (x: number, y: number) => boolean,
): void {
  const ax0 = Math.max(0, Math.floor(x0));
  const ay0 = Math.max(0, Math.floor(y0));
  const ax1 = Math.min(W - 1, Math.ceil(x1));
  const ay1 = Math.min(H - 1, Math.ceil(y1));
  for (let y = ay0; y <= ay1; y++) {
    for (let x = ax0; x <= ax1; x++) {
      if (inside(x + 0.5, y + 0.5)) setPx(x, y, c);
    }
  }
}

function fillRect(x0: number, y0: number, x1: number, y1: number, c: RGBA): void {
  fillBox(x0, y0, x1, y1, c, () => true);
}

function fillCircle(cx: number, cy: number, r: number, c: RGBA): void {
  fillBox(cx - r, cy - r, cx + r, cy + r, c, (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= r * r;
  });
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, c: RGBA): void {
  fillBox(cx - rx, cy - ry, cx + rx, cy + ry, c, (x, y) => {
    const dx = (x - cx) / rx;
    const dy = (y - cy) / ry;
    return dx * dx + dy * dy <= 1;
  });
}

function fillRoundedRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  c: RGBA,
): void {
  fillBox(x0, y0, x1, y1, c, (x, y) => {
    const cx = Math.min(Math.max(x, x0 + r), x1 - r);
    const cy = Math.min(Math.max(y, y0 + r), y1 - r);
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= r * r;
  });
}

// Capsule (thick line segment) from (x0,y0) to (x1,y1) with radius r.
function stroke(x0: number, y0: number, x1: number, y1: number, r: number, c: RGBA): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  const pad = r + 1;
  fillBox(
    Math.min(x0, x1) - pad,
    Math.min(y0, y1) - pad,
    Math.max(x0, x1) + pad,
    Math.max(y0, y1) + pad,
    c,
    (x, y) => {
      let t = len2 === 0 ? 0 : ((x - x0) * dx + (y - y0) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const px2 = x0 + t * dx;
      const py2 = y0 + t * dy;
      const ddx = x - px2;
      const ddy = y - py2;
      return ddx * ddx + ddy * ddy <= r * r;
    },
  );
}

// Arc stroke: points on a circle of radius r around (cx,cy), angle in degrees,
// only where angleDeg is between a0 and a1 (going clockwise, y down).
function arcStroke(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
  thick: number,
  c: RGBA,
): void {
  const pad = r + thick;
  fillBox(cx - pad, cy - pad, cx + pad, cy + pad, c, (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (Math.abs(d - r) > thick / 2) return false;
    let ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (ang < 0) ang += 360;
    return ang >= a0 && ang <= a1;
  });
}

// ---- palette ----
const SKY: RGBA = [185, 222, 242, 255];
const SUN: RGBA = [255, 210, 90, 255];
const CLOUD: RGBA = [255, 255, 255, 255];
const GRASS: RGBA = [140, 195, 115, 255];
const GRASS_DARK: RGBA = [115, 175, 95, 255];
const SHADOW: RGBA = [60, 90, 50, 40];
const GOLDEN: RGBA = [222, 168, 92, 255];
const GOLDEN_LIGHT: RGBA = [235, 188, 118, 255];
const GOLDEN_DARK: RGBA = [205, 150, 80, 255];
const BROWN: RGBA = [172, 122, 62, 255];
const CREAM: RGBA = [250, 232, 200, 255];
const INK: RGBA = [40, 30, 25, 255];
const WHITE: RGBA = [255, 255, 255, 255];
const PINK: RGBA = [255, 140, 160, 255];
const RED: RGBA = [220, 70, 70, 255];
const GOLD: RGBA = [255, 200, 80, 255];
const BONE: RGBA = [250, 246, 235, 255];

// ---- background ----
fillRect(0, 0, W, H, SKY);
// sun glow, top-right
for (let i = 5; i >= 1; i--) {
  fillCircle(672, 92, 40 + i * 30, [255, 225, 150, 26]);
}
fillCircle(672, 92, 44, SUN);
// clouds
function cloud(cx: number, cy: number, s: number): void {
  fillEllipse(cx, cy, 52 * s, 22 * s, CLOUD);
  fillEllipse(cx - 34 * s, cy + 8 * s, 30 * s, 16 * s, CLOUD);
  fillEllipse(cx + 34 * s, cy + 8 * s, 32 * s, 17 * s, CLOUD);
}
cloud(150, 120, 1);
cloud(330, 80, 0.8);
cloud(540, 170, 0.9);
// grass
fillRect(0, 620, W, H, GRASS);
stroke(90, 640, 110, 700, 3, GRASS_DARK);
stroke(700, 640, 680, 700, 3, GRASS_DARK);
stroke(200, 660, 220, 720, 3, GRASS_DARK);

// ground shadow
fillEllipse(384, 640, 215, 30, SHADOW);

// ---- tail, wagging up on the right ----
stroke(512, 480, 592, 396, 16, GOLDEN_DARK);
fillCircle(596, 390, 18, GOLDEN_DARK);

// ---- body ----
fillRoundedRect(268, 400, 500, 640, 80, GOLDEN);
// belly patch
fillRoundedRect(308, 500, 460, 636, 40, CREAM);

// ---- head ----
fillCircle(384, 292, 112, GOLDEN_LIGHT);
// floppy ears
fillEllipse(284, 318, 32, 60, BROWN);
fillEllipse(484, 318, 32, 60, BROWN);
fillEllipse(292, 330, 18, 40, [150, 102, 50, 255]);
fillEllipse(476, 330, 18, 40, [150, 102, 50, 255]);

// ---- face ----
// eyes
fillCircle(332, 272, 15, INK);
fillCircle(436, 272, 15, INK);
fillCircle(337, 266, 5, WHITE);
fillCircle(441, 266, 5, WHITE);
// snout
fillEllipse(384, 352, 62, 44, CREAM);
// nose
fillRoundedRect(360, 318, 408, 344, 10, INK);
fillCircle(370, 326, 4, [120, 120, 120, 255]);
// mouth (lower arc, 20..160 degrees)
arcStroke(384, 354, 40, 20, 160, 5, INK);
// tongue, hanging out
fillRoundedRect(368, 372, 400, 424, 12, PINK);
stroke(384, 380, 384, 414, 2, [220, 100, 120, 255]);

// ---- collar + tag ----
fillRoundedRect(300, 396, 468, 424, 12, RED);
fillCircle(384, 436, 14, GOLD);
fillCircle(384, 436, 5, [180, 130, 40, 255]);

// ---- front paws ----
fillEllipse(330, 628, 36, 18, GOLDEN_DARK);
fillEllipse(438, 628, 36, 18, GOLDEN_DARK);

// ---- bone ----
fillRect(582, 612, 640, 628, BONE);
fillCircle(582, 612, 12, BONE);
fillCircle(582, 628, 12, BONE);
fillCircle(640, 612, 12, BONE);
fillCircle(640, 628, 12, BONE);

// ---- red ball ----
fillCircle(150, 600, 30, RED);
arcStroke(150, 600, 22, 200, 340, 6, WHITE);

// ---- PNG encoder (RGBA, non-interlaced) ----
const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

const raw = Buffer.alloc(H * (1 + W * 4));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 4)] = 0; // filter: none
  Buffer.from(px.buffer, y * W * 4, W * 4).copy(raw, y * (1 + W * 4) + 1);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // color type RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

// Gate: the output must be a valid PNG within the 1 MiB cap; fail fast otherwise.
if (png.length > 1024 * 1024) {
  console.error(`entry.png is ${png.length} bytes, over the 1 MiB gate`);
  process.exit(1);
}
if (png[0] !== 0x89 || png[1] !== 0x50 || png[2] !== 0x4e || png[3] !== 0x47) {
  console.error("entry.png does not start with the PNG signature");
  process.exit(1);
}

// Self-check: the IHDR dimensions must match the canvas.
if (ihdr.readUInt32BE(0) !== W || ihdr.readUInt32BE(4) !== H) {
  console.error("IHDR dimensions do not match the canvas");
  process.exit(1);
}

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/entry.png`, png);
