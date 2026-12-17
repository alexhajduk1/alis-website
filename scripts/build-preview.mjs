#!/usr/bin/env node
/**
 * Wersja podglądowa strony do otwarcia jako artefakt w czacie Claude (podglad/).
 * Uruchamiaj po `npm run build`. Różnice względem dist/:
 *  - bez plików AVIF (podgląd przyjmuje WebP/JPEG/PNG) – zostają źródła WebP i JPEG,
 *  - font Archivo z Google Fonts zamiast plików woff2,
 *  - bez PHP i plików serwera (formularz ich nie potrzebuje: pokazuje tylko treść SMS-a do skopiowania),
 *  - meta claude:search dla wyszukiwarki artefaktów.
 */
import { cp, readFile, rm, writeFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'podglad');

const SKIP = /\.(avif|php|woff2)$|\.htaccess$|robots\.txt$|sitemap\.xml$|404\.html$|OFL-Archivo\.txt$/;
await rm(OUT, { recursive: true, force: true });
await cp(DIST, OUT, { recursive: true, filter: (src) => !SKIP.test(src) });

const mustReplace = (s, re, to, label) => {
  const out = s.replace(re, to);
  if (out === s) throw new Error(`Nie znaleziono w szablonie: ${label}`);
  return out;
};

let html = await readFile(path.join(OUT, 'index.html'), 'utf8');
html = mustReplace(html, /<source type="image\/avif"[^>]*>/g, '', 'źródła AVIF');
html = mustReplace(html, /<link rel="preload" as="image" type="image\/avif" imagesrcset="([^"]*)"/,
  (_, set) => `<link rel="preload" as="image" type="image/webp" imagesrcset="${set.replace(/\.avif/g, '.webp')}"`, 'preload AVIF');
html = mustReplace(html, /\s*<link rel="preload" href="assets\/fonts\/[^"]+" as="font"[^>]*>/g, '', 'preload fontów');
html = mustReplace(html, /(<link rel="stylesheet" href="assets\/css\/style\.css[^"]*">)/,
  '<link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
  + '  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&amp;display=swap">\n  $1', 'arkusz stylów');
html = mustReplace(html, /(<title>[^<]*<\/title>)/,
  '$1\n  <meta name="claude:search" content="Jednostronicowa strona internetowa firmy montującej drzwi wewnętrzne i zewnętrzne w Gdańsku. '
  + 'Pokazuje ofertę (także drzwi przesuwne, kasety, szklane tafle i lustra), galerię realizacji z albumami zdjęć, filtrami i podglądem, zasady pracy oraz kontakt z formularzem. '
  + 'Jasny, ciepły układ z grafitowym tekstem, brązowym akcentem i dużymi zdjęciami drzwi. Strona wizytówka, landing page firmy remontowej.">', 'tytuł');
await writeFile(path.join(OUT, 'index.html'), html);

let css = await readFile(path.join(OUT, 'assets/css/style.css'), 'utf8');
css = mustReplace(css, /@font-face\s*\{[^}]*font-family:\s*'Archivo';[^}]*\}\s*/g, '', '@font-face Archivo');
await writeFile(path.join(OUT, 'assets/css/style.css'), css);

// Podsumowanie
const files = [];
const walk = async (d) => { for (const f of await readdir(d)) { const p = path.join(d, f); (await stat(p)).isDirectory() ? await walk(p) : files.push(p); } };
await walk(OUT);
const bytes = (await Promise.all(files.map((f) => stat(f)))).reduce((n, s) => n + s.size, 0);
console.log(`✓ podglad/ gotowy: ${files.length} plików, ${(bytes / 1048576).toFixed(1)} MB`);
