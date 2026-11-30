import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const logoSvg = await readFile(path.join(root, "public", "trekker-logo.svg"));

const icons = [
  [512, "app/icon.png"],
  [180, "app/apple-icon.png"],
  [192, "public/icon-192.png"],
  [512, "public/icon-512.png"],
];

await Promise.all(
  icons.map(([size, destination]) =>
    sharp(logoSvg)
      .resize(size, size)
      .png({ compressionLevel: 9 })
      .toFile(path.join(root, destination)),
  ),
);

const logoData = `data:image/svg+xml;base64,${logoSvg.toString("base64")}`;
const openGraphSvg = Buffer.from(`
  <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs>
      <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#f4fbfe"/>
        <stop offset="1" stop-color="#dff3fb"/>
      </linearGradient>
      <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%">
        <feDropShadow dx="0" dy="16" stdDeviation="18" flood-color="#27475b" flood-opacity=".16"/>
      </filter>
    </defs>
    <rect width="1200" height="630" fill="url(#background)"/>
    <circle cx="1120" cy="60" r="210" fill="#8fc9ef" opacity=".18"/>
    <circle cx="1045" cy="585" r="270" fill="#ee6a44" opacity=".08"/>
    <image href="${logoData}" x="76" y="75" width="480" height="480" filter="url(#shadow)"/>
    <g font-family="Nunito, 'Arial Rounded MT Bold', 'Trebuchet MS', sans-serif">
      <text x="600" y="295" fill="#20384a" font-size="104" font-weight="800" letter-spacing="-4">TrivTrek</text>
      <text x="608" y="363" fill="#506d7e" font-size="34" font-weight="600">Every question takes you farther.</text>
    </g>
    <rect x="608" y="406" width="118" height="10" rx="5" fill="#ee6a44"/>
  </svg>
`);

await sharp(openGraphSvg)
  .png({ compressionLevel: 9 })
  .toFile(path.join(root, "app", "opengraph-image.png"));

// ICO files can contain PNG payloads. Keeping 16, 32, and 48px versions in one
// container gives browsers a crisp choice without another image dependency.
const faviconSizes = [16, 32, 48];
const faviconPngs = await Promise.all(
  faviconSizes.map((size) => sharp(logoSvg).resize(size, size).png().toBuffer()),
);
const headerSize = 6 + faviconPngs.length * 16;
const header = Buffer.alloc(headerSize);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(faviconPngs.length, 4);
let offset = headerSize;
faviconPngs.forEach((png, index) => {
  const entry = 6 + index * 16;
  const size = faviconSizes[index];
  header.writeUInt8(size, entry);
  header.writeUInt8(size, entry + 1);
  header.writeUInt8(0, entry + 2);
  header.writeUInt8(0, entry + 3);
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(png.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += png.length;
});
await writeFile(
  path.join(root, "app", "favicon.ico"),
  Buffer.concat([header, ...faviconPngs]),
);

console.log("Generated Trekker icons, favicon, and Open Graph image.");
