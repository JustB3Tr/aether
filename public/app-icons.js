// Small original glyphs for the app directory. Keep unknown apps on the
// shared grid icon instead of making external requests for site favicons.
const paths = new Map([
  ['BeepBox', 'M3 9v6m4-9v12m5-15v18m5-14v10m4-8v6'],
  ['Blockbench', 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5'],
  ['ChatGPT', 'M21 11a8 8 0 0 1-8 8H8l-5 3 1.6-6A8 8 0 0 1 11 3h2a8 8 0 0 1 8 8ZM8 11h.1m3.9 0h.1m3.9 0h.1'],
  ['Claude', 'M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10Zm7 0v5m-2.5-2.5h5'],
  ['CodePen', 'm12 2 10 7v6l-10 7-10-7V9zM2 9l10 7 10-7m-20 6 10-7 10 7M12 2v6m0 8v6'],
  ['Desmos', 'M3 12h18M12 3v18M3 18c5 0 6-12 12-12 3 0 4 2 6 5'],
  ['Discord', 'M3 16v-5a9 9 0 0 1 18 0v5M3 12h4v7H5a2 2 0 0 1-2-2zm18 0h-4v7h2a2 2 0 0 0 2-2z'],
  ['Duolingo', 'M3 5h11M8.5 2v3m3 0c0 6-4 10-9 12M5 9c1 3 3 5 6 7m0 5 5-12 5 12m-8-4h6'],
  ['Excalidraw', 'M5 19 3 21h18M4 15 16 3l5 5L9 20H4zm9-9 5 5'],
  ['Figma', 'm6 12 6-6 6 6-6 6zM3 9l6-6m6 0 6 6m0 6-6 6m-6 0-6-6'],
  ['GeForce NOW', 'M7 19a5 5 0 1 1-1.2-9.9A6.5 6.5 0 0 1 18.5 10a4.5 4.5 0 0 1-1 9H7Zm3-9v5l5-2.5z'],
  ['GeoGebra Calculator Suite', 'M5 3h14v18H5zM8 7h8m-8 5h.1m4 0h.1m4 0h.1m-8 5h.1m4 0h.1m4 0h.1'],
  ['GitHub', 'M6 3a2 2 0 1 0 .1 0ZM6 17a2 2 0 1 0 .1 0ZM18 3a2 2 0 1 0 .1 0ZM6 7v10M18 7c0 8-12 2-12 10'],
  ['Gmail', 'M2.5 5h19v14h-19zM3 6l9 7 9-7'],
  ['Google Docs', 'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h4'],
  ['Google Drive', 'M2 5h7l3 3h10v11H2zM2 10h20'],
  ['Google Sheets', 'M3 4h18v16H3zM3 9h18M3 14h18M9 9v11m6-11v11'],
  ['Instagram', 'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 1 0 .1 0ZM18 10h.1'],
  ['Khan Academy', 'm2 9 10-6 10 6-10 6zM6 12v5l6 4 6-4v-5m4-3v7'],
  ['Kleki', 'M9 15c1-2 8-11 11-11s-7 12-9 13m-2-2c-5-1-3 4-7 5 5 1 10 1 9-3Z'],
  ['MakeCode Arcade', 'M3 9h18v11H3zM7 13v4m-2-2h4m6 1h.1m2.9-2h.1M12 9V6m0-4a2 2 0 1 0 .1 0Z'],
  ['Netflix', 'M3 5h18v14H3zM7 5v14m10-14v14M3 10h4m-4 4h4m10-4h4m-4 4h4m-10-4v4l3-2z'],
  ['Notion', 'M6 3h14v18H6zM3 8h5m-5 8h5m3-9h5m-5 5h5m-5 5h2'],
  ['Photopea', 'M3 4h18v16H3zM3 17l5-5 4 4 4-5 5 6M9 7a1.5 1.5 0 1 0 .1 0Z'],
  ['Pinterest', 'm11 3 10 10-3 1-3 4-9-9 4-3zm-.5 11L3 21'],
  ['Piskel', 'M4 4h6v6H4zm0 10h6v6H4zm10 0h6v6h-6zm3-12 5 5-5 5-5-5Z'],
  ['Reddit', 'M3 4h18v13H11l-6 4v-4H3zM7 9h10m-10 4h6'],
  ['Song Maker', 'M3 7h18M3 12h9m-9 5h4m8-3V3l5 2m-5 9c-6-2-8 6-3 6 2 0 3-2 3-3z'],
  ['SoundCloud', 'M7 18a4.5 4.5 0 1 1-.5-9A6 6 0 0 1 18 10a4 4 0 1 1 0 8ZM9 13v1m3-4v5m3-3v2'],
  ['Spotify', 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0Zm6-3v6l6-3z'],
  ['Squoosh', 'M3 8h5V3m13 5h-5V3M3 16h5v5m13-5h-5v5M8 8 3 3m13 5 5-5M8 16l-5 5m13-5 5 5'],
  ['Stack Overflow', 'M4 15v6h16v-6M8 17h8m-8-4 8 1m-7-5 8 3m-6-7 7 5m-4-8 6 6'],
  ['TikTok', 'M10 16V3c2 4 5 5 9 5M10 16a4 4 0 1 1-4-4m8-6v14'],
  ['Tumblr', 'M4 4h16v5m-16 0V4m8 0v16m-4 0h8'],
  ['TurboWarp', 'm14 2-11 12h8l-1 8 11-12h-8z'],
  ['Twine', 'M9 3h6v5H9zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4H6v4m6-4h6v4'],
  ['Twitch', 'M3 5h18v12h-6l-5 4v-4H3zM10 9v4m5-4v4'],
  ['Wikipedia', 'M2 4c4-1 7 0 10 2 3-2 6-3 10-2v15c-4-1-7 0-10 2-3-2-6-3-10-2ZM12 6v15'],
  ['X (Twitter)', 'M3 10 21 3l-7 18-4-7-7-4ZM10 14l8-8'],
  ['YouTube', 'M5 5h14q3 0 3 3v8q0 3-3 3H5q-3 0-3-3V8q0-3 3-3ZM10 9v6l5-3z'],
  ['wide.video', 'M3 5h13v14H3zm13 5 5-3v10l-5-3'],
]);

export function appIcon(name) {
  const path = paths.get(name);
  const body = path ? `<path d="${path}"/>` : '<use href="#i-apps"/>';
  return `<svg viewBox="0 0 24 24" class="icon" aria-hidden="true">${body}</svg>`;
}
