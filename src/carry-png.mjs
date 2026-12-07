import {operands} from './stock.mjs';

// Ambiguous old carry card for the central modular ruler.
// It keeps only the shared original operands, modulus 13, and the finished total
// absolute carry. No lot, no operator names, no tree, no node direction, no result,
// so two different finished records with the same total carry produce an identical image.
//
// Pure-JS deterministic PNG (zlib stored blocks) so browsers and node produce the same bytes.

export const carryCardSize = Object.freeze({width: 308, height: 140});

const glyphs = {
  // 5 wide x 7 tall, row bit 0x10 = leftmost pixel
  O: [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F],
  D: [0x1E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1E],
  C: [0x0E, 0x11, 0x1F, 0x10, 0x10, 0x11, 0x0E],
  A: [0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
  R: [0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11],
  Y: [0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04],
  T: [0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  M: [0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
  S: [0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E],
  I: [0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  G: [0x0E, 0x11, 0x1F, 0x10, 0x17, 0x11, 0x0F],
  E: [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F],
  '−': [0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00],
  '=': [0x00, 0x00, 0x1F, 0x00, 0x1F, 0x00, 0x00],
  ':': [0x00, 0x04, 0x00, 0x00, 0x00, 0x04, 0x00],
  ' ': [0, 0, 0, 0, 0, 0, 0],
  0: [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E],
  1: [0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E],
  2: [0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F],
  3: [0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E],
  4: [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02],
  5: [0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E],
  6: [0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E],
  7: [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  8: [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E],
  9: [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C],
};

class Canvas2D {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.px = new Uint8Array(width * height * 4);
    this.px.fill(255);
  }
  setColor(hex) {
    this.r = parseInt(hex.slice(1, 3), 16);
    this.g = parseInt(hex.slice(3, 5), 16);
    this.b = parseInt(hex.slice(5, 7), 16);
  }
  pixel(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = (y * this.width + x) * 4;
    this.px[i] = this.r; this.px[i + 1] = this.g; this.px[i + 2] = this.b; this.px[i + 3] = 255;
  }
  fillRect(x, y, w, h) {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.pixel(xx, yy);
  }
  strokeRect(x, y, w, h) {
    this.fillRect(x, y, w, 1); this.fillRect(x, y + h - 1, w, 1);
    this.fillRect(x, y, 1, h); this.fillRect(x + w - 1, y, 1, h);
  }
  text(str, x, y, scale = 1) {
    let cursor = x;
    for (const ch of String(str)) {
      const glyph = glyphs[ch] ?? glyphs[' '];
      glyph.forEach((bits, row) => {
        for (let col = 0; col < 5; col++) if (bits & (0x10 >> col)) {
          for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) this.pixel(cursor + col * scale + sx, y + row * scale + sy);
        }
      });
      cursor += 6 * scale;
    }
  }
}

// Build the ambiguous card image. Only totalCarry is record-specific; identical totals are byte-identical.
export function carryCardPixels(totalCarryValue, modulus = 13) {
  if (!Number.isInteger(totalCarryValue) || totalCarryValue < 0 || totalCarryValue > 99) throw new Error('Old card needs a whole carry total.');
  const {width, height} = carryCardSize;
  const c = new Canvas2D(width, height);
  c.setColor('#f3e9d4'); c.fillRect(0, 0, width, height);
  c.setColor('#422a1b'); c.text('OLD CARRY CARD', 20, 14, 2);
  c.setColor('#675648'); c.text(`MODULUS: ${modulus}`, 20, 40, 1);
  c.setColor('#675648'); c.text(`CARRY: ${totalCarryValue}`, 150, 40, 1);
  operands.forEach((value, i) => {
    const x = 14 + i * 47;
    c.setColor('#faf4e6'); c.fillRect(x, 62, 35, 53);
    c.setColor('#896b4d'); c.strokeRect(x, 62, 35, 53);
    c.setColor('#39251a'); c.text(String(value), x + 13, 78, 2);
    if (i < operands.length - 1) {c.setColor('#9b714a'); c.fillRect(x + 38, 85, 6, 3);}
  });
  c.setColor('#8a7461'); c.text('NO NAMES NO TREE NO RESULT', 20, 125, 1);
  return c.px;
}

// ---- minimal zlib (RFC 1950) with stored deflate blocks ----
const crcTable = (() => {
  const table = [];
  for (let n = 0; n < 256; n++) {
    let crc = n;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? 0xEDB88320 ^ (crc >>> 1) : crc >>> 1;
    table.push(crc >>> 0);
  }
  return table;
})();
const crc32 = bytes => {
  let crc = 0xFFFFFFFF;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
};
const adler32 = bytes => {
  let a = 1, b = 0;
  for (const byte of bytes) {a = (a + byte) % 65521; b = (b + a) % 65521;}
  return ((b << 16) | a) >>> 0;
};
// Deflate stored-block LEN/NLEN are little endian; PNG integers are big endian.
function le16(n) {return [n & 0xFF, (n >> 8) & 0xFF];}
function u32(n) {return [(n >> 24) & 0xFF, (n >> 16) & 0xFF, (n >> 8) & 0xFF, n & 0xFF];}
function chunk(type, data) {
  const length = u32(data.length);
  const body = new Uint8Array([...[...type].map(ch => ch.charCodeAt(0)), ...data]);
  return [...length, ...body, ...u32(crc32(body))];
}
function zlibStore(input) {
  const out = [0x78, 0x01]; // zlib header, no compression method preset
  let offset = 0;
  while (offset < input.length || input.length === 0) {
    const block = input.slice(offset, offset + 65535);
    const last = offset + block.length >= input.length ? 1 : 0;
    out.push(last, ...le16(block.length), ...le16(block.length ^ 0xFFFF), ...block);
    offset += block.length;
    if (last) break;
  }
  out.push(...u32(adler32(input)));
  return out;
}

// RGBA pixel buffer -> deterministic PNG byte array.
export function encodePNG(rgba, width, height) {
  const raw = [];
  for (let y = 0; y < height; y++) {
    raw.push(0); // filter type 0
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      raw.push(rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]);
    }
  }
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  const ihdr = chunk('IHDR', [...u32(width), ...u32(height), 8, 6, 0, 0, 0]); // 8-bit RGBA
  const idat = chunk('IDAT', zlibStore(raw));
  const iend = chunk('IEND', []);
  return new Uint8Array([...signature, ...ihdr, ...idat, ...iend]);
}

export function carryCardPNG(totalCarryValue, modulus = 13) {
  const {width, height} = carryCardSize;
  return encodePNG(carryCardPixels(totalCarryValue, modulus), width, height);
}
