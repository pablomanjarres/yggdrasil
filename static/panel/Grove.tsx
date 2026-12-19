import { memo } from 'react';

// One small ink landscape. A fixed seed keeps the silhouette identical on every render.
function landscape() {
  let seed = 11;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const dots: string[] = [];
  function fleck(x: number, y: number, level: number, length = 1) {
    const px = Math.round(x), py = Math.round(y);
    dots[level] = (dots[level] || '') + 'M' + px + ' ' + py + 'h' + length;
  }
  for (let x = 4; x < 244; x++) {
    const d = Math.abs(x - 124);
    const ridge = 47 + 3 * Math.cos(x / 12) + 3 * Math.sin(x / 9) + d * .039;
    for (let y = Math.round(ridge + rand()); y < 56; y++) {
      if (rand() > d / 125) fleck(x, y, y < ridge + 2 ? 1 : 0);
    }
    const hill = 51 + Math.sin(x / 11) * 2 + Math.cos(x / 7);
    for (let y = hill; y < 58; y++) {
      if (rand() > d / 98 + (y - hill) * .064) fleck(x, y, rand() < .5 ? 1 : 2);
    }
    if (d > 27 && d < 88 && rand() > .81) {
      const height = Math.ceil(rand() * 8);
      for (let i = 0; i < height; i++) {
        const size = Math.floor(i / 4);
        fleck(x - size, hill - height + i, 2, 1 + 2 * size);
      }
    }
  }
  for (let i = 0; i < 550; i++) {
    const x = rand() * 90 - 45;
    const y = 51 + Math.abs(x) * .11 + rand() * 5;
    if (rand() > Math.abs(x) / 45) fleck(124 + x, y, Math.floor(rand() * 4) + 1, 2);
  }
  const shade = ['#e8f0e5', '#cbdece', '#91b9a2', '#559476', '#276750', '#174c3a'];
  const leaves = [
    [-22, 30, 11, 6], [24, 28, 10, 6], [-15, 23, 12, 9], [15, 23, 13, 9],
    [-3, 25, 12, 12], [7, 17, 11, 8], [-8, 16, 10, 7], [0, 12, 10, 7],
  ];
  for (const [dx, dy, w, h] of leaves) {
    for (let i = 0; i < 380; i++) {
      const x = rand() * 2 - 1, y = rand() * 2 - 1;
      if (x * x + y * y > .8 + rand() * .4) continue;
      const value = Math.min(5, Math.max(1, Math.floor(3.5 + y * 1.55 + x * .5 + rand())));
      fleck(123 + dx + x * w, dy + y * h, value, rand() > .4 ? 2 : 1);
    }
  }
  return dots.map((d, i) => <path key={i} stroke={shade[i]} d={d} />);
}

export const Grove = memo(function Grove() {
  return <svg className="grove" viewBox="0 0 248 60" aria-hidden="true">
    <circle cx="164" cy="23" r="8" fill="#F1C88D"/>
    <g stroke="#51836e" fill="none" strokeWidth=".85">
      <path d="M72 25q2 0 3 2q1-2 3-2m-14 6q2 0 3 2q1-2 3-2m9-13q1.5.1 2.5 1.5q1-1.5 2.5-1.5" />
    </g>
    <g shapeRendering="crispEdges">{landscape()}</g>
    <path fill="#153f34" d="M109 55C121 51 123 49 121 41Q119 37 108 34L101 30L110 33L108 27L113 34L121 36L116 26L123 34L124 20L126 36L135 29L138 23L137 30L145 28L135 33L127 41C126 49 130 52 139 54L128 53L132 56L123 54L116 56L119 53Z"/>
  </svg>;
});
