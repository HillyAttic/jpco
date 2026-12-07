/**
 * Generates the JPCO Panel app icon set from one SVG design.
 * Run: node scripts/generate-mobile-icons.mjs
 */
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'mobile', 'assets', 'images');

const FONT = 'Arial Black, Arial Bold, Arial, Helvetica, sans-serif';

const tile = (radius = 0) => `<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#5B7CFF"/>
      <stop offset="0.55" stop-color="#465FFF"/>
      <stop offset="1" stop-color="#2431B8"/>
    </linearGradient>
    <radialGradient id="shine" cx="0.22" cy="0.12" r="0.9">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.30"/>
      <stop offset="0.55" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" rx="${radius}" fill="url(#bg)"/>
  <rect width="1024" height="1024" rx="${radius}" fill="url(#shine)"/>
  <text x="512" y="600" text-anchor="middle" font-family="${FONT}" font-weight="900"
        font-size="430" letter-spacing="-24" fill="#FFFFFF">JP</text>
  <rect x="412" y="690" width="200" height="22" rx="11" fill="#FFFFFF" fill-opacity="0.65"/>
</svg>`;

const mark = `<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <text x="512" y="600" text-anchor="middle" font-family="${FONT}" font-weight="900"
        font-size="430" letter-spacing="-24" fill="#FFFFFF">JP</text>
  <rect x="412" y="690" width="200" height="22" rx="11" fill="#FFFFFF" fill-opacity="0.65"/>
</svg>`;

const glow = `<svg width="604" height="604" viewBox="0 0 604 604" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="g">
      <stop offset="0" stop-color="#465FFF" stop-opacity="0.55"/>
      <stop offset="0.6" stop-color="#465FFF" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#465FFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <circle cx="302" cy="302" r="302" fill="url(#g)"/>
</svg>`;

const render = (svg, file, size) =>
  sharp(Buffer.from(svg)).resize(size, size).png().toFile(join(out, file));

await Promise.all([
  render(tile(0), 'icon.png', 1024),
  render(tile(210), 'logo.png', 512),
  render(tile(0), 'splash-icon.png', 1024),
  render(mark, 'android-icon-foreground.png', 1024),
  render(mark, 'android-icon-monochrome.png', 1024),
  render(tile(0), 'favicon.png', 64),
  render(glow, 'logo-glow.png', 604),
]);

console.log('Generated mobile icons in', out);
