// Build a self-contained site for Chromium audits and Pages, without changing the no-build source.
import { copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const site = 'dist/pages';
await rm(site, { recursive: true, force: true });
await cp('apps/web', site, { recursive: true });
let html = await readFile(join(site, 'index.html'), 'utf8');
const { dependencies, devDependencies } = JSON.parse(await readFile('package.json', 'utf8'));
for (const [name, asset] of [
  ['react', 'umd/react.production.min.js'],
  ['react-dom', 'umd/react-dom.production.min.js'],
  ['htm', 'dist/htm.umd.js']
]) {
  const version = dependencies[name] ?? devDependencies[name];
  const dir = join('node_modules', name);
  const installed = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
  const pinned = name + '@' + version;
  const remote = 'https://unpkg.com/' + pinned + '/' + asset;
  if (installed.version !== version || !html.includes(remote)) throw new Error('Planner pin mismatch for ' + name);
  const target = join(site, 'vendor', pinned);
  await mkdir(target, { recursive: true });
  await copyFile(join(dir, asset), join(target, asset.split('/').at(-1)));
  await copyFile(join(dir, 'LICENSE'), join(target, 'LICENSE'));
  html = html.replace(remote, './vendor/' + pinned + '/' + asset.split('/').at(-1));
}
html = html.replace(' https://unpkg.com;', ';').replace(/ *<link rel="preconnect" href="https:\/\/unpkg\.com"[^>]*>/, '');
if (html.includes('unpkg.com')) throw new Error('Unexpected remote dependency in staged planner');
await writeFile(join(site, 'index.html'), html);
console.log('Staged planner with local browser dependencies in ' + site);
