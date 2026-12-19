import { backgroundColor } from '../src/live/intent.ts';

// Deterministic app background changes. The color is already validated by backgroundColor,
// and every value written below is a computed #rrggbb, so no request text reaches the CSS.
const HEX = /^#[0-9a-f]{6}$/;
const START = '/* ygg:background start */';
const END = '/* ygg:background end */';
const BLOCK = /\n*\/\* ygg:background start \*\/[\s\S]*?\/\* ygg:background end \*\/\n?/g;
const BRANDS = ['#075e49', '#b7e9b1'];

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hex = values => '#' + values.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const luminance = color => {
  const [r, g, b] = rgb(color).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function palette(paper) {
  const dark = contrast('#ffffff', paper) >= contrast('#000000', paper);
  const ink = (dark ? ['#f5f7f4', '#ffffff'] : ['#141a17', '#000000']).find(c => contrast(c, paper) >= 7) ?? (dark ? '#ffffff' : '#000000');
  const panel = mix(paper, ink, 0.06);
  const readable = (color, min) => contrast(color, paper) >= min && contrast(color, panel) >= min;
  let muted = ink;
  for (let t = 0.5; t > 0; t -= 0.05) {
    const candidate = mix(ink, paper, t);
    if (readable(candidate, 4.5)) { muted = candidate; break; }
  }
  const brand = BRANDS.find(c => readable(c, 3)) ?? ink;
  const button = contrast('#ffffff', brand) >= contrast('#000000', brand) ? '#ffffff' : '#000000';
  return {
    scheme: dark ? 'dark' : 'light',
    tokens: {
      paper, panel, rail: mix(paper, ink, 0.03), ink, muted, border: mix(paper, ink, 0.14), edge: mix(paper, ink, 0.2),
      hover: mix(paper, ink, 0.1), brand, button,
    },
  };
}

// Returns complete theme.css: the person's CSS untouched, with one managed block at the end
// that sets the background and matching foreground tokens for both light and dark mode.
export function themeWithBackground(css, color) {
  if (!HEX.test(color)) throw new Error('Unsupported color');
  const { scheme, tokens } = palette(color);
  const lines = Object.entries(tokens).map(([name, value]) => '  --' + name + ': ' + value + ';');
  const block = [START, '.app,\n.app.dark {', '  color-scheme: ' + scheme + ';', ...lines, '}', END].join('\n');
  const base = String(css ?? '').replace(BLOCK, '\n').trimEnd();
  return (base ? base + '\n\n' : '') + block + '\n';
}

// `files` is the browser's current app source set. Returns a code proposal or null for the model.
export function backgroundEdit(request, files) {
  const color = backgroundColor(request);
  if (!color) return null;
  const current = typeof files?.['theme.css'] === 'string' ? files['theme.css'] : '';
  const css = themeWithBackground(current, color);
  return {
    type: 'code',
    text: 'Set the app background to ' + color + ' with readable text, borders and buttons in light and dark mode.',
    edits: { 'theme.css': css },
  };
}
