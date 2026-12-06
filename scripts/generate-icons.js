'use strict';

/**
 * Generates Windows-compatible assets/icon.ico (multi-resolution: 16, 32, 48, 64, 128, 256)
 * and assets/icon.png (512x512) using pure Node.js built-in modules (zero native dependencies).
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ASSETS_DIR = path.resolve(__dirname, '..', 'assets');

// CRC32 table for valid PNG chunks
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // Filter type 0 (None)
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIcoDib32(size, rgba) {
  // BITMAPINFOHEADER (40 bytes) + BGRA pixel array (bottom-up) + 1bpp AND mask
  const headerSize = 40;
  const pixelBytes = size * size * 4;
  const maskRowStride = Math.ceil(size / 32) * 4;
  const maskBytes = maskRowStride * size;
  const buf = Buffer.alloc(headerSize + pixelBytes + maskBytes);

  buf.writeUInt32LE(headerSize, 0); // biSize
  buf.writeInt32LE(size, 4); // biWidth
  buf.writeInt32LE(size * 2, 8); // biHeight (color + AND mask)
  buf.writeUInt16LE(1, 12); // biPlanes
  buf.writeUInt16LE(32, 14); // biBitCount
  buf.writeUInt32LE(0, 16); // biCompression (BI_RGB)
  buf.writeUInt32LE(pixelBytes + maskBytes, 20); // biSizeImage

  for (let y = 0; y < size; y += 1) {
    const srcRow = size - 1 - y; // bottom-up
    for (let x = 0; x < size; x += 1) {
      const s = (srcRow * size + x) * 4;
      const d = headerSize + (y * size + x) * 4;
      buf[d] = rgba[s + 2]; // B
      buf[d + 1] = rgba[s + 1]; // G
      buf[d + 2] = rgba[s]; // R
      buf[d + 3] = rgba[s + 3]; // A
    }
  }

  // AND mask: set bit=1 where alpha < 128
  const maskOffset = headerSize + pixelBytes;
  for (let y = 0; y < size; y += 1) {
    const srcRow = size - 1 - y;
    for (let x = 0; x < size; x += 1) {
      const alpha = rgba[(srcRow * size + x) * 4 + 3];
      if (alpha < 128) {
        const byteIdx = maskOffset + y * maskRowStride + (x >> 3);
        buf[byteIdx] |= 0x80 >> (x & 7);
      }
    }
  }

  return buf;
}

// Signed distance helper for rounded rectangle in normalized [0, 1] coordinates
function sdRoundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

function pointInSegment(px, py, ax, ay, bx, by, halfWidth) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  const cx = ax + t * vx;
  const cy = ay + t * vy;
  return Math.hypot(px - cx, py - cy) <= halfWidth;
}

// Evaluate LMS icon color at normalized coordinates (u, v) in [0, 1]
function sampleIcon(u, v) {
  // Outer rounded crimson square: center (0.5, 0.5), half-size 0.453, radius 0.1875
  const outerDist = sdRoundedRect(u, v, 0.5, 0.5, 0.453, 0.453, 0.1875);
  if (outerDist > 0.004) {
    return [0, 0, 0, 0];
  }

  // Anti-aliased edge coverage
  const edgeAlpha = outerDist < -0.004 ? 1 : Math.max(0, Math.min(1, (0.004 - outerDist) / 0.008));

  // Crimson gradient (#DC2626 -> #991B1B)
  const g = Math.max(0, Math.min(1, (u + v) * 0.5));
  let r = 220 + (153 - 220) * g;
  let gr = 38 + (27 - 38) * g;
  let b = 38 + (27 - 38) * g;

  // Subtle white inner border
  const innerBorderDist = Math.abs(sdRoundedRect(u, v, 0.5, 0.5, 0.414, 0.414, 0.152));
  if (innerBorderDist < 0.008) {
    const k = 0.24 * (1 - innerBorderDist / 0.008);
    r = r * (1 - k) + 255 * k;
    gr = gr * (1 - k) + 255 * k;
    b = b * (1 - k) + 255 * k;
  }

  // Top white ledger bar
  const topBar = sdRoundedRect(u, v, 0.5, 0.252, 0.3125, 0.029, 0.029) <= 0;
  // Bottom left translucent bar & right solid accent pill
  const botLeft = sdRoundedRect(u, v, 0.406, 0.74, 0.218, 0.0215, 0.0215) <= 0;
  const botRight = sdRoundedRect(u, v, 0.734, 0.74, 0.078, 0.0215, 0.0215) <= 0;

  // Crisp geometric "LMS" letterforms (clean stroke geometry that scales well down to 16px)
  const stroke = 0.034;
  // L: vertical (0.22, 0.38 -> 0.22, 0.62), horizontal (0.22, 0.62 -> 0.34, 0.62)
  const isL =
    pointInSegment(u, v, 0.215, 0.385, 0.215, 0.615, stroke) ||
    pointInSegment(u, v, 0.215, 0.615, 0.33, 0.615, stroke);

  // M: left stem, left diag, right diag, right stem
  const isM =
    pointInSegment(u, v, 0.40, 0.385, 0.40, 0.615, stroke) ||
    pointInSegment(u, v, 0.40, 0.385, 0.50, 0.545, stroke * 0.92) ||
    pointInSegment(u, v, 0.60, 0.385, 0.50, 0.545, stroke * 0.92) ||
    pointInSegment(u, v, 0.60, 0.385, 0.60, 0.615, stroke);

  // S: crisp geometric S-curve built from rounded bars + middle diagonal
  const isS =
    pointInSegment(u, v, 0.70, 0.385, 0.805, 0.385, stroke) ||
    pointInSegment(u, v, 0.70, 0.385, 0.70, 0.495, stroke) ||
    pointInSegment(u, v, 0.70, 0.495, 0.805, 0.505, stroke) ||
    pointInSegment(u, v, 0.805, 0.505, 0.805, 0.615, stroke) ||
    pointInSegment(u, v, 0.695, 0.615, 0.805, 0.615, stroke);

  if (topBar || botRight || isL || isM || isS) {
    r = 255;
    gr = 255;
    b = 255;
  } else if (botLeft) {
    const k = 0.35;
    r = r * (1 - k) + 255 * k;
    gr = gr * (1 - k) + 255 * k;
    b = b * (1 - k) + 255 * k;
  }

  return [Math.round(r), Math.round(gr), Math.round(b), Math.round(255 * edgeAlpha)];
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = size <= 64 ? 4 : 2; // 4x4 supersampling for crisp small icons
  const invTotal = 1 / (samples * samples);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const u = (x + (sx + 0.5) / samples) / size;
          const v = (y + (sy + 0.5) / samples) / size;
          const [pr, pg, pb, pa] = sampleIcon(u, v);
          // Premultiply alpha for accurate resampling
          const aNorm = pa / 255;
          sr += pr * aNorm;
          sg += pg * aNorm;
          sb += pb * aNorm;
          sa += pa;
        }
      }
      const outA = Math.round(sa * invTotal);
      const idx = (y * size + x) * 4;
      if (outA > 0) {
        const unpre = 255 / (sa * invTotal);
        rgba[idx] = Math.min(255, Math.round(sr * invTotal * unpre));
        rgba[idx + 1] = Math.min(255, Math.round(sg * invTotal * unpre));
        rgba[idx + 2] = Math.min(255, Math.round(sb * invTotal * unpre));
        rgba[idx + 3] = outA;
      }
    }
  }
  return rgba;
}

function buildIco(sizes) {
  const images = sizes.map((size) => {
    const rgba = renderIcon(size);
    const data = size >= 256 ? encodePng(size, size, rgba) : encodeIcoDib32(size, rgba);
    return { size, data };
  });

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Type 1 = ICO
  header.writeUInt16LE(images.length, 4);

  const dirEntries = [];
  let offset = 6 + images.length * 16;

  for (const img of images) {
    const entry = Buffer.alloc(16);
    entry[0] = img.size >= 256 ? 0 : img.size; // Width (0 means 256)
    entry[1] = img.size >= 256 ? 0 : img.size; // Height
    entry[2] = 0; // Color count
    entry[3] = 0; // Reserved
    entry.writeUInt16LE(1, 4); // Color planes
    entry.writeUInt16LE(32, 6); // Bits per pixel
    entry.writeUInt32LE(img.data.length, 8); // Size in bytes
    entry.writeUInt32LE(offset, 12); // Offset
    dirEntries.push(entry);
    offset += img.data.length;
  }

  return Buffer.concat([header, ...dirEntries, ...images.map((i) => i.data)]);
}

function main() {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });

  const png512 = encodePng(512, 512, renderIcon(512));
  fs.writeFileSync(path.join(ASSETS_DIR, 'icon.png'), png512);

  const icoBuffer = buildIco([16, 32, 48, 64, 128, 256]);
  fs.writeFileSync(path.join(ASSETS_DIR, 'icon.ico'), icoBuffer);

  console.log('Generated assets/icon.png and assets/icon.ico successfully.');
}

main();
