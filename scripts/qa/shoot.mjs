#!/usr/bin/env node
/**
 * Zrzuty ekranu i podstawowe kontrole strony w kilku szerokościach.
 * Użycie: node scripts/qa/shoot.mjs [url] [katalog]
 * Domyślnie: http://127.0.0.1:8080/  →  qa-output/
 */
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || 'qa-output';
const sizes = [[1440, 900], [1024, 768], [820, 1180], [768, 1024], [390, 844], [320, 640]];
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
let problems = 0;
for (const [w, h] of sizes) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2600); // animacja wejścia i otwarcia drzwi
  await page.screenshot({ path: `${out}/${w}-fold.png` });

  // Przewiń całą stronę, aby załadować obrazy z loading="lazy".
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
    await Promise.all([...document.images].filter((i) => !i.closest('dialog')).map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(800);
  const report = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const overflow = [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || el.closest('dialog, .hp, .sr-only, [hidden]')) return false;
      return r.width > 0 && (r.right > vw + 1 || r.left < -1);
    }).slice(0, 8).map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`);
    const broken = [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && !i.closest('dialog')).map((i) => i.currentSrc || i.src);
    const smallTargets = [...document.querySelectorAll('a, button, input, select, textarea')].filter((el) => {
      if (el.closest('dialog, .hp, [hidden]') || el.offsetParent === null) return false;
      if (el.closest('p, dd, li') && el.matches('a') && getComputedStyle(el).display === 'inline') return false;
      const r = el.getBoundingClientRect();
      return r.height > 0 && (r.height < 44 || r.width < 44);
    }).map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)} "${(el.textContent || '').trim().slice(0, 30)}"`);
    const sections = [...document.querySelectorAll('main > section')].map((s) => `${s.id}:${Math.round(s.getBoundingClientRect().height)}`);
    return { scrollWidth: document.documentElement.scrollWidth, vw, overflow, broken, smallTargets, sections, height: document.body.scrollHeight };
  });
  await page.screenshot({ path: `${out}/${w}-full.png`, fullPage: true });
  const bad = report.scrollWidth > report.vw || report.overflow.length || report.broken.length || errors.length;
  if (bad) problems += 1;
  console.log(`\n== ${w}x${h}  page height ${report.height}px  ${bad ? 'PROBLEMS' : 'ok'}`);
  console.log('  sections:', report.sections.join('  '));
  if (report.scrollWidth > report.vw) console.log(`  horizontal scroll: ${report.scrollWidth} > ${report.vw}`);
  if (report.overflow.length) console.log('  overflow:', report.overflow.join(', '));
  if (report.broken.length) console.log('  broken images:', report.broken.join(', '));
  if (report.smallTargets.length) console.log('  small tap targets:', report.smallTargets.join(' | '));
  if (errors.length) console.log('  console/network errors:', errors.join(' | '));
  await page.close();
}
await browser.close();
console.log(problems ? `\n${problems} widths with problems` : '\nAll widths clean');
