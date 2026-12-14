// Pack the playable site.
// itch zip: the GitHub Pages / Telegram / itch build, no portal SDK.
// Y8 zip: the same files with window.PORTAL='y8' and the Y8 SDK tag injected into a copy of index.html.
// The source index.html is not modified. New files under js/ are included because the whole js tree is packed.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'dist');
mkdirSync(outDir, { recursive: true });
const files = ['index.html', 'style.css', 'privacy.html', 'credits.html', 'CREDITS.md', '.nojekyll', 'js', 'assets', 'vendor'];

const itch = join(outDir, 'deadspan-itch.zip');
if (existsSync(itch)) rmSync(itch);
execFileSync('zip', ['-r', '-9', itch, ...files, '-x', '*/.DS_Store'], { cwd: root, stdio: 'inherit' });

const stage = join(outDir, 'y8-stage');
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const name of files) cpSync(join(root, name), join(stage, name), { recursive: true });
let html = readFileSync(join(stage, 'index.html'), 'utf8');
if (html.includes('y8.min.js') || html.includes('window.PORTAL')) throw new Error('refusing to inject: source index.html already mentions Y8');
html = html.replace('<head>', '<head>\n<script>window.PORTAL=\'y8\';</script>\n<script src="https://cdn.y8.com/minimal-sdk/2-0/y8.min.js" async></script>\n');
writeFileSync(join(stage, 'index.html'), html);
const y8 = join(outDir, 'deadspan-y8.zip');
if (existsSync(y8)) rmSync(y8);
execFileSync('zip', ['-r', '-9', y8, '.'], { cwd: stage, stdio: 'inherit' });

function list(zip) {
  return execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).split('\n').filter(Boolean);
}
function stripSpec(spec) {
  return spec.split('?')[0].split('#')[0];
}
function pushRef(into, spec) {
  if (!spec || spec.startsWith('http:') || spec.startsWith('https:') || spec.startsWith('data:') || spec.startsWith('//') || spec.startsWith('#')) return;
  into.add(stripSpec(spec).replace(/^\.\//, ''));
}
function collectRefs() {
  const refs = new Set(['js/coach.js', 'js/daily.js', 'assets/chars/cast.json', 'assets/chars/cast.bin']);
  const walk = dir => {
    for (const name of readdirSync(dir)) {
      const abs = join(dir, name);
      if (statSync(abs).isDirectory()) { walk(abs); continue; }
      if (!name.endsWith('.js')) continue;
      const text = readFileSync(abs, 'utf8');
      const relDir = dirname(abs.slice(root.length + 1));
      for (const m of text.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
        let spec = stripSpec(m[1]);
        if (!spec.endsWith('.js')) spec += '.js';
        refs.add(normalize(join(relDir, spec)).replace(/\\/g, '/'));
      }
      for (const m of text.matchAll(/assets\/[\w./-]+\.(?:webp|png|svg|json|bin|woff2)/g)) refs.add(m[0]);
    }
  };
  walk(join(root, 'js'));
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) pushRef(refs, m[1]);
  const css = readFileSync(join(root, 'style.css'), 'utf8');
  for (const m of css.matchAll(/url\((['"]?)([^'")]+)\1\)/g)) pushRef(refs, m[2]);
  const assetsJs = readFileSync(join(root, 'js/assets.js'), 'utf8');
  const list = assetsJs.match(/const LIST = \[([^\]]+)\]/);
  if (!list) throw new Error('could not read the sprite list');
  for (const name of list[1].matchAll(/'([^']+)'/g)) refs.add('assets/img/' + name[1] + '.webp');
  return refs;
}

const required = collectRefs();
for (const zip of [itch, y8]) {
  const names = new Set(list(zip));
  if (!names.has('js/daily.js')) throw new Error(zip + ' is missing js/daily.js');
  if (!names.has('index.html')) throw new Error(zip + ' is missing index.html');
  const missing = [...required].filter(r => !names.has(r));
  if (missing.length) throw new Error(zip + ' is missing ' + missing.join(', '));
  console.log(zip + ' has ' + required.size + ' referenced files');
}
const y8html = execFileSync('unzip', ['-p', y8, 'index.html'], { encoding: 'utf8' });
const itchHtml = execFileSync('unzip', ['-p', itch, 'index.html'], { encoding: 'utf8' });
if (y8html.split('y8.min.js').length !== 2 || y8html.split("window.PORTAL='y8'").length !== 2) throw new Error('Y8 zip SDK snippet did not land once');
if (itchHtml.includes('y8.min.js') || itchHtml.includes('window.PORTAL')) throw new Error('itch zip picked up a Y8 reference');

const itchMb = statSync(itch).size / 1048576;
const y8Mb = statSync(y8).size / 1048576;
console.log(`wrote ${itch} (${itchMb.toFixed(2)} MB)`);
console.log(`wrote ${y8} (${y8Mb.toFixed(2)} MB)`);
