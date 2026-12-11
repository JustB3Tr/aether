import { createHash } from 'node:crypto';

// Deterministic cover art for the soundboard. Every sound gets a stable, distinct
// tile derived from its id: a graphite gradient, one restrained accent hue, an
// orbit ring (the Aether mark) and a waveform built from the hash. Nothing is
// stored on disk and nothing is fetched from a third party, so the art works for
// all 4,900+ sounds without shipping thousands of images.

const WIDTH = 320;
const HEIGHT = 180;

function hashBytes(id) {
  return createHash('sha256').update(String(id)).digest();
}

function round(value) {
  return Math.round(value * 100) / 100;
}

export function soundArtSVG(id) {
  const bytes = hashBytes(id);
  const hue = Math.round((bytes[0] / 255) * 360);
  const accentHue = (hue + 24 + (bytes[1] % 96)) % 360;
  const centerX = 96 + (bytes[2] % 128);
  const centerY = 52 + (bytes[3] % 76);
  const bars = 9 + (bytes[4] % 7);
  const gap = WIDTH / (bars + 1);
  const baseY = 138;
  const barWidth = Math.max(5, Math.round(gap * 0.42));

  const barsMarkup = Array.from({ length: bars }, (_, index) => {
    const byte = bytes[(index * 3 + 5) % bytes.length];
    const height = 14 + Math.round((byte / 255) * 64);
    const x = round(gap * (index + 1) - barWidth / 2);
    const y = round(baseY - height / 2);
    const opacity = round(0.45 + ((byte % 40) / 100));
    return `<rect x="${x}" y="${y}" width="${barWidth}" height="${height}" rx="${round(barWidth / 2)}" fill="hsl(${accentHue} 78% 70% / ${opacity})"/>`;
  }).join('');

  const ringRadius = 30 + (bytes[5] % 22);
  const ringRotation = Math.round((bytes[6] / 255) * 360);
  const dots = Array.from({ length: 7 }, (_, index) => {
    const angle = ((index / 7) * Math.PI * 2) + (ringRotation * Math.PI / 180);
    const radius = ringRadius + 14;
    const x = round(centerX + Math.cos(angle) * radius);
    const y = round(centerY + Math.sin(angle) * radius);
    const size = round(1.2 + ((bytes[(index + 9) % bytes.length] % 160) / 100));
    return `<circle cx="${x}" cy="${y}" r="${size}" fill="hsl(${accentHue} 70% 82% / .55)"/>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="presentation" focusable="false">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="hsl(${hue} 18% 9%)"/>
<stop offset="1" stop-color="hsl(${hue} 32% 20%)"/>
</linearGradient>
<radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
<stop offset="0" stop-color="hsl(${accentHue} 74% 62% / .38)"/>
<stop offset="1" stop-color="hsl(${accentHue} 74% 62% / 0)"/>
</radialGradient>
</defs>
<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/>
<circle cx="${centerX}" cy="${centerY}" r="86" fill="url(#glow)"/>
<g transform="rotate(${ringRotation} ${centerX} ${centerY})">
<circle cx="${centerX}" cy="${centerY}" r="${ringRadius}" fill="none" stroke="hsl(${accentHue} 62% 74% / .5)" stroke-width="1.2"/>
<circle cx="${centerX}" cy="${centerY}" r="${round(ringRadius * 0.62)}" fill="none" stroke="hsl(${accentHue} 62% 74% / .22)" stroke-width="1"/>
</g>
${dots}
<g stroke-linecap="round">${barsMarkup}</g>
</svg>`;
}

export function soundArtETag(id) {
  return `"sound-art-${createHash('sha256').update(String(id)).digest('hex').slice(0, 24)}"`;
}
