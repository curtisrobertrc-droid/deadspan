// Pack the playable site for itch.io. Excludes the bot backend and docs.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'dist');
mkdirSync(outDir, { recursive: true });
const zip = join(outDir, 'deadspan-itch.zip');
if (existsSync(zip)) rmSync(zip);
const files = ['index.html', 'style.css', 'privacy.html', 'credits.html', 'CREDITS.md', '.nojekyll', 'js', 'assets', 'vendor'];
execFileSync('zip', ['-r', '-9', zip, ...files, '-x', '*/.DS_Store'], { cwd: root, stdio: 'inherit' });
const mb = statSync(zip).size / 1048576;
console.log(`wrote ${zip} (${mb.toFixed(2)} MB)`);
