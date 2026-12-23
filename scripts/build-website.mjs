// Run with Node.js. Only the files used by the download page go into the site.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'releases', 'PinFlow-Website');
const html = await readFile(join(root, 'website/index.html'), 'utf8');
const references = [...html.matchAll(/(?:src|href)="\.\.\/((?:public|docs)\/[^"]+)"/g)]
  .map(match => match[1]);
const screenshots = ['blocks', 'code', 'rover', 'circuit-3d-light', 'lcd-circuit']
  .map(name => 'docs/screenshots/' + name + '.png');

async function copy(source, destination) {
  const target = join(output, destination);
  await mkdir(dirname(target), {recursive: true});
  await copyFile(join(root, source), target);
}

for (const path of new Set([...references, ...screenshots])) await copy(path, path);
for (const path of ['site.css', 'site.js', 'assets/circuit.webp', 'assets/manrope.woff2', 'assets/manrope-license.txt']) {
  await copy('website/' + path, path);
}
await writeFile(join(output, 'index.html'), html.replaceAll('"../', '"./'));
console.log('Website ready in', output);
