// Original fallback illustrations. A fixed, low resolution keeps the cost the
// same for a search thumbnail and a player poster, even on high-DPI screens.
const palettes = [
  ['#251752', '#8f56d4', '#feb590', '#fff1ac', '#653a94', '#351d65', '#140e36'],
  ['#04274b', '#136b91', '#77d5cf', '#eaffe6', '#267d8e', '#104867', '#082137'],
  ['#602345', '#dc565b', '#ffb361', '#fff0b1', '#a33d54', '#5d2445', '#280e32'],
  ['#201547', '#4053b9', '#e380ce', '#ffdded', '#633c94', '#36276b', '#141338'],
  ['#0b4547', '#259783', '#ccec89', '#ffffc9', '#428c6b', '#175251', '#0a2735'],
  ['#293276', '#5386df', '#9fecff', '#fffae4', '#4753a8', '#263075', '#111836'],
  ['#501841', '#c24484', '#fab2a4', '#fff6ee', '#843076', '#481d5e', '#200d38'],
  ['#294583', '#ce7d81', '#ffd181', '#fff8be', '#925c7b', '#4c3766', '#241b43'],
];

function sceneFor({ name, category }, seed) {
  const topic = `${category} ${name}`.toLowerCase();
  if (/racing|driv|race|drift|kart|speed|truck/.test(topic)) return 'road';
  if (/sports|bowl|football|basket|soccer|tennis/.test(topic)) return 'stadium';
  if (/puzzle|board|2048|logic|chess/.test(topic)) return 'tiles';
  if (/space|galaxy|orbit|planet|starship/.test(topic)) return 'space';
  if (/platformer|sandbox|jump|parkour|climb/.test(topic)) return 'islands';
  if (/fps|shooter|rhythm|city|tower/.test(topic)) return 'skyline';
  if (/adventure|simulation|horror|survival/.test(topic)) return 'lake';
  return ['skyline', 'lake', 'space', 'islands', 'tiles'][seed % 5];
}

