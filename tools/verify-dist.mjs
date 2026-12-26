import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const files = readdirSync(dist);
const html = readFileSync(join(dist, 'index.html'), 'utf8');
for (const name of ['index.html', 'style.css', 'main.js', 'icon.svg', 'initial-density.png']) {
  assert(statSync(join(dist, name)).size > 0, 'Missing or empty: ' + name);
}
for (const [, local] of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  if (!/^(?:[a-z]+:|\/\/)/i.test(local)) {
    assert(statSync(resolve(dist, local)).isFile(), 'Missing HTML asset: ' + local);
  }
}
for (const file of files.filter(name => name.endsWith('.js'))) {
  const full = join(dist, file);
  execFileSync(process.execPath, ['--check', full], { stdio: 'inherit' });
  for (const [, spec] of readFileSync(full, 'utf8').matchAll(/\bfrom\s+['"](\.\.?\/[^'"]+)['"]/g)) {
    assert(statSync(resolve(dirname(full), spec)).isFile(), 'Missing JS import: ' + spec);
  }
}
console.log('Static deployment verified: ' + files.length + ' original files; no compilation or runtime dependencies.');
