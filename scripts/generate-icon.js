'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Generates a crisp 256x256 SURYA CODE brand icon (PNG + multi-frame ICO wrapper)
// with zero external image dependencies.

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function createIconPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const radius = size * 0.22;

  function insideRoundedRect(x, y, margin, r) {
    const left = margin;
    const right = size - 1 - margin;
    const top = margin;
    const bottom = size - 1 - margin;
    if (x < left || x > right || y < top || y > bottom) return false;
    const dx = Math.max(left + r - x, 0, x - (right - r));
    const dy = Math.max(top + r - y, 0, y - (bottom - r));
    return dx * dx + dy * dy <= r * r;
  }

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const inBg = insideRoundedRect(x, y, size * 0.04, radius);
      if (!inBg) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Deep indigo to royal blue gradient
      const t = (x + y) / (2 * size);
      let r = Math.round(15 + t * 24);
      let g = Math.round(40 + t * 72);
      let b = Math.round(92 + t * 128);

      // Subtle inner glow
      const distC = Math.hypot(x - cx * 0.8, y - cy * 0.7) / size;
      if (distC < 0.45) {
        const boost = Math.round((0.45 - distC) * 40);
        r = Math.min(255, r + boost);
        g = Math.min(255, g + boost);
        b = Math.min(255, b + boost);
      }

      // Crisp geometric sun/fingerprint-inspired concentric arcs + clock checkmark
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy) / size;
      const angle = Math.atan2(dy, dx);

      const ring1 = Math.abs(d - 0.30) < 0.022 && (angle < 2.2 || angle > 2.8);
      const ring2 = Math.abs(d - 0.22) < 0.020 && Math.abs(angle - 0.3) > 0.45;
      const ring3 = Math.abs(d - 0.14) < 0.020 && Math.abs(angle + 1.8) > 0.5;
      const centerDot = d < 0.055;

      // Accent gold check arc
      const isAccent = centerDot;
      const isRing = ring1 || ring2 || ring3;

      if (isAccent) {
        r = 250;
        g = 190;
        b = 58;
      } else if (isRing) {
        r = 232;
        g = 244;
        b = 255;
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function wrapPngAsIco(pngBuffers, sizes) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (let i = 0; i < count; i++) {
    const size = sizes[i];
    const buf = pngBuffers[i];
    const entry = Buffer.alloc(16);
    entry[0] = size === 256 ? 0 : size;
    entry[1] = size === 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += buf.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffers]);
}

const buildDir = path.resolve(__dirname, '..', 'build');
fs.mkdirSync(buildDir, { recursive: true });

const sizes = [16, 32, 48, 64, 128, 256];
const pngs = sizes.map((s) => createIconPng(s));

fs.writeFileSync(path.join(buildDir, 'icon.png'), pngs[pngs.length - 1]);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), wrapPngAsIco(pngs, sizes));
console.log('[generate-icon] Created build/icon.png and build/icon.ico');