export function drawCover(canvas, item) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return false;
  let seed = 2166136261;
  for (const char of item.id) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
  const random = max => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 4294967296 * max);
  };
  const scene = sceneFor(item, seed);
  const [night, sky, glow, sun, far, mid, ink] = palettes[random(palettes.length)];
  const rect = (color, x, y, w = 1, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  function disc(color, x, y, radius) {
    for (let dy = -radius; dy <= radius; dy++) {
      const dx = Math.round(Math.sqrt(radius * radius - dy * dy));
      rect(color, x - dx, y + dy, 2 * dx + 1);
    }
  }
  function ridge(color, base, height) {
    const offset = random(80);
    const scale = 10 + random(18);
    for (let x = 0; x < 160; x++) {
      const wave = Math.sin((x + offset) / scale) + .32 * Math.cos(x / 7);
      const y = base + wave * height + random(2);
      rect(color, x, y, 1, 100 - y);
    }
  }
  function tree(color, x, y, size) {
    rect(color, x, y - size, 2, size);
    for (let i = 1; i < size - 2; i++) {
      const half = Math.floor(i / 4 + (i % 5) / 3);
      rect(color, x - half, y - size + i, 2 * half + 1);
    }
  }

  const gradient = ctx.createLinearGradient(0, 0, 0, 100);
  gradient.addColorStop(0, night);
  gradient.addColorStop(.38, sky);
  gradient.addColorStop(.68, glow);
  gradient.addColorStop(1, mid);
  rect(gradient, 0, 0, 160, 100);
  for (let i = 0; i < 56; i++) rect(i % 3 ? glow : sun, random(160), random(50));
  const xSun = 35 + random(77);
  const ySun = 28 + random(16);
  if (scene !== 'tiles') {
    disc(sun, xSun, ySun, 10 + random(12));
    for (let i = 0; i < 13; i++) rect(glow, random(152) - 8, 36 + random(22), 7 + random(30));
  }

  switch (scene) {
    case 'space': {
      const radius = 17 + random(11);
      disc(glow, 86, 51, radius);
      disc(far, 83, 54, radius - 1);
      disc(mid, 79, 58, radius - 3);
      const tilt = random(2) ? 1 : -1;
      for (let x = -55; x <= 55; x++) {
        const y = 54 + tilt * x * .3 + Math.sqrt(55 * 55 - x * x) * .14;
        rect(sun, 84 + x, y, 1, 2);
        rect(glow, 84 + x, y + 4);
      }
      ridge(ink, 94, 6);
      break;
    }
    case 'skyline': {
      for (const [depth, color] of [far, mid, ink].entries()) {
        for (let x = -2; x < 160;) {
          const w = 6 + random(8) + depth * 3;
          const y = 60 + depth * 12 - random(34);
          rect(color, x, y, w, 100 - y);
          rect(color, x + 2, y - 3, Math.floor(w / 2), 4);
          if (!random(3)) {
            rect(color, x + 3, y - 11, 1, 9);
            rect(sun, x + 3, y - 11);
          }
          for (let k = y + 3; k < 100; k += 4) {
            for (let j = x + 2; j < x + w - 1; j += 3) {
              if (!random(4)) rect(random(3) ? glow : sun, j, k, 1 + random(2));
            }
          }
          x += w + random(4);
        }
      }
      break;
    }
    case 'road': {
      ridge(far, 54, 10);
      ridge(mid, 62, 7);
      const bend = random(34) - 17;
      for (let i = 0; i < 38; i++) {
        const center = 80 + Math.round(bend * (1 - i / 37) ** 2);
        const width = 4 + Math.floor(i * 1.7);
        rect(i % 8 < 4 ? sun : glow, center - width, 62 + i, width * 2);
        rect(ink, center - width + 3, 62 + i, width * 2 - 6);
        if (i % 10 < 6) rect(sun, center - 1, 62 + i, 2);
      }
      // A tiny coupe viewed from behind.
      const car = random(2) ? 61 : 86;
      rect(ink, car - 1, 84, 19, 6);
      rect(glow, car + 3, 78, 11, 4);
      rect(night, car + 4, 79, 9, 3);
      rect(far, car, 82, 17, 5);
      rect(sun, car + 1, 83, 4, 2);
      rect(sun, car + 12, 83, 4, 2);
      break;
    }
    case 'stadium': {
      rect(mid, 0, 54, 160, 46);
      for (const x of [16, 133]) {
        rect(ink, x + 5, 29, 2, 27);
        rect(ink, x - 2, 23, 17, 9);
        for (let j = 0; j < 8; j++) rect(sun, x + (j % 4) * 4, j < 4 ? 25 : 28, 2, 2);
      }
      for (let i = 0; i < 270; i++) rect(random(3) ? far : glow, random(160), 55 + random(11), 2);
      rect(ink, 0, 67, 160, 33);
      for (let i = 0; i < 33; i++) {
        for (let j = -4; j <= 4; j++) rect(j ? far : sun, 80 + j * (10 + i * .56), 68 + i, 2);
      }
      rect(glow, 0, 68, 160);
      rect(glow, 0, 95, 160, 2);
      rect(sun, 65, 36, 2, 19);
      rect(sun, 93, 36, 2, 19);
      rect(sun, 65, 54, 30, 2);
      rect(sun, 79, 56, 2, 14);
      break;
    }
    case 'tiles': {
      const colors = [night, mid, far, sky, sun, glow];
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 7; col++) {
          const x = 9 + col * 21;
          const y = 8 + row * 21;
          if (!random(6)) continue;
          rect(ink, x, y + 3, 17, 17);
          rect(colors[random(colors.length)], x, y, 17, 17);
          rect('#ffffff55', x, y, 17, 2);
          rect('#ffffff22', x, y, 2, 17);
          rect('#00000033', x + 15, y + 1, 2, 16);
        }
      }
      break;
    }
    case 'islands': {
      ridge(far, 80, 10);
      ridge(mid, 93, 12);
      for (let x = -5; x < 160; x += 43) {
        const y = 48 + random(28);
        const w = 22 + random(15);
        rect(ink, x + 5, y, w - 11, 15);
        rect(ink, x, y, w, 9);
        rect(glow, x, y, w, 3);
        rect(sun, x, y, w);
        if (random(2)) tree(mid, x + 10, y, 18 + random(15));
        else for (let j = 0; j < 3; j++) rect(sun, x + 5 + 7 * j, y - 12, 3, 5);
      }
      break;
    }
    default: {
      ridge(far, 55, 11);
      ridge(mid, 65, 7);
      rect(sky, 0, 70, 160, 30);
      for (let i = 0; i < 86; i++) rect(far, random(160), 70 + random(30), random(15));
      for (let y = 70; y < 100; y += 2) rect(y % 4 ? glow : sun, xSun - 6 + random(8), y, 4 + random(10));
      for (let i = 0; i < 26; i++) {
        const d = random(48);
        tree(ink, i % 2 ? d : 160 - d, 92 + random(13), 61 - d + random(9));
      }
      ridge(ink, 100, 6);
    }
  }
  return true;
}
