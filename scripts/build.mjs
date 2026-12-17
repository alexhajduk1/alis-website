#!/usr/bin/env node
/**
 * ALIS – build strony.
 *
 *  1. Skaluje zdjęcia z source-photos/ (wg content/photos.json) do AVIF / WebP / JPEG
 *     w kilku szerokościach (cache w .cache/img – przy kolejnych buildach liczy tylko nowe pliki).
 *  2. Składa dist/index.html z src/index.html, rozwijając znaczniki:
 *       <!-- @picture slug="..." sizes="..." class="..." [eager] -->
 *       <!-- @preload slug="..." sizes="..." -->
 *       <!-- @gallery group="..." -->   (realizacje z content/realizacje.json)
 *       <!-- @head-url -->   (canonical + og:url, gdy w site.config.json ustawiono siteUrl)
 *  3. Kopiuje CSS, JS, fonty, PHP i pliki serwera do dist/ i dopisuje do linków hash wersji.
 *  4. Gdy znany jest adres strony: generuje sitemap.xml i absolutne adresy w metadanych.
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const CACHE = path.join(ROOT, '.cache', 'img');
const PHOTOS_DIR = path.join(ROOT, 'source-photos');
const IMG_URL = 'assets/img/realizacje';

const WIDTHS = [480, 800, 1200, 1600, 2000];
const FORMATS = {
  avif: { fn: 'avif', opts: { quality: 52, effort: 5 } },
  webp: { fn: 'webp', opts: { quality: 74, effort: 5 } },
  jpg: { fn: 'jpeg', opts: { quality: 78, mozjpeg: true, progressive: true } },
};

const config = JSON.parse(await readFile(path.join(ROOT, 'site.config.json'), 'utf8'));
const siteUrl = (config.siteUrl || '').replace(/\/+$/, '');
const { photos } = JSON.parse(await readFile(path.join(ROOT, 'content', 'photos.json'), 'utf8'));
const bySlug = new Map(photos.map((p) => [p.slug, p]));
const { groups } = JSON.parse(await readFile(path.join(ROOT, 'content', 'realizacje.json'), 'utf8'));
const MIN_PHOTOS = 6;
const MAX_PHOTOS = 10;

// Każde zdjęcie realizacji musi istnieć w photos.json i należeć tylko do jednej realizacji.
function checkRealizations() {
  const owner = new Map();
  const report = [];
  for (const g of groups) {
    for (const r of g.realizations) {
      for (const slug of r.photos) {
        if (!bySlug.has(slug)) throw new Error(`Realizacja „${r.name}”: nieznane zdjęcie ${slug}`);
        if (owner.has(slug)) throw new Error(`Zdjęcie ${slug} jest w dwóch realizacjach: „${owner.get(slug)}” i „${r.name}”`);
        owner.set(slug, r.name);
      }
      if (r.cover && !r.photos.includes(r.cover)) throw new Error(`Realizacja „${r.name}”: okładki ${r.cover} nie ma w jej zdjęciach`);
      const n = r.photos.length;
      if (n < MIN_PHOTOS) report.push(`  ${r.name}: ${n} z ${MIN_PHOTOS}–${MAX_PHOTOS} (brakuje ${MIN_PHOTOS - n})`);
      if (n > MAX_PHOTOS) report.push(`  ${r.name}: ${n}, więcej niż ${MAX_PHOTOS}`);
    }
  }
  return report;
}
const realizationReport = checkRealizations();

const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const short = (buf) => createHash('sha1').update(buf).digest('hex').slice(0, 8);

/* ---------- 1. Zdjęcia ---------- */
async function buildPhoto(photo) {
  const srcFile = path.join(PHOTOS_DIR, photo.file);
  const srcStat = await stat(srcFile);
  let base = sharp(srcFile).rotate();
  if (photo.crop) base = base.extract(photo.crop);
  const buf = await base.toBuffer();
  const meta = await sharp(buf).metadata();
  const widths = [...new Set(WIDTHS.filter((w) => w < meta.width).concat(Math.min(meta.width, WIDTHS.at(-1))))].sort((a, b) => a - b);
  // Klucz cache zależy od pliku źródłowego, kadrowania i ustawień jakości.
  const key = short(Buffer.from(JSON.stringify([srcStat.size, srcStat.mtimeMs, photo.crop ?? null, FORMATS])));
  const variants = [];
  for (const w of widths) {
    for (const [ext, f] of Object.entries(FORMATS)) {
      const name = `${photo.slug}-${w}.${ext}`;
      const cached = path.join(CACHE, `${photo.slug}-${w}-${key}.${ext}`);
      if (!existsSync(cached)) await sharp(buf).resize({ width: w, withoutEnlargement: true })[f.fn](f.opts).toFile(cached);
      variants.push({ w, ext, name, cached });
    }
  }
  return { ...photo, width: meta.width, height: meta.height, widths, variants };
}

