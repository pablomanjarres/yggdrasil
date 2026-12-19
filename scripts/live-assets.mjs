import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');
function save(path, data) {
  if (!existsSync(path) || read(path) !== data) writeFileSync(path, data);
}

const catalog = {};
for (const name of readdirSync('src/live/defaults').sort()) catalog[name] = read('src/live/defaults/' + name);
for (const name of readdirSync('static/panel/styles').sort()) {
  if (!name.endsWith('.css') || name === 'live-editor.css') continue;
  catalog['styles/' + name] = read('static/panel/styles/' + name).replace(/^@import .*\n+/, '');
}
save('src/live/catalog.json', JSON.stringify(catalog, null, 2) + '\n');

// Translate QuickJS ahead of time. The browser needs neither dynamic JS evaluation
// nor a WebAssembly exception in the embedding product's content security policy.
const dir = 'static/panel/live/generated/';
const source = 'node_modules/@jitl/quickjs-wasmfile-release-sync/dist/';
mkdirSync(dir, { recursive: true });
const pkg = JSON.parse(read('package.json'));
const version = [pkg.devDependencies.binaryen, pkg.devDependencies['@jitl/quickjs-wasmfile-release-sync']].join('-');
if (!existsSync(dir + 'engine.mjs') || !existsSync(dir + 'version') || read(dir + 'version') !== version) {
  execFileSync(process.execPath, ['node_modules/binaryen/bin/wasm2js', source + 'emscripten-module.wasm',
    '--emscripten', '-O1', '--enable-bulk-memory', '--enable-sign-ext', '--enable-nontrapping-float-to-int',
    '-o', dir + 'engine.js']);
  save(dir + 'engine.mjs', read(dir + 'engine.js') + '\nexport default instantiate;\n');
  save(dir + 'version', version);
}
save(dir + 'ffi.mjs', read(source + 'ffi.mjs').split('//# sourceMappingURL=')[0]);
save(dir + 'glue.mjs', read(source + 'emscripten-module.browser.mjs')
  .replace('new URL("emscripten-module.wasm",import.meta.url)', '"unused.wasm"'));
save(dir + 'variant.mjs', `import instantiate from './engine.mjs';
import glue from './glue.mjs';
import { QuickJSFFI } from './ffi.mjs';
export default {
  type: 'sync',
  importFFI: async () => QuickJSFFI,
  importModuleLoader: async () => opt => glue({ ...opt, instantiateWasm(info, receive) {
    const exports = instantiate(info);
    receive({ exports });
    return exports;
  }}),
};`);
save(dir + 'variant.d.mts', "export { default } from '@jitl/quickjs-wasmfile-release-sync';\n");
