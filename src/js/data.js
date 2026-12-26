export function hashColor(str = '') {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  const hue = Math.abs(h) % 360;
  return `hsl(${hue}, 48%, 36%)`;
}

export function buildPlainSleeveSVG(title = 'Vinyl', artist = 'Local') {
  let h = 0;
  const seed = `${title}|${artist}`;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  const hue = Math.abs(h) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="hsl(${hue},44%,28%)"/>
      <stop offset="100%" stop-color="hsl(${(hue + 46) % 360},34%,13%)"/>
    </linearGradient></defs>
    <rect width="320" height="320" fill="url(#g)"/>
    <circle cx="160" cy="160" r="96" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
    <circle cx="160" cy="160" r="22" fill="rgba(255,255,255,0.14)"/>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
