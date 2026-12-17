import { cp, copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const out = 'dist-vercel';
await rm(out, { recursive: true, force: true });
await mkdir(join(out, 'vendor'), { recursive: true });
await cp('public', out, { recursive: true, filter: p => !p.endsWith('.png') });
for (const name of await readdir('public')) {
  if (!/\.(js|css|html)$/.test(name)) continue;
  let src = await readFile(join('public', name), 'utf8');
  src = src
    .replaceAll('.png', '.webp')
    .replace('<html lang="en">', '<html lang="en" data-cloud>')
    .replaceAll("'/shared.js'", "'./shared.js'")
    .replaceAll("'/vendor/three.module.js'", "'./vendor/three.module.js'");
  await writeFile(join(out, name), src);
}
await copyFile('shared.js', join(out, 'shared.js'));
await copyFile('node_modules/three/build/three.module.js', join(out, 'vendor/three.module.js'));
const vercelConfig = {
  cleanUrls: false,
  trailingSlash: false,
  headers: [
    {
      source: '/(.*)',
      headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }]
    },
    {
      source: '/(fonts|gear|maps|vendor)/(.*)',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }]
    }
  ]
};
await writeFile(join(out, 'vercel.json'), JSON.stringify(vercelConfig, null, 2) + '\n');
console.log('Vercel bundle built in', out);