/* ---------- 2. Szablon ---------- */
function srcset(p, ext) {
  return p.widths.map((w) => `${IMG_URL}/${p.slug}-${w}.${ext} ${w}w`).join(', ');
}
function fallbackSrc(p) {
  const w = p.widths.find((x) => x >= 1200) ?? p.widths.at(-1);
  return `${IMG_URL}/${p.slug}-${w}.jpg`;
}
function pictureHtml(p, { sizes = '100vw', cls = '', eager = false, alt } = {}) {
  const loading = eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
  return `<picture>` +
    `<source type="image/avif" srcset="${srcset(p, 'avif')}" sizes="${sizes}">` +
    `<source type="image/webp" srcset="${srcset(p, 'webp')}" sizes="${sizes}">` +
    `<img src="${fallbackSrc(p)}" srcset="${srcset(p, 'jpg')}" sizes="${sizes}" width="${p.width}" height="${p.height}" alt="${escAttr(alt ?? p.alt)}" ${loading} decoding="async"${cls ? ` class="${cls}"` : ''}>` +
    `</picture>`;
}
function attrs(str) {
  const out = {};
  for (const m of str.matchAll(/([a-z-]+)(?:="([^"]*)")?/g)) out[m[1]] = m[2] ?? true;
  return out;
}
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const photoCount = (n) => {
  const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20);
  return `${n} ${n === 1 ? 'zdjęcie' : few ? 'zdjęcia' : 'zdjęć'}`;
};
const hasPhotos = (r) => r.photos.length > 0;
const categoryOf = (r) => r.category ?? bySlug.get(r.cover ?? r.photos[0]).category;

// Galeria realizacji: w siatce okładka, w ukrytym .g-album pełna lista zdjęć dla podglądu.
// Zdjęcia albumu nie mają <img>, więc wczytują się dopiero po otwarciu podglądu.
function galleryHtml(group, built) {
  const sizesWide = '(min-width: 1024px) 46vw, (min-width: 768px) 62vw, 100vw';
  const sizesTall = '(min-width: 1024px) 23vw, (min-width: 768px) 31vw, 50vw';
  const full = (p) => ({
    href: `${IMG_URL}/${p.slug}-${p.widths.at(-1)}.jpg`,
    srcset: p.variants.filter((v) => v.ext === 'webp').map((v) => `${IMG_URL}/${v.name} ${v.w}w`).join(', '),
  });
  return group.realizations.map((r) => {
    if (!hasPhotos(r)) {
      return `
          <li class="g-item g-item--tall g-item--todo">
            <div class="g-todo">
              <p class="g-todo-name">${escHtml(r.name)}</p>
              <p class="g-todo-text">[DO UZUPEŁNIENIA] ${MIN_PHOTOS}–${MAX_PHOTOS} zdjęć z&nbsp;jednej realizacji</p>
            </div>
          </li>`;
    }
    const album = r.photos.map((slug) => built.get(slug));
    const start = r.cover ? r.photos.indexOf(r.cover) : 0;
    const c = album[start];
    const n = album.length;
    const label = n > 1 ? `Zobacz realizację: ${r.name}, ${photoCount(n)}` : `Powiększ zdjęcie: ${c.alt}`;
    const links = album.map((p) => {
      const f = full(p);
      return `<a href="${f.href}" data-full-srcset="${f.srcset}" data-width="${p.width}" data-height="${p.height}" data-alt="${escAttr(p.alt)}"${p.badge ? ` data-badge="${escAttr(p.badge)}"` : ''}></a>`;
    }).join('');
    return `
          <li class="g-item g-item--${c.layout}" data-category="${categoryOf(r)}">
            <a class="g-link" href="${full(c).href}" data-album-start="${start}" data-name="${escAttr(r.name)}" aria-label="${escAttr(label)}">
              ${pictureHtml(c, { sizes: c.layout === 'wide' ? sizesWide : sizesTall, cls: 'g-img' })}
              ${n > 1 ? `<span class="g-badge" aria-hidden="true">${photoCount(n)}</span>` : ''}
            </a>
            <div class="g-album" hidden>${links}</div>
          </li>`;
  }).join('');
}

