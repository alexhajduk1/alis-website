#!/usr/bin/env node
/**
 * Testy interakcji i dostępności.
 * Użycie: node scripts/qa/interact.mjs [url] [url-serwera-bez-skrzynki]
 *  - url: serwer z ustawionym ALIS_MAIL_TO (sprawdza udaną wysyłkę),
 *  - drugi url (opcjonalny): serwer bez skrzynki (sprawdza uczciwy komunikat o błędzie).
 */
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');

const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = 'qa-output';
await mkdir(out, { recursive: true });

let failures = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` – ${extra}` : ''}`);
  if (!ok) failures += 1;
};

const browser = await chromium.launch();

/* ---------- Telefon: menu ---------- */
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(url, { waitUntil: 'networkidle' });
  const toggle = page.locator('[data-menu-toggle]');
  await toggle.click();
  check('menu: otwiera się', (await toggle.getAttribute('aria-expanded')) === 'true' && await page.locator('#mobile-menu').isVisible());
  await page.waitForTimeout(300);
  const menuBox = await page.locator('#mobile-menu').boundingBox();
  check('menu: panel zakrywa cały ekran', menuBox && menuBox.height > 700, `h=${menuBox && Math.round(menuBox.height)}`);
  await page.screenshot({ path: `${out}/390-menu.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300); // panel znika z wygaszeniem 0,2 s
  check('menu: Esc zamyka', (await toggle.getAttribute('aria-expanded')) === 'false' && !(await page.locator('#mobile-menu').isVisible()));
  await toggle.click();
  await page.locator('#mobile-menu a[href="#realizacje"]').click();
  // Płynne przewijanie trwa tym dłużej, im dalej jest sekcja: czekamy, aż strona stanie (maks. 4 s).
  let top = NaN;
  for (let i = 0; i < 20; i += 1) {
    await page.waitForTimeout(200);
    const now = await page.evaluate(() => document.querySelector('#realizacje').getBoundingClientRect().top);
    if (Math.abs(now - top) < 1) break;
    top = now;
  }
  check('menu: link przewija do sekcji i zamyka menu', Math.abs(top - 68) < 30 && !(await page.locator('#mobile-menu').isVisible()), `top=${Math.round(top)}`);
  await page.evaluate(() => window.scrollTo(0, 2400));
  await page.waitForTimeout(500);
  check('pasek „Zadzwoń” widoczny po przewinięciu', await page.evaluate(() => document.querySelector('[data-call-bar]').classList.contains('is-visible')));
  await page.close();
}

