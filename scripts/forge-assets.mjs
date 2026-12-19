import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Forge serves Custom UI from an installation-specific subpath.
// Make initial tags, lazy chunks, imported images and CSS font URLs relative to that path.
const root = 'static/panel/forge-dist';
const html = join(root, 'index.html');
const source = await readFile(html, 'utf8');
const markup = source
  .replaceAll('"/_next/', '"./_next/')
  .replace(/<link [^>]*rel="preconnect"[^>]*\/>/g, '')
  .replace(/(<script id="__NEXT_DATA__"[^>]*>)([^<]+)(<\/script>)/, (_, start, json, end) => {
    const data = JSON.parse(json);
    return start + JSON.stringify({ ...data, assetPrefix: '.' }) + end;
  });
if (!markup.includes('"assetPrefix":"."')) throw Error('Missing relative Next.js asset prefix');
await writeFile(html, markup);

const assetRoot = join(root, '_next', 'static');
for (const file of await readdir(assetRoot, { recursive: true })) {
  const path = join(assetRoot, file);
  if (!/\.(css|js)$/.test(file)) continue;
  const text = await readFile(path, 'utf8');
  const relative = file.endsWith('.css')
    ? text.replaceAll('url(/_next/static/media/', 'url(../media/')
    : text.replaceAll('"/_next/static/media/', '"./_next/static/media/');
  if (text !== relative) await writeFile(path, relative);
}