async function buildHtml(file, built, hashes) {
  let html = await readFile(path.join(SRC, file), 'utf8');
  const get = (slug) => {
    const p = built.get(slug);
    if (!p) throw new Error(`Nieznane zdjęcie w szablonie: ${slug}`);
    return p;
  };
  html = html.replace(/<!-- @picture ([^>]*?) -->/g, (_, a) => {
    const o = attrs(a);
    return pictureHtml(get(o.slug), { sizes: o.sizes, cls: o.class, eager: !!o.eager, alt: o.alt });
  });
  html = html.replace(/<!-- @preload ([^>]*?) -->/g, (_, a) => {
    const o = attrs(a);
    const p = get(o.slug);
    return `<link rel="preload" as="image" type="image/avif" imagesrcset="${srcset(p, 'avif')}" imagesizes="${o.sizes}" fetchpriority="high">`;
  });
  html = html.replace(/<!-- @gallery ([^>]*?) -->/g, (_, a) => {
    const g = groups.find((x) => x.id === attrs(a).group);
    if (!g) throw new Error(`Nieznana grupa galerii: ${a}`);
    return galleryHtml(g, built);
  });
  // Liczniki filtrów: realizacje ze zdjęciami w grupie z filtrami.
  const filtered = groups.filter((g) => g.filters).flatMap((g) => g.realizations).filter(hasPhotos);
  html = html.replace(/\{\{count:(\w+)\}\}/g, (_, c) => String(c === 'all' ? filtered.length : filtered.filter((r) => categoryOf(r) === c).length));
  html = html.replace('<!-- @head-url -->', siteUrl
    ? `<link rel="canonical" href="${siteUrl}/">\n  <meta property="og:url" content="${siteUrl}/">`
    : '<!-- Adres strony nieustawiony: uzupełnij siteUrl w site.config.json, aby dodać canonical, og:url i sitemap.xml -->');
  const abs = (u) => (siteUrl ? `${siteUrl}/${u}` : u);
  html = html.replace(/\{\{abs:([^}]+)\}\}/g, (_, u) => abs(u));
  html = html.replace(/\{\{year\}\}/g, String(new Date().getFullYear()));
  html = html.replace(/\{\{site-url\}\}/g, siteUrl ? `${siteUrl}/` : '');
  html = html.replace(/(href|src)="(assets\/(?:css|js)\/[^"?]+)"/g, (m, attr, u) => `${attr}="${u}?v=${hashes[u] ?? '1'}"`);
  // Polska typografia: jednoliterowe spójniki i przyimki nie zostają na końcu wiersza
  // (twarda spacja po „i”, „w”, „z”, „o”, „a”, „u”). Tylko tekst w <body>, z pominięciem skryptów.
  html = html.replace(/<body[\s\S]*<\/body>/, (body) => body
    .split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>)/)
    .map((part) => (part.startsWith('<') ? part : part.replace(/(^|[\s(„])([aiouwzAIOUWZ])[ \t]+(?=\S)/g, '$1$2&nbsp;')))
    .join(''));
  // Usuń puste pola "url" z JSON-LD, gdy adres strony nie jest znany.
  if (!siteUrl) html = html.replace(/\s*"(url|@id)": "",?/g, '');
  await writeFile(path.join(DIST, file), html);
}

