/**
 * Generates the local SVG placeholders referenced by supabase/seed.sql.
 *
 * Run: node scripts/generate-placeholders.mjs
 *
 * Phase 8A keeps catalog images as text URLs and deliberately does not upload
 * files yet. These lightweight SVGs keep the seeded storefront visually intact
 * until Phase 8C replaces them with real product photography.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const palettes = {
  flowers: ["#F9EBE7", "#FDF5E3", "#C8553D", "#F2B84B"],
  jewellery: ["#FDF5E3", "#FAE8D8", "#B7791F", "#9C4221"],
  candles: ["#FFF1DC", "#F9E0C7", "#C8553D", "#E4A732"],
  wallArt: ["#F1EADF", "#E7DECD", "#7A5C43", "#B7791F"],
  crochet: ["#EAF2E7", "#FDF5E3", "#3F6B52", "#C8553D"],
  gifts: ["#FBEAE2", "#F6DDD2", "#9C3D2E", "#D69E2E"],
};

const files = {
  "/images/products/peony-blush.svg": ["Peony Blush", "flowers"],
  "/images/products/wildflower-cloche.svg": ["Wildflower Cloche", "flowers"],
  "/images/products/sunflower-linen.svg": ["Linen Sunflower", "flowers"],
  "/images/products/terracotta-jhumka.svg": ["Terracotta Jhumka", "jewellery"],
  "/images/products/resin-pendant.svg": ["Pressed Flower Pendant", "jewellery"],
  "/images/products/brass-ring.svg": ["Brass Lotus Ring", "jewellery"],
  "/images/products/saffron-candle.svg": ["Saffron Soy Candle", "candles"],
  "/images/products/marigold-pillar.svg": ["Marigold Pillar", "candles"],
  "/images/products/jasmine-diyas.svg": ["Jasmine Diyas", "candles"],
  "/images/products/macrame-sunset.svg": ["Macrame Sunset", "wallArt"],
  "/images/products/terracotta-tile.svg": ["Botanical Wall Tile", "wallArt"],
  "/images/products/pichwai-frame.svg": ["Pichwai Frame", "wallArt"],
  "/images/products/crochet-tote.svg": ["Crochet Tote", "crochet"],
  "/images/products/crochet-tulip.svg": ["Crochet Tulip", "crochet"],
  "/images/products/gift-chai-box.svg": ["Chai Gift Hamper", "gifts"],
  "/images/products/brass-bookmark.svg": ["Brass Bookmark", "gifts"],
  "/images/categories/handmade-flowers.svg": ["Handmade Flowers", "flowers"],
  "/images/categories/jewellery.svg": ["Jewellery", "jewellery"],
  "/images/categories/candles.svg": ["Candles", "candles"],
  "/images/categories/wall-art.svg": ["Wall Art", "wallArt"],
  "/images/categories/crochet-knitting.svg": ["Crochet & Knitting", "crochet"],
  "/images/categories/gifts.svg": ["Gifts", "gifts"],
};

function escapeXml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function splitTitle(title) {
  const words = title.split(" ");
  if (words.length <= 2) return [title];
  const midpoint = Math.ceil(words.length / 2);
  return [words.slice(0, midpoint).join(" "), words.slice(midpoint).join(" ")];
}

for (const [file, [title, paletteName]] of Object.entries(files)) {
  const [bg, bgSoft, ink, accent] = palettes[paletteName];
  const lines = splitTitle(title);
  const titleLines = lines
    .map(
      (line, index) =>
        `<text x="64" y="${826 + index * 68}" fill="${ink}" font-family="Georgia, 'Times New Roman', serif" font-size="58" font-weight="600">${escapeXml(
          line
        )}</text>`
    )
    .join("\n");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" role="img" aria-label="${escapeXml(
    title
  )}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${bg}" />
      <stop offset="1" stop-color="${bgSoft}" />
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="42%" r="55%">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.8" />
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="800" height="1000" fill="url(#bg)" />
  <circle cx="400" cy="385" r="310" fill="url(#glow)" />
  <g fill="none" stroke="${ink}" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round">
    <path d="M400 640 C395 520 396 455 400 390" />
    <path d="M400 545 C330 500 300 440 306 372 C370 390 402 445 400 545Z" fill="${accent}" fill-opacity="0.16" />
    <path d="M400 500 C470 462 498 405 492 340 C430 362 398 412 400 500Z" fill="${ink}" fill-opacity="0.08" />
    <path d="M400 620 C345 598 314 556 312 505 C366 520 394 558 400 620Z" fill="${ink}" fill-opacity="0.06" />
    <circle cx="400" cy="360" r="74" fill="${accent}" fill-opacity="0.22" />
    <circle cx="400" cy="360" r="38" fill="${ink}" fill-opacity="0.12" />
  </g>
  <g fill="${ink}" fill-opacity="0.32">
    <circle cx="176" cy="208" r="8" />
    <circle cx="642" cy="248" r="6" />
    <circle cx="680" cy="742" r="9" />
    <circle cx="138" cy="706" r="5" />
  </g>
  <text x="64" y="112" fill="${ink}" font-family="Georgia, 'Times New Roman', serif" font-size="34" letter-spacing="8">CRAFTLY</text>
  <text x="64" y="158" fill="${ink}" fill-opacity="0.6" font-family="Verdana, sans-serif" font-size="18" letter-spacing="2">HANDMADE IN INDIA</text>
  ${titleLines}
  <text x="64" y="934" fill="${ink}" fill-opacity="0.62" font-family="Verdana, sans-serif" font-size="17" letter-spacing="1.5">ARTISAN COLLECTION · PLACEHOLDER IMAGE</text>
  <rect x="64" y="964" width="118" height="4" rx="2" fill="${accent}" />
</svg>
`;

  const target = path.join(root, "public", file.replace(/^\//, ""));
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, svg, "utf8");
  console.log("wrote", path.relative(root, target));
}

// Wide hero placeholders referenced by the seeded banners. They stay abstract
// so the banner copy remains readable even before real photography lands.
const bannerFiles = {
  "/images/banners/banner-1.svg": ["#C8553D", "#8C3A27", "#F2B84B"],
  "/images/banners/banner-2.svg": ["#994729", "#5C2A18", "#E4A732"],
  "/images/banners/banner-3.svg": ["#7A4B3A", "#45261C", "#D69E2E"],
};

for (const [file, [from, to, accent]] of Object.entries(bannerFiles)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 600" role="img" aria-label="Craftly banner placeholder">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${from}" />
      <stop offset="1" stop-color="${to}" />
    </linearGradient>
    <radialGradient id="glow" cx="72%" cy="40%" r="55%">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.22" />
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1600" height="600" fill="url(#bg)" />
  <rect width="1600" height="600" fill="url(#glow)" />
  <g fill="none" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="3" stroke-linecap="round">
    <path d="M1180 520 C1120 420 1108 332 1140 246 C1222 300 1268 396 1260 520" />
    <path d="M1320 500 C1276 420 1272 344 1300 270 C1366 318 1408 408 1392 500" />
    <path d="M1050 540 C1030 458 1042 386 1080 320" />
    <circle cx="1140" cy="210" r="64" fill="${accent}" fill-opacity="0.24" />
    <circle cx="1300" cy="240" r="46" fill="#FFFFFF" fill-opacity="0.08" />
    <circle cx="1080" cy="290" r="30" fill="${accent}" fill-opacity="0.2" />
  </g>
  <g fill="#FFFFFF" fill-opacity="0.2">
    <circle cx="220" cy="140" r="8" />
    <circle cx="520" cy="480" r="6" />
    <circle cx="880" cy="130" r="9" />
    <circle cx="1460" cy="470" r="5" />
  </g>
  <text x="72" y="112" fill="#FFFFFF" fill-opacity="0.85" font-family="Georgia, 'Times New Roman', serif" font-size="32" letter-spacing="8">CRAFTLY</text>
  <text x="72" y="154" fill="#FFFFFF" fill-opacity="0.55" font-family="Verdana, sans-serif" font-size="16" letter-spacing="2">HANDMADE IN INDIA</text>
  <text x="72" y="540" fill="#FFFFFF" fill-opacity="0.55" font-family="Verdana, sans-serif" font-size="15" letter-spacing="1.5">ARTISAN BANNER · PLACEHOLDER IMAGE</text>
</svg>
`;

  const target = path.join(root, "public", file.replace(/^\//, ""));
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, svg, "utf8");
  console.log("wrote", path.relative(root, target));
}

