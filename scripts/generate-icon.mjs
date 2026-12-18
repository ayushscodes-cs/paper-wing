import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZE = 256;
const pixels = new Uint8Array(SIZE * SIZE * 4);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

// Render 256x256 stylized twilight dusk + folded origami glider icon with 2x2 supersampling
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    let rAcc = 0, gAcc = 0, bAcc = 0, aAcc = 0;
    for (let sy = 0; sy < 2; sy++) {
      for (let sx = 0; sx < 2; sx++) {
        const px = x + (sx + 0.5) * 0.5;
        const py = y + (sy + 0.5) * 0.5;
        const u = px / SIZE;
        const v = py / SIZE;

        // Rounded squircle mask (radius 48px)
        const rad = 48;
        const dx = Math.max(0, Math.abs(px - SIZE / 2) - (SIZE / 2 - rad));
        const dy = Math.max(0, Math.abs(py - SIZE / 2) - (SIZE / 2 - rad));
        const cornerDist = Math.hypot(dx, dy);
        if (cornerDist > rad) continue;
        const edgeAlpha = clamp((rad - cornerDist) * 1.4, 0, 1);

        // 1. Twilight sky gradient (deep indigo -> dusk plum -> warm amber horizon)
        let r, g, b;
        if (v < 0.52) {
          const t = v / 0.52;
          r = mix(20, 84, t);
          g = mix(24, 50, t);
          b = mix(52, 86, t);
        } else {
          const t = (v - 0.52) / 0.48;
          r = mix(84, 232, t);
          g = mix(50, 146, t);
          b = mix(86, 84, t);
        }

        // 2. Warm glowing dusk sun
        const sunDist = Math.hypot(u - 0.5, v - 0.52);
        const halo = Math.exp(-sunDist * 5.2) * 0.55;
        r = clamp(r + 255 * halo, 0, 255);
        g = clamp(g + 210 * halo, 0, 255);
        b = clamp(b + 135 * halo, 0, 255);
        if (sunDist < 0.145) {
          const st = clamp((0.145 - sunDist) * 35, 0, 1);
          r = mix(r, 255, st);
          g = mix(g, 245, st);
          b = mix(b, 220, st);
        }

        // 3. Left & right canyon ridge silhouettes
        const leftRidgeY = 0.56 + u * 0.55;
        const rightRidgeY = 0.56 + (1 - u) * 0.55;
        if (v > leftRidgeY && u < 0.48) {
          r = 38; g = 25; b = 44;
        }
        if (v > rightRidgeY && u > 0.52) {
          r = 32; g = 21; b = 38;
        }

        // 4. Crisp 3-facet folded origami glider gliding upward-right
        // Tip: (0.82, 0.25), TailLeft: (0.16, 0.49), CenterFold: (0.43, 0.56), BottomWing: (0.56, 0.78)
        if (pointInTriangle(u, v, 0.82, 0.25, 0.16, 0.49, 0.43, 0.56)) {
          // Bright ivory upper wing
          r = 254; g = 247; b = 235;
        } else if (pointInTriangle(u, v, 0.82, 0.25, 0.43, 0.56, 0.56, 0.78)) {
          // Warm champagne-amber lower wing
          r = 230; g = 184; b = 106;
        } else if (pointInTriangle(u, v, 0.43, 0.56, 0.39, 0.72, 0.50, 0.67)) {
          // Subtle shaded ventral keel
          r = 196; g = 148; b = 82;
        }

        rAcc += r * edgeAlpha;
        gAcc += g * edgeAlpha;
        bAcc += b * edgeAlpha;
        aAcc += edgeAlpha;
      }
    }

    const idx = (y * SIZE + x) * 4;
    if (aAcc > 0) {
      pixels[idx] = Math.round(rAcc / aAcc);
      pixels[idx + 1] = Math.round(gAcc / aAcc);
      pixels[idx + 2] = Math.round(bAcc / aAcc);
      pixels[idx + 3] = Math.round((aAcc / 4) * 255);
    }
  }
}

// CRC32 for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

// Build valid RGBA PNG
const rawRows = Buffer.alloc(SIZE * (1 + SIZE * 4));
for (let y = 0; y < SIZE; y++) {
  const rowStart = y * (1 + SIZE * 4);
  rawRows[rowStart] = 0; // filter: None
  Buffer.from(pixels.buffer, y * SIZE * 4, SIZE * 4).copy(rawRows, rowStart + 1);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const pngBuf = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  pngChunk('IHDR', ihdr),
  pngChunk('IDAT', zlib.deflateSync(rawRows, { level: 9 })),
  pngChunk('IEND', Buffer.alloc(0)),
]);

// Wrap 256x256 PNG inside a standard Windows ICO container
const icoHeader = Buffer.alloc(22);
icoHeader.writeUInt16LE(0, 0); // reserved
icoHeader.writeUInt16LE(1, 2); // type = icon
icoHeader.writeUInt16LE(1, 4); // count = 1
icoHeader[6] = 0; // 0 means 256px width
icoHeader[7] = 0; // 0 means 256px height
icoHeader[8] = 0; // color palette
icoHeader[9] = 0; // reserved
icoHeader.writeUInt16LE(1, 10); // color planes
icoHeader.writeUInt16LE(32, 12); // bpp
icoHeader.writeUInt32LE(pngBuf.length, 14); // image size
icoHeader.writeUInt32LE(22, 18); // offset
const icoBuf = Buffer.concat([icoHeader, pngBuf]);

const outDir = path.resolve(process.cwd(), 'build');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon.png'), pngBuf);
fs.writeFileSync(path.join(outDir, 'icon.ico'), icoBuf);
console.log('[generate-icon] Created build/icon.png and build/icon.ico (256x256)');