/* ---------- Komputer: nawigacja, galeria, lightbox ---------- */
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(url, { waitUntil: 'networkidle' });

  const anchors = await page.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute('href')).filter((h) => h.length > 1));
  const missing = await page.evaluate((list) => list.filter((h) => !document.getElementById(h.slice(1))), anchors);
  check('wszystkie linki wewnętrzne mają cel', missing.length === 0, missing.join(', '));
  const tels = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="tel:"]')].map((a) => a.getAttribute('href')))]);
  check('linki tel: wskazują 881 759 943', tels.length === 1 && tels[0] === 'tel:+48881759943', tels.join(', '));
  const ext = await page.evaluate(() => [...document.querySelectorAll('a[target="_blank"]')].every((a) => a.rel.includes('noopener')));
  check('linki zewnętrzne mają rel="noopener"', ext);

  await page.locator('.main-nav a[href="#oferta"]').click();
  await page.waitForTimeout(900);
  check('nawigacja: aktywna sekcja oznaczona', (await page.locator('.main-nav a[href="#oferta"]').getAttribute('aria-current')) === 'true');

  // Menu: trzy nowe sekcje oferty
  for (const id of ['drzwi-przesuwne', 'kasety', 'szklane-tafle-i-lustra']) {
    check(`menu: link do #${id} w nawigacji i stopce`, (await page.locator(`.main-nav a[href="#${id}"]`).count()) === 1 && (await page.locator(`.site-footer a[href="#${id}"]`).count()) === 1);
  }
  await page.locator('.main-nav a[href="#kasety"]').click();
  await page.waitForTimeout(900);
  check('menu: „Kasety” przewija do sekcji i ją podświetla', (await page.locator('.main-nav a[href="#kasety"]').getAttribute('aria-current')) === 'true');

  // Filtry (grupa „Drzwi wewnętrzne i zewnętrzne”, jedna pozycja = jedna realizacja)
  const items = '[data-gallery][data-filter-state] .g-item:not([hidden])';
  await page.locator('[data-filter="zewnetrzne"]').click();
  const visibleExt = await page.locator(items).count();
  check('filtr „Drzwi zewnętrzne” pokazuje 1 realizację', visibleExt === 1, String(visibleExt));
  await page.locator('[data-filter="wewnetrzne"]').click();
  check('filtr „Drzwi wewnętrzne” pokazuje 7 realizacji', (await page.locator(items).count()) === 7);
  await page.locator('[data-filter="all"]').click();
  check('filtr „Wszystkie” pokazuje 8 realizacji', (await page.locator(items).count()) === 8);
  check('grupa „Drzwi przesuwne, ukryte i kasety” jest w galerii', (await page.locator('#realizacje-przesuwne').count()) === 1);

  // Lightbox: album realizacji z dwoma zdjęciami (przed i po montażu), otwiera się na okładce
  const first = page.locator('.g-item[data-category="zewnetrzne"] .g-link');
  await first.scrollIntoViewIfNeeded();
  await first.click();
  const dialog = page.locator('[data-lightbox]');
  await page.waitForTimeout(700);
  check('lightbox: otwiera się', await dialog.evaluate((d) => d.open));
  check('lightbox: licznik 2 / 2 (okładka „Po montażu”)', (await page.locator('[data-lb-counter]').textContent()) === '2 / 2');
  check('lightbox: nazwa realizacji w opisie', (await page.locator('[data-lb-category]').textContent()).startsWith('Drzwi zewnętrzne w starym budynku'));
  const loaded = await page.locator('[data-lb-img]').evaluate((i) => i.complete && i.naturalWidth > 0);
  check('lightbox: zdjęcie załadowane', loaded);
  await page.screenshot({ path: `${out}/1440-lightbox.png` });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  check('lightbox: strzałka w prawo wraca na początek albumu', (await page.locator('[data-lb-counter]').textContent()) === '1 / 2');
  check('lightbox: opis „Przed montażem”', (await page.locator('[data-lb-category]').textContent()).endsWith('Przed montażem'));
  await page.keyboard.press('ArrowLeft');
  check('lightbox: strzałka w lewo', (await page.locator('[data-lb-counter]').textContent()) === '2 / 2');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('lightbox: Esc zamyka', !(await dialog.evaluate((d) => d.open)));
  check('lightbox: fokus wraca na miniaturę', await page.evaluate(() => document.activeElement?.classList.contains('g-link')));
  await page.locator('.g-link').first().click();
  await page.waitForTimeout(500);
  check('lightbox: album z 1 zdjęciem bez strzałek', (await page.locator('[data-lb-counter]').textContent()) === '1 / 1' && await page.locator('[data-lb-next]').isHidden());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // Link „Zapytaj o montaż drzwi zewnętrznych” ustawia pole w formularzu
  await page.locator('[data-door-type="zewnetrzne"]').click();
  check('link z oferty ustawia rodzaj drzwi', (await page.locator('#f-type').inputValue()) === 'zewnetrzne');

  // Skip link
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.keyboard.press('Tab');
  check('Tab: pierwszy jest link „Przejdź do treści”', await page.evaluate(() => document.activeElement?.classList.contains('skip-link')));
  await page.close();
}