/* ---------- Ikony i obraz do udostępniania ---------- */
const MARK_SVG = (size, pad = 0) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="${pad ? 0 : 12}" fill="#1E1D1B"/>
  <path d="M20 52V14h24v38" fill="none" stroke="#C49E70" stroke-width="3.2" stroke-linecap="square"/>
  <path d="M25 52V19h14v33" fill="none" stroke="#EDE6DA" stroke-width="2"/>
  <rect x="34" y="34" width="2.6" height="6" fill="#C49E70"/>
  <path d="M14 52h36" stroke="#C49E70" stroke-width="3.2"/>
</svg>`;

async function buildIcons() {
  const dir = path.join(DIST, 'assets', 'img');
  await writeFile(path.join(dir, 'favicon.svg'), MARK_SVG(64));
  await sharp(Buffer.from(MARK_SVG(180, 1))).png().toFile(path.join(dir, 'apple-touch-icon.png'));
  await sharp(Buffer.from(MARK_SVG(32))).png().toFile(path.join(dir, 'favicon-32.png'));
  // Obraz Open Graph 1200×630 z realnej realizacji (hero).
  const hero = photos.find((p) => p.slug === config.ogImageSlug) ?? photos[0];
  await sharp(path.join(PHOTOS_DIR, hero.file)).rotate()
    .resize(1200, 630, { fit: 'cover', position: 'attention' })
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(path.join(dir, 'og-alis.jpg'));
}

/* ---------- Główny przebieg ---------- */
const t0 = Date.now();
await mkdir(CACHE, { recursive: true });
await rm(DIST, { recursive: true, force: true });
await mkdir(path.join(DIST, IMG_URL), { recursive: true });

const built = new Map();
for (const p of photos) built.set(p.slug, await buildPhoto(p));
for (const p of built.values()) {
  for (const v of p.variants) await cp(v.cached, path.join(DIST, IMG_URL, v.name));
}

// Statyczne pliki: assets (css/js/fonts), PHP, pliki serwera.
await cp(path.join(SRC, 'assets'), path.join(DIST, 'assets'), { recursive: true });
for (const f of await readdir(SRC)) {
  if (/\.(php|txt|xml|webmanifest)$/.test(f) || f === '.htaccess') await cp(path.join(SRC, f), path.join(DIST, f));
}

const hashes = {};
for (const u of ['assets/css/style.css', 'assets/js/main.js']) hashes[u] = short(await readFile(path.join(DIST, u)));

for (const f of (await readdir(SRC)).filter((x) => x.endsWith('.html'))) await buildHtml(f, built, hashes);
await buildIcons();

// robots.txt + sitemap.xml
let robots = 'User-agent: *\nAllow: /\n';
if (siteUrl) {
  const today = new Date().toISOString().slice(0, 10);
  await writeFile(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${siteUrl}/</loc><lastmod>${today}</lastmod></url>
</urlset>
`);
  robots += `\nSitemap: ${siteUrl}/sitemap.xml\n`;
}
await writeFile(path.join(DIST, 'robots.txt'), robots);

const count = [...built.values()].reduce((n, p) => n + p.variants.length, 0);
if (realizationReport.length) console.log(`! Realizacje z liczbą zdjęć spoza ${MIN_PHOTOS}–${MAX_PHOTOS}:\n${realizationReport.join('\n')}`);
console.log(`✓ dist/ gotowy: ${photos.length} zdjęć (${count} wariantów), ${siteUrl ? `adres ${siteUrl}` : 'bez adresu domeny'} – ${((Date.now() - t0) / 1000).toFixed(1)} s`);
