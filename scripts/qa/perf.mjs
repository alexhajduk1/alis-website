#!/usr/bin/env node
/**
 * Pomiar wydajności: waga pierwszego ładowania, LCP i CLS.
 * Telefon: 390×844, symulowane 4G (≈9 Mb/s, 150 ms RTT) i 4× wolniejszy procesor.
 * Użycie: node scripts/qa/perf.mjs [url]
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://127.0.0.1:8080/';

const browser = await chromium.launch();
for (const profile of [
  { name: 'telefon (4G, CPU ×4)', viewport: { width: 390, height: 844 }, dpr: 3, throttle: true },
  { name: 'komputer', viewport: { width: 1440, height: 900 }, dpr: 1, throttle: false },
]) {
  const ctx = await browser.newContext({ viewport: profile.viewport, deviceScaleFactor: profile.dpr });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  if (profile.throttle) {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  const byType = {};
  let total = 0;
  cdp.on('Network.loadingFinished', (e) => { total += e.encodedDataLength; });
  cdp.on('Network.responseReceived', (e) => { byType[e.type] = (byType[e.type] || 0) + 1; });
  await page.addInitScript(() => {
    window.__lcp = 0; window.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  const loadMs = Date.now() - t0;
  await page.waitForTimeout(3500);
  const m = await page.evaluate(() => ({ lcp: window.__lcp, cls: window.__cls, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime }));
  console.log(`\n== ${profile.name}`);
  console.log(`  pierwsze ładowanie: ${(total / 1024).toFixed(0)} KB, zasoby: ${JSON.stringify(byType)}`);
  console.log(`  FCP ${Math.round(m.fcp)} ms · LCP ${Math.round(m.lcp)} ms · CLS ${m.cls.toFixed(3)} · load ${loadMs} ms`);
  await ctx.close();
}
await browser.close();
