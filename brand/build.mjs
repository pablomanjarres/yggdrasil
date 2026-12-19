// Run with Node and librsvg. All identity geometry lives here, including the lettering.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));

const ink = '#0B302A';
const pine = '#00654B';
const bud = '#C0F575';
const paper = '#F5F8F3';

function svg(width, height, content, title = 'Yggdrasil') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${title}">
${content}
</svg>\n`;
}

function at(x, y, scale, shape) {
  return `<g transform="translate(${x} ${y}) scale(${scale})">${shape}</g>`;
}

function tree(color) {
  // A single half of the crown and root system, mirrored on the trunk at x=32.
  const half = `<path fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round"
    d="M32 34C32 21 16 29 16 12M32 49C32 32 5 47 5 27M32 47C32 58 16 52 16 61"/>
    <circle cx="16" cy="12" r="5"/><circle cx="5" cy="27" r="5"/>`;
  return `<g fill="${color}">
    <path d="M29 5H35V61H29Z"/>
    <circle cx="32" cy="5" r="5"/><circle cx="32" cy="61" r="3"/>
    ${half}<g transform="translate(64 0) scale(-1 1)">${half}</g>
  </g>`;
}

// Original lettering on a shared 64-unit baseline. The double g uses one contour.
const letters = {
  Y: 'M0 2H14L29 29 44 2H58L35 41V64H23V41Z',
  g: 'M36 18H47V60C47 75 38 83 23 83C14 83 7 80 2 75L8 67C12 71 17 73 23 73C31 73 36 69 36 61V57C33 61 28 64 21 64C9 64 0 54 0 40.5S9 17 21 17C28 17 33 20 36 24ZM11.5 40.5C11.5 48.5 16.5 54 24 54S36.5 48.5 36.5 40.5 31.5 27 24 27 11.5 32.5 11.5 40.5Z',
  d: 'M36 0H47V64H36V58C33 62 28 65 21 65C9 65 0 55 0 41S9 17 21 17C28 17 33 20 36 24ZM11.5 41C11.5 49.5 16.5 55 24 55S36.5 49.5 36.5 41 31.5 27 24 27 11.5 32.5 11.5 41Z',
  r: 'M0 18H11V26C14 20 19 16 28 17V28C17 27 11.5 32 11.5 42V64H0Z',
  a: 'M2 25C7 20 14 17 23 17C36 17 43 24 43 36V64H32V59C29 63 23 65 17 65C7 65 0 60 0 51C0 41 8 36 22 36H32V35C32 29 28 26.5 22 26.5C16 26.5 12 28 8 32ZM32 44H22C15 44 11 46 11 50C11 54 14 56 19 56C27 56 32 52 32 46Z',
  s: 'M38 24L32 31C29 28 24 26 19 26C14 26 11 28 11 31C11 39 39 33 39 50C39 59 31 65 19 65C11 65 4 62 0 57L6 50C10 54 15 56 20 56C25 56 28 54 28 51C28 43 0 49 0 32C0 23 8 17 19 17C27 17 33 20 38 24Z',
  i: 'M1 18H12.5V64H1Z',
  l: 'M0 0H11.5V64H0Z',
};
const offsets = [0, 45, 98, 151, 207, 237, 286, 331, 353];
const wordWidth = 364.5;

function wordmark(color) {
  const outlines = [...'Yggdrasil'].map((letter, index) =>
    `<path transform="translate(${offsets[index]})" d="${letters[letter]}"/>`);
  return `<g fill="${color}" fill-rule="evenodd">
    ${outlines.join('\n    ')}
    <circle cx="337.75" cy="6.75" r="6.75"/>
  </g>`;
}

const lockup = (mark, text) => at(0, 1.5, 1.25, tree(mark)) + at(98, 0, 1, wordmark(text));
const app = `<rect width="100" height="100" rx="22" fill="${ink}"/>` + at(18, 18, 1, tree(bud));

function save(name, content) {
  writeFileSync(name + '.svg', content);
}

function render(source, target, width) {
  execFileSync('rsvg-convert', ['--width', String(width), '--output', target], { input: source });
}

save('symbol', svg(64, 64, tree(pine)));
save('symbol-dark', svg(64, 64, tree(bud)));
save('wordmark', svg(wordWidth, 83, wordmark(ink)));
save('lockup-horizontal', svg(98 + wordWidth, 83, lockup(pine, ink)));
save('lockup-dark', svg(98 + wordWidth, 83, lockup(bud, paper)));
save('app-icon', svg(100, 100, app));
render(svg(100, 100, app), 'app-icon.png', 512);

// The specimen is the only image that needs a locally installed typeface.
function label(x, y, text, size, color, weight = 400, anchor = 'start') {
  return `<text x="${x}" y="${y}" font-family="IBM Plex Sans" font-size="${size}"
    font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${text}</text>`;
}

const secondary = '#B0CCC2';
const line = x => `<path d="M850 ${x}h378" stroke="#36584F" stroke-width="1.5"/>`;
const preview = [
  `<rect width="1280" height="700" fill="${paper}"/>
   <path fill="${bud}" d="M0 430H302V700H0Z"/>
   <path fill="${pine}" d="M302 430H798V700H302Z"/>
   <path fill="${ink}" d="M798 0H1280V700H798Z"/>`,
  at(98.375, 132, 1.3, lockup(pine, ink)),
  label(399, 299, 'One core. Infinite branches.', 30, ink, 400, 'middle'),
  at(78, 492, 1.46, app),
  at(386, 527.65, 0.9, wordmark(paper)),
  at(850, 56, 0.40, lockup(bud, paper)),
  label(1228, 81, 'Only you', 19, secondary, 500, 'end'),
  line(122),
  label(850, 175, 'PAY-42   /   Plugin preview', 19, bud, 500),
  label(850, 235, 'Blocker owners', 40, paper, 600),
  label(850, 274, '2 open blockers', 22, secondary),
  line(312),
  label(850, 354, 'PAY-7', 21, bud, 600),
  label(958, 354, 'In progress', 20, paper),
  label(1228, 354, 'Ada', 20, paper, 500, 'end'),
  line(378),
  label(850, 420, 'PAY-8', 21, bud, 600),
  label(958, 420, 'To do', 20, paper),
  label(1228, 420, 'Unassigned', 20, paper, 500, 'end'),
  line(444),
  label(850, 496, 'Read linked issues and their owners.', 20, secondary),
  label(850, 527, 'Pin this tool first and use compact rows.', 20, secondary),
  `<rect x="850" y="582" width="172" height="58" rx="9" fill="${bud}"/>`,
  label(936, 618, 'Apply to me', 21, ink, 600, 'middle'),
  label(1088, 618, 'Edit', 21, paper, 500, 'middle'),
  label(1228, 618, 'Discard', 21, secondary, 500, 'end'),
].join('\n');
render(svg(1280, 700, preview), 'preview.png', 1280);
