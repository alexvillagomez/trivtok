import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Rusty's road sprite, app icon, and share card all use his actual painted body.
const body = await readFile(path.join(root, "public", "rusty-body.svg"), "utf8");
const logoSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="#faf0d9"/>
  <rect x="4" y="4" width="120" height="120" rx="29" fill="#9cc3af"/>
  <circle cx="92" cy="37" r="17" fill="#f3dcaa"/>
  <path d="M4 90Q32 64 57 83T124 75v18q0 31-31 31H34Q4 124 4 94Z" fill="#7fa497"/>
  <ellipse cx="66" cy="99" rx="40" ry="5" fill="#40625a" opacity=".32"/>
  <g transform="translate(2 35) scale(.51)">
    ${body.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, "").trim()}
    ${[73,174].map(x => `<g transform="translate(${x} 102)">
      <circle r="22" fill="#37414a" stroke="#29323b" stroke-width="3"/>
      <circle r="13" fill="#d5ccae" stroke="#637074" stroke-width="3"/>
      <circle r="4.5" fill="#778780"/>
    </g>`).join("")}
  </g>
</svg>`);
await writeFile(path.join(root, "public", "rusty-logo.svg"), logoSvg);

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
        <stop offset="0" stop-color="#fcf5e4"/>
        <stop offset="1" stop-color="#f2e4c9"/>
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
      <text x="570" y="295" fill="#79412f" font-size="88" font-weight="800" letter-spacing="-4">Rusty Trivia</text>
      <text x="576" y="363" fill="#506d7e" font-size="34" font-weight="600">A trivia road trip with Rusty.</text>
    </g>
    <rect x="576" y="406" width="118" height="10" rx="5" fill="#ee6a44"/>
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

console.log("Generated Rusty Trivia icons, favicon, and Open Graph image.");
