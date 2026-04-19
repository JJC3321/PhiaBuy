/**
 * Generate simple PNG icons for the extension using raw pixel data.
 * Creates minimal P-letter icons at 16x16, 48x48, and 128x128.
 * 
 * Run: node scripts/generate-icons.js
 * 
 * This creates minimal valid PNG files without any npm dependencies.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function createPNG(width, height, bgColor, fgColor) {
  // Create raw RGBA pixel data
  const pixels = Buffer.alloc(width * height * 4);
  const radius = Math.floor(width * 0.2);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;

      // Rounded rectangle check
      let inside = true;
      if (x < radius && y < radius) {
        inside = Math.sqrt((radius - x) ** 2 + (radius - y) ** 2) <= radius;
      } else if (x >= width - radius && y < radius) {
        inside = Math.sqrt((x - (width - radius - 1)) ** 2 + (radius - y) ** 2) <= radius;
      } else if (x < radius && y >= height - radius) {
        inside = Math.sqrt((radius - x) ** 2 + (y - (height - radius - 1)) ** 2) <= radius;
      } else if (x >= width - radius && y >= height - radius) {
        inside = Math.sqrt((x - (width - radius - 1)) ** 2 + (y - (height - radius - 1)) ** 2) <= radius;
      }

      if (!inside) {
        pixels[idx] = 0; pixels[idx + 1] = 0; pixels[idx + 2] = 0; pixels[idx + 3] = 0;
        continue;
      }

      // Draw "P" letter (simple block font)
      const cx = x / width;
      const cy = y / height;
      let isLetter = false;

      // Vertical bar of P
      if (cx >= 0.28 && cx <= 0.42 && cy >= 0.2 && cy <= 0.8) isLetter = true;
      // Top horizontal bar
      if (cx >= 0.28 && cx <= 0.65 && cy >= 0.2 && cy <= 0.34) isLetter = true;
      // Middle horizontal bar
      if (cx >= 0.28 && cx <= 0.65 && cy >= 0.44 && cy <= 0.56) isLetter = true;
      // Right vertical of P bump
      if (cx >= 0.58 && cx <= 0.72 && cy >= 0.2 && cy <= 0.56) isLetter = true;

      if (isLetter) {
        pixels[idx] = fgColor[0]; pixels[idx + 1] = fgColor[1];
        pixels[idx + 2] = fgColor[2]; pixels[idx + 3] = 255;
      } else {
        pixels[idx] = bgColor[0]; pixels[idx + 1] = bgColor[1];
        pixels[idx + 2] = bgColor[2]; pixels[idx + 3] = 255;
      }
    }
  }

  return encodePNG(width, height, pixels);
}

function encodePNG(width, height, pixels) {
  // Add filter byte (0 = none) to each row
  const rawData = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    rawData[y * (width * 4 + 1)] = 0; // filter: none
    pixels.copy(rawData, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(rawData);

  // Build PNG
  const chunks = [];

  // Signature
  chunks.push(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

  // IHDR
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  chunks.push(createChunk('IHDR', ihdr));

  // IDAT
  chunks.push(createChunk('IDAT', compressed));

  // IEND
  chunks.push(createChunk('IEND', Buffer.alloc(0)));

  return Buffer.concat(chunks);
}

function createChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);

  const typeBuffer = Buffer.from(type, 'ascii');

  const crcData = Buffer.concat([typeBuffer, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcData), 0);

  return Buffer.concat([length, typeBuffer, data, crc]);
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    if (c & 1) c = 0xedb88320 ^ (c >>> 1);
    else c = c >>> 1;
  }
  crcTable[n] = c;
}

// Generate icons
const outDir = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

const bg = [99, 102, 241]; // #6366f1 (indigo)
const fg = [255, 255, 255]; // white

const sizes = [16, 48, 128];
for (const size of sizes) {
  const png = createPNG(size, size, bg, fg);
  const filePath = path.join(outDir, `icon-${size}.png`);
  fs.writeFileSync(filePath, png);
  console.log(`Created ${filePath} (${png.length} bytes)`);
}

console.log('Done!');
