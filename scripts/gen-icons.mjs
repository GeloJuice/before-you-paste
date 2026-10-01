import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const name = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([len, name, data, crc]);
}

function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const margin = Math.round(size * 0.16);
  const markTop = Math.round(size * 0.38);
  const markBottom = Math.round(size * 0.64);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const i = row + 1 + x * 4;
      let r = 0x10;
      let g = 0x15;
      let b = 0x1c;
      const inCard = x > margin && x < size - margin && y > margin && y < size - margin;
      if (inCard) {
        r = 0xf4;
        g = 0xf7;
        b = 0xfb;
      }
      const leftBar = x > size * 0.3 && x < size * 0.42;
      const rightBar = x > size * 0.48 && x < size * 0.7;
      if (inCard && y > markTop && y < markBottom && (leftBar || rightBar)) {
        r = 0x9f;
        g = 0x12;
        b = 0x39;
      }
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const dir = path.join(process.cwd(), 'public', 'icons');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'icon-192.png'), png(192));
fs.writeFileSync(path.join(dir, 'icon-512.png'), png(512));

const ext = path.join(process.cwd(), 'extension', 'icons');
fs.mkdirSync(ext, { recursive: true });
fs.writeFileSync(path.join(ext, 'icon-16.png'), png(16));
fs.writeFileSync(path.join(ext, 'icon-48.png'), png(48));
fs.writeFileSync(path.join(ext, 'icon-128.png'), png(128));
