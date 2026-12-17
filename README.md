# ALIS – Profesjonalny Montaż Drzwi · website

One-page website for ALIS, a door-installation company in Gdańsk (interior and exterior doors).
Polish content, static HTML/CSS/JS with no framework, and a Node build step that generates responsive images.
The contact form needs no server: it prepares an SMS to 881 759 943 that the visitor sends from their own phone.

## Quick start

Requirements: Node 20+. The site itself is plain static files (PHP is only used by `npm run dev` / `npm run preview` as a local server).

```bash
npm install          # installs sharp (image build) and axe-core (accessibility tests)
npm run dev          # builds dist/ and serves it at http://127.0.0.1:8080
```

`npm run build` writes the deployable site to `dist/`. Upload **the contents of `dist/`** to the hosting
root (any Apache/PHP hosting works; `.htaccess` sets caching, compression and security headers).

## Before going live

| What | Where | Why |
|---|---|---|
| **Domain** | `site.config.json` → `siteUrl` (e.g. `"https://www.alis-drzwi.pl"`) | Adds canonical, `og:url`, absolute share-image URL, JSON-LD `url` and generates `sitemap.xml` + the Sitemap line in `robots.txt`. |

Run `npm run build` again after changing it.

## Contact form (SMS)

The company has no mailbox, so the form does not send anything and opens no other app. After validation
(`src/assets/js/main.js` → `initForm`) the "Utwórz wiadomość" button shows, under the form, a ready SMS text
(name, contact, door type if chosen, message), a "Kopiuj wiadomość" button, the number 881 759 943 and a
"Kopiuj numer" button. The visitor sends the SMS from their own phone. Copying uses the Clipboard API, falls
back to `execCommand('copy')`, and if both fail it selects the text and asks the visitor to copy it by hand.
Customer data is inserted with `textContent` only. Changing any field hides the text until it is created again.
Without JavaScript the form shows the phone number instead.

Recommended too: a privacy policy page (RODO) with the company's legal name and address. The form
shows a short data notice only, because the legal details were not available. The site sets no cookies
and makes no third-party requests (fonts are self-hosted), so no cookie banner is needed.

## Business information used (verified)

Source: the public Facebook profile **„Alis Profesjonalny Montaż Drzwi”**
(`https://www.facebook.com/profile.php?id=100083608037750`, reached via the share link in the brief).

| Item | Value | Used in |
|---|---|---|
| Name | Alis Profesjonalny Montaż Drzwi | header, title, JSON-LD |
| Bio line | „Alis, zrealizujemy nawet najbardziej wymagające projekty. Artur Hajduk 881759943” | quote in *O firmie*, contact |
| Contact person | Artur Hajduk | contact, footer |
| Phone | 881 759 943 (`tel:+48881759943`) | header, hero, contact, call bar, footer |
| Location | Gdańsk | hero, contact, footer, LocalBusiness schema (city only) |
| Photos | 9 public photos of completed installations | hero, offer, about, gallery |

**Not published on Facebook, so not on the site:** email, street address, opening hours, service area,
years in business, reviews, certificates, prices. Nothing was invented.

## Photos

- Originals: `source-photos/facebook/` (renamed descriptively). One more public photo was too low-resolution
  (160–394 px at source) and is kept aside in `source-photos/facebook/_niewykorzystane/`.
- Manifest: `content/photos.json` – order, category (`wewnetrzne` / `zewnetrzne`), Polish alt text,
  tile layout (`wide`/`tall`), optional crop and badge, plus the Facebook photo ID of each file.
- The build creates AVIF, WebP and JPEG in up to 5 widths (cached in `.cache/img`, so only new photos are re-encoded).

- Realizations: `content/realizacje.json` – the gallery shows one tile per realization (its cover photo);
  clicking it opens the realization's whole album in the lightbox. Two groups: „Drzwi wewnętrzne i zewnętrzne”
  (with filters) and „Drzwi przesuwne, ukryte i kasety”. Each realization should have 6–10 photos; a photo
  belongs to one realization only (the build stops on duplicates and lists realizations with too few photos).
  A realization with no photos shows as a [DO UZUPEŁNIENIA] tile.

**Adding a photo:** copy the JPG (max 1600 px wide) to `source-photos/`, add an entry to `content/photos.json`,
add its slug to the realization's `photos` list in `content/realizacje.json`, run `npm run build`.
Gallery, filter counts and lightbox update automatically.

## Project structure

```
src/                     source of the site
  index.html             page template (build expands <!-- @picture --> / <!-- @gallery group="…" --> markers)
  404.html, .htaccess
  assets/css/style.css   design system + sections
  assets/js/main.js      menu, active nav, filters, lightbox, SMS text form
  assets/fonts/          Archivo variable (OFL), subset to Latin + Polish (88 KB total)
content/photos.json      photo manifest
content/realizacje.json  gallery realizations (albums)
source-photos/           original photos from Facebook
site.config.json         domain + share-image choice
scripts/build.mjs        build → dist/
scripts/qa/              screenshots, interaction + axe tests, performance
```

## Chat preview build

```bash
npm run podglad      # builds dist/, then podglad/ – a static copy for viewing as a Claude chat artifact
```

`podglad/` differs from `dist/`: no AVIF (WebP + JPEG only), Archivo loaded from Google Fonts instead of the
self-hosted files, and no PHP/server files. The SMS form works the same as on the real site. Do not deploy
`podglad/`; deploy `dist/`.

## Quality checks

```bash
npm run preview                      # serve dist/ on :8080
npm run qa                           # screenshots at 6 widths, interaction/form/axe tests, performance
```

Results at hand-off: no overflow or broken images at 1440/1024/820/768/390/320 px; all interaction and form
tests pass; axe-core (WCAG 2.2 AA + best practices) 0 violations on desktop and mobile; simulated mobile 4G
with 4× CPU: LCP ≈ 0.6 s, CLS 0, first load ≈ 320 KB.

## Design notes

- Palette: warm white `#F5F1EA`, beige `#EAE3D7`, graphite `#1E1D1B`, muted bronze `#8A6842` (text variant
  `#76572F`); all text pairs pass WCAG AA.
- Type: Archivo variable – condensed width for headlines, normal width for text; a small "dimension line"
  mark before each section label as the precision motif.
- Motion: hero text enters once; the hero photo is revealed by a door leaf swinging open on its hinge
  (once, on load); hover zoom on photos, drawn underlines, button lift/press. All disabled under
  `prefers-reduced-motion`.