/* ---------- Formularz (treść SMS do skopiowania) ---------- */
const SMS_MESSAGE = 'Drzwi łazienkowe & wejściowe? Ile kosztuje montaż + dojazd?\nDruga linia: żółć, źdźbło, 50% #1';
const SMS_EXPECTED = [
  'Zapytanie ze strony ALIS',
  'Imię i nazwisko: Łukasz Żółkiewski',
  'Kontakt: 500 600 700',
  'Rodzaj drzwi: Drzwi wewnętrzne',
  `Wiadomość: ${SMS_MESSAGE}`,
].join('\n');
async function fillValid(page) {
  await page.fill('#f-name', 'Łukasz Żółkiewski');
  await page.fill('#f-contact', '500 600 700');
  await page.selectOption('#f-type', 'wewnetrzne');
  await page.fill('#f-message', SMS_MESSAGE);
}
for (const [w, h] of [[1440, 900], [360, 740]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin });
  const page = await ctx.newPage();
  const navigations = [];
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) navigations.push(f.url()); });
  page.on('request', (r) => { if (!r.url().startsWith('http')) navigations.push(r.url()); });
  await page.goto(url + '#kontakt', { waitUntil: 'networkidle' });
  navigations.length = 0;
  const tag = `formularz ${w}px`;
  const result = page.locator('[data-sms-result]');

  check(`${tag}: przycisk „Utwórz wiadomość”`, (await page.locator('[data-submit]').innerText()).trim() === 'Utwórz wiadomość');
  check(`${tag}: na stronie nie ma linków sms:`, (await page.locator('a[href^="sms:"]').count()) === 0);

  // Walidacja bez zmian
  await page.locator('[data-submit]').click();
  const errs = await page.locator('.field-error:not([hidden])').count();
  check(`${tag}: puste pola dają 3 komunikaty błędów`, errs === 3, String(errs));
  check(`${tag}: fokus na pierwszym błędnym polu`, await page.evaluate(() => document.activeElement?.id === 'f-name'));
  check(`${tag}: przy błędach treść SMS się nie pokazuje`, await result.isHidden());
  await page.fill('#f-contact', 'jan@');
  await page.locator('#f-contact').blur();
  check(`${tag}: zły e-mail wykryty`, (await page.locator('#f-contact-err').textContent()).includes('e-mail'));
  if (w === 1440) await page.screenshot({ path: `${out}/1440-form-errors.png`, clip: await page.locator('.form-panel').boundingBox() });

  // Poprawne dane: gotowa treść i numer, nic się nie otwiera
  await fillValid(page);
  const before = page.url();
  await page.locator('[data-submit]').click();
  await page.waitForTimeout(600);
  check(`${tag}: treść widoczna pod formularzem`, await result.isVisible());
  check(`${tag}: treść = imię, kontakt, rodzaj drzwi, wiadomość (z polskimi znakami)`, (await page.locator('[data-sms-text]').textContent()) === SMS_EXPECTED);
  check(`${tag}: tekst „Wyślij SMS o tej treści na numer:”`, (await page.locator('.sms-to').innerText()).replace(/\s/g, ' ') === 'Wyślij SMS o tej treści na numer:');
  check(`${tag}: numer 881 759 943`, (await page.locator('[data-sms-number]').textContent()) === '881 759 943');
  check(`${tag}: brak słowa „wysłano”`, !/wysłan[oay]\b/i.test(await result.innerText()));
  check(`${tag}: strona się nie przeładowała i nic nie otworzyła`, page.url() === before && navigations.length === 0, navigations.join(' | '));
  check(`${tag}: pola zostają wypełnione`, (await page.inputValue('#f-message')) === SMS_MESSAGE);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`${tag}: bez przewijania w bok`, overflow <= 0, String(overflow));

  // Kopiowanie: schowek, „Skopiowano” na 2 s
  const copyMsg = page.locator('[data-copy="text"]');
  await copyMsg.click();
  await page.waitForTimeout(150);
  check(`${tag}: „Kopiuj wiadomość” kopiuje treść`, (await page.evaluate(() => navigator.clipboard.readText())) === SMS_EXPECTED);
  check(`${tag}: „Skopiowano” po skopiowaniu wiadomości`, (await copyMsg.innerText()) === 'Skopiowano');
  await page.waitForTimeout(2100);
  check(`${tag}: po 2 s wraca „Kopiuj wiadomość”`, (await copyMsg.innerText()) === 'Kopiuj wiadomość');
  const copyNum = page.locator('[data-copy="number"]');
  await copyNum.click();
  await page.waitForTimeout(150);
  check(`${tag}: „Kopiuj numer” kopiuje numer`, (await page.evaluate(() => navigator.clipboard.readText())) === '881759943');
  check(`${tag}: „Skopiowano” po skopiowaniu numeru`, (await copyNum.innerText()) === 'Skopiowano');

  await result.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/${w}-form-sms.png`, clip: await page.locator('.form-panel').boundingBox() });

  // Zmiana danych chowa nieaktualną treść
  await page.fill('#f-name', 'Anna Nowak');
  check(`${tag}: po zmianie pola treść znika`, await result.isHidden());

  // Bez rodzaju drzwi nie ma tej linii
  await page.selectOption('#f-type', '');
  await page.locator('[data-submit]').click();
  await page.waitForTimeout(300);
  check(`${tag}: bez rodzaju drzwi brak linii „Rodzaj drzwi”`, !(await page.locator('[data-sms-text]').textContent()).includes('Rodzaj drzwi'));

  // Dane wstawiane jako tekst, nie HTML
  await page.fill('#f-name', '<img src=x onerror="window.__xss=1">');
  await page.locator('[data-submit]').click();
  await page.waitForTimeout(300);
  check(`${tag}: dane klienta jako tekst (bez wstawiania HTML)`, (await result.locator('img').count()) === 0 && !(await page.evaluate(() => window.__xss)));
  check(`${tag}: na końcu nadal brak nawigacji`, navigations.length === 0, navigations.join(' | '));
  await ctx.close();
}

// Kopiowanie bez dostępu do schowka: zapasowe kopiowanie, a gdy i ono zawiedzie, zaznaczenie i prośba
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(url + '#kontakt', { waitUntil: 'networkidle' });
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')); });
  await fillValid(page);
  await page.locator('[data-submit]').click();
  await page.waitForTimeout(300);
  await page.locator('[data-copy="number"]').click();
  await page.waitForTimeout(150);
  check('kopiowanie zapasowe (execCommand) daje „Skopiowano”', (await page.locator('[data-copy="number"]').innerText()) === 'Skopiowano');
  await page.evaluate(() => { document.execCommand = () => false; });
  await page.locator('[data-copy="text"]').click();
  await page.waitForTimeout(150);
  const sel = await page.evaluate(() => window.getSelection().toString());
  check('gdy kopiowanie zawiedzie: treść zaznaczona', sel.replace(/\r/g, '') === SMS_EXPECTED, JSON.stringify(sel.slice(0, 40)));
  check('gdy kopiowanie zawiedzie: prośba o ręczne skopiowanie', (await page.locator('[data-copy-help]').isVisible()) && (await page.locator('[data-copy-help]').innerText()).includes('skopiuj go ręcznie'));
  check('gdy kopiowanie zawiedzie: brak „Skopiowano”', (await page.locator('[data-copy="text"]').innerText()) === 'Kopiuj wiadomość');
  await page.locator('[data-sms-result]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/390-form-copy-failed.png` });
  await page.close();
}

/* ---------- Dostępność: axe-core ---------- */
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2600);
  await page.addScriptTag({ content: axeSource });
  const res = await page.evaluate(async () => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } }));
  const v = res.violations;
  check(`axe ${w}px: brak naruszeń WCAG 2.2 AA i dobrych praktyk`, v.length === 0,
    v.map((x) => `${x.id} (${x.impact}): ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`).join(' ;; '));
  await page.close();
}

await browser.close();
console.log(failures ? `\n${failures} FAIL` : '\nWszystkie testy przeszły.');
process.exit(failures ? 1 : 0);
