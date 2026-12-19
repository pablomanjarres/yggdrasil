import { backgroundColor } from '../src/live/intent.ts';
import { themeWithBackground } from '../src/live/palette.ts';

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
