// Only public assets and the two explicit modules are downloadable.
import { createReadStream, stat, mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {createGzip} from 'node:zlib';

const base = fileURLToPath(new URL('./', import.meta.url));
const root = path.join(base, 'public');
const modules = new Map([
  ['/shared.js', path.join(base, 'shared.js')],
  ['/vendor/three.module.js', path.join(base, 'node_modules', 'three', 'build', 'three.module.js')],
]);
const mime = {
  '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.html':'text/html; charset=utf-8',
  '.json':'application/json', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.png':'image/png', '.webp':'image/webp', '.avif':'image/avif', '.svg':'image/svg+xml',
  '.ico':'image/x-icon', '.woff2':'font/woff2', '.woff':'font/woff', '.ttf':'font/ttf',
  '.glb':'model/gltf-binary', '.mp3':'audio/mpeg', '.ogg':'audio/ogg', '.wav':'audio/wav'
};

export function assets(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Cache-Control', 'no-cache');
  const fail = code => { res.writeHead(code); res.end(); };
  if (!['GET','HEAD'].includes(req.method)) return fail(405);
  let url;
  try { url = decodeURIComponent(new URL(req.url,'http://localhost').pathname); }
  catch { return fail(400); }
  if (url === '/health') {
    res.writeHead(200, {'Content-Type':'application/json'});
    res.end('{"ok":true,"game":"starfall"}');
    return;
  }
  if (url === '/') url = '/index.html';
  if (url.includes('\\') || url.includes(':') || url.includes('\0') ||
      url.split('/').some(s => s.startsWith('.') || s.endsWith(' ') || s.endsWith('.'))) return fail(404);
  if (/^\/(orbit|io|europa|hull|crew)\.png$/.test(url) && (req.headers.accept||'').includes('image/webp')){
    url=url.replace('.png','.webp');
    res.setHeader('Vary','Accept');
  }
  const file = modules.get(url) || path.join(root, url);
  stat(file, (err, info) => {
    if (err || !info.isFile()) return fail(404);
    const gzip=/\.(js|css|html)$/.test(file)&&/\bgzip\b/.test(req.headers['accept-encoding']||'');
    const tag = 'W/"'+info.size+'-'+info.mtimeMs+(gzip?'-gz':'')+'"';
    if(gzip)res.setHeader('Vary','Accept-Encoding');
    if(!file.endsWith('.html'))res.setHeader('Cache-Control','private, max-age=240');
    res.setHeader('ETag',tag);
    if (req.headers['if-none-match'] === tag) return fail(304);
    res.writeHead(200, {
      'Content-Type':mime[path.extname(file).toLowerCase()] || 'application/octet-stream',
      ...(gzip?{'Content-Encoding':'gzip'}:{'Content-Length':info.size})
    });
    if (req.method === 'HEAD') return res.end();
    const body=createReadStream(file).on('error', () => res.destroy());
    if(gzip)body.pipe(createGzip({level:5})).pipe(res);
    else body.pipe(res);
  });
}

const digest = token => createHash('sha256').update(token).digest('hex');

// A single process owns the registry. A token is a bearer key for one browser profile.
export class Accounts {
  constructor(dir = process.env.STARFALL_DATA || path.join(base, 'data')) {
    mkdirSync(dir, { recursive:true });
    this.file = path.join(dir, 'accounts.json');
    const rows = existsSync(this.file) ? JSON.parse(readFileSync(this.file,'utf8')) : [];
    this.byName = new Map(rows.map(r => [r.user.toLowerCase(),r]));
    this.byToken = new Map(rows.map(r => [r.hash,r]));
  }
  save() {
    writeFileSync(this.file + '.tmp', JSON.stringify([...this.byName.values()], null, 2), {mode:0o600});
    renameSync(this.file + '.tmp', this.file);
  }
  restore(token) {
    if (typeof token === 'string' && token.length === 64) return this.byToken.get(digest(token));
  }
  register(name, user) {
    const key = user.toLowerCase();
    if (this.byName.has(key)) return;
    const token = randomBytes(32).toString('hex');
    const hash = digest(token);
    const account = { id:randomBytes(8).toString('hex'), name, user, hash, rating:1000, loadout:[0,6,8], wins:0, kills:0, deaths:0 };
    this.byName.set(key, account);
    this.byToken.set(hash, account);
    try { this.save(); }
    catch (e) {
      this.byName.delete(key);
      this.byToken.delete(hash);
      throw e;
    }
    return { account, token };
  }
}
