/* ALIS – skrypty strony. Bez zależności. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const html = document.documentElement;
  const PHONE_LABEL = '881 759 943';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Blokada przewijania (menu, lightbox) ---------- */
  const locks = new Set();
  const lock = (key, on) => {
    on ? locks.add(key) : locks.delete(key);
    html.classList.toggle('is-locked', locks.size > 0);
  };

  /* ---------- Kopiowanie do schowka (wspólne) ---------- */
  const selectText = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  };

  // Kopiuje tekst do schowka. Bez Clipboard API (np. strona bez HTTPS) próbuje execCommand('copy')
  // przez ukryte pole; gdy i to zawiedzie, zaznacza `selectOnFail` do ręcznego skopiowania.
  const copyText = async (text, selectOnFail) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      const active = document.activeElement;
      const field = document.createElement('textarea');
      field.value = text;
      field.setAttribute('readonly', '');
      field.setAttribute('aria-hidden', 'true');
      field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
      document.body.append(field);
      field.focus({ preventScroll: true });
      field.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (__) { ok = false; }
      field.remove();
      if (active && active.focus) active.focus({ preventScroll: true });
      if (!ok && selectOnFail) selectText(selectOnFail);
      return ok;
    }
  };

  // Numer w czystej postaci: same cyfry i ewentualny „+” prefiksu kraju.
  const cleanPhone = (s) => s.replace(/[^\d+]/g, '');

  /* ---------- Wejście hero + otwarcie „drzwi” ---------- */
  function initHero() {
    window.__alisMotion = true; // skrypt działa: zabezpieczenie w <head> nie odsłania hero na siłę
    requestAnimationFrame(() => document.body.classList.add('is-ready'));
    const media = $('.hero-media[data-door]');
    if (!media) return;
    const img = $('img', media);
    // Drzwi otwierają się, gdy zdjęcie jest załadowane i widać co najmniej 35% ramki,
    // żeby na niskich telefonach moment nie mijał poza ekranem.
    let loaded = false;
    let seen = !('IntersectionObserver' in window);
    let done = false;
    const tryOpen = () => {
      if (done || !loaded || !seen) return;
      done = true;
      media.classList.add('is-open');
    };
    const markLoaded = () => { loaded = true; tryOpen(); };
    if (img.complete && img.naturalWidth) loaded = true;
    else {
      img.addEventListener('load', markLoaded, { once: true });
      img.addEventListener('error', markLoaded, { once: true });
      setTimeout(markLoaded, 2500); // nie czekaj na zdjęcie dłużej niż 2,5 s
    }
    if (!seen) {
      const io = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.35) return;
        io.disconnect();
        seen = true;
        tryOpen();
      }, { threshold: [0, 0.35] });
      io.observe(media);
    }
    tryOpen();
  }

  /* ---------- Nagłówek ---------- */
  function initHeader() {
    const header = $('[data-header]');
    if (!header) return;
    const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ---------- Menu mobilne ---------- */
  function initMenu() {
    const toggle = $('[data-menu-toggle]');
    const menu = $('[data-mobile-menu]');
    const header = $('[data-header]');
    if (!toggle || !menu) return;
    const label = $('.menu-toggle-label', toggle);

    // Panel pojawia się i znika płynnie; tło nagłówka zmienia się w tym samym tempie.
    // Atrybut hidden wraca dopiero po wygaszeniu, bo display: none nie daje się animować.
    let hideTimer = 0;
    const finishHide = () => {
      clearTimeout(hideTimer);
      menu.removeEventListener('transitionend', onMenuFadeEnd);
      if (toggle.getAttribute('aria-expanded') === 'true') return;
      menu.hidden = true;
      header.classList.remove('is-closing');
    };
    function onMenuFadeEnd(e) {
      if (e.target === menu && e.propertyName === 'opacity') finishHide();
    }

    const setOpen = (open) => {
      toggle.setAttribute('aria-expanded', String(open));
      label.textContent = open ? 'Zamknij' : 'Menu';
      clearTimeout(hideTimer);
      menu.removeEventListener('transitionend', onMenuFadeEnd);
      if (open) {
        header.classList.remove('is-closing');
        if (menu.hidden) {
          menu.hidden = false;
          void menu.offsetHeight; // start ze stanu zamkniętego
        }
        menu.classList.add('is-open');
      } else {
        menu.classList.remove('is-open');
        if (!menu.hidden) {
          if (reducedMotion.matches) menu.hidden = true;
          else {
            header.classList.add('is-closing');
            menu.addEventListener('transitionend', onMenuFadeEnd);
            hideTimer = setTimeout(finishHide, 300); // gdyby przejście się nie odbyło
          }
        }
      }
      header.classList.toggle('is-open', open);
      lock('menu', open);
      document.body.classList.toggle('menu-open', open);
    };

    toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });

    document.addEventListener('keydown', (e) => {
      if (toggle.getAttribute('aria-expanded') !== 'true') return;
      if (e.key === 'Escape') { setOpen(false); toggle.focus(); }
      if (e.key === 'Tab') {
        // Pętla fokusu w obrębie nagłówka, gdy menu jest otwarte.
        const items = [toggle, ...$$('a, button', menu)].filter((el) => el.offsetParent !== null);
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    window.matchMedia('(min-width: 1024px)').addEventListener('change', (e) => { if (e.matches) setOpen(false); });
  }

  /* ---------- Aktywna sekcja w nawigacji ---------- */
  function initActiveNav() {
    const links = $$('.main-nav a[href^="#"]');
    if (!links.length || !('IntersectionObserver' in window)) return;
    const map = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        // Usługa bez własnej pozycji w menu podświetla sekcję, w której leży (Oferta).
        const t = entry.target;
        const id = map.has(t.id) ? t.id : (t.closest('section[id]') || t).id;
        links.forEach((a) => a.removeAttribute('aria-current'));
        const link = map.get(id);
        if (link) link.setAttribute('aria-current', 'true');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('main > section[id], main .service').forEach((s) => io.observe(s));
  }

  /* ---------- Pasek szybkiego kontaktu (telefony) ---------- */
  function initCallBar() {
    const bar = $('[data-call-bar]');
    const hero = $('.hero');
    if (!bar || !hero || !('IntersectionObserver' in window)) return;
    document.body.classList.add('has-call-bar');
    const io = new IntersectionObserver(([entry]) => {
      bar.classList.toggle('is-visible', !entry.isIntersecting);
    }, { threshold: 0, rootMargin: '-35% 0px 0px 0px' });
    io.observe(hero);
  }

  /* ---------- Linki „Zapytaj o montaż…” ustawiają rodzaj drzwi w formularzu ---------- */
  function initDoorTypeLinks() {
    const select = $('#f-type');
    if (!select) return;
    $$('[data-door-type]').forEach((a) => a.addEventListener('click', () => { select.value = a.dataset.doorType; }));
  }

  /* ---------- Galeria: filtry ---------- */
  function initFilters() {
    const buttons = $$('[data-filter]');
    if (!buttons.length) return;
    const group = buttons[0].closest('.works-group');
    const gallery = group ? $('[data-gallery]', group) : $('[data-gallery]');
    if (!gallery) return;
    const live = document.createElement('p');
    live.className = 'sr-only';
    live.setAttribute('aria-live', 'polite');
    gallery.after(live);

    buttons.forEach((btn) => btn.addEventListener('click', () => {
      const f = btn.dataset.filter;
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      gallery.dataset.filterState = f;
      let n = 0;
      $$('.g-item', gallery).forEach((item) => {
        const show = f === 'all' || item.dataset.category === f;
        const wasHidden = item.hidden;
        item.hidden = !show;
        // Zanika i pojawia się tylko zdjęcie, które było ukryte; widoczne zostają bez mrugnięcia.
        if (!show) item.classList.remove('is-entering');
        else if (wasHidden && !reducedMotion.matches) item.classList.add('is-entering');
        if (show) n += 1;
      });
      const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20);
      live.textContent = `Wyświetlono ${n} ${n === 1 ? 'realizację' : few ? 'realizacje' : 'realizacji'}.`;
    }));
    gallery.addEventListener('animationend', (e) => {
      const item = e.target.closest('.g-item');
      if (item) item.classList.remove('is-entering');
    });
  }

  /* ---------- Treść pojawia się przy przewijaniu (raz na element) ---------- */
  function initReveal() {
    $$('[data-reveal-children]').forEach((group) => {
      [...group.children].forEach((el) => el.setAttribute('data-reveal', ''));
      group.removeAttribute('data-reveal-children');
    });
    const items = $$('[data-reveal]');
    // Po odsłonięciu element wraca do zwykłych stylów, bez śladu po animacji.
    const done = (el) => {
      el.removeAttribute('data-reveal');
      el.classList.remove('is-in');
      el.style.transitionDelay = '';
    };
    if (!items.length) return;
    if (reducedMotion.matches || !('IntersectionObserver' in window)) { items.forEach(done); return; }

    const io = new IntersectionObserver((entries) => {
      const order = new Map(); // kolejność w obrębie jednej grupy (wspólny rodzic) w tej samej chwili
      entries.forEach((entry) => {
        const el = entry.target;
        if (!entry.isIntersecting) {
          // Już nad ekranem (np. strona otwarta od sekcji niżej): bez animacji.
          if (entry.boundingClientRect.bottom < 0) { io.unobserve(el); done(el); }
          return;
        }
        io.unobserve(el);
        const i = order.get(el.parentElement) || 0;
        order.set(el.parentElement, i + 1);
        const delay = Math.min(i, 4) * 80;
        el.style.transitionDelay = `${delay}ms`;
        el.classList.add('is-in');
        const finish = (e) => {
          if (e && (e.target !== el || e.propertyName !== 'transform')) return;
          el.removeEventListener('transitionend', finish);
          done(el);
        };
        el.addEventListener('transitionend', finish);
        setTimeout(finish, delay + 1200); // gdyby przejście się nie odbyło
      });
    }, { rootMargin: '0px 0px -10% 0px' });
    items.forEach((el) => io.observe(el));

    // Filtr galerii pokazuje zdjęcia od razu – nowe mają własne wygaszenie.
    $$('[data-filter]').forEach((btn) => btn.addEventListener('click', () => {
      $$('[data-gallery] > [data-reveal]').forEach((el) => { io.unobserve(el); done(el); });
    }));
  }

  /* ---------- Galeria: lightbox ---------- */
  function initLightbox() {
    const dialog = $('[data-lightbox]');
    const galleries = $$('[data-gallery]');
    if (!dialog || !galleries.length || typeof dialog.showModal !== 'function') return;

    let img = $('[data-lb-img]', dialog); // zdjęcie, które jest teraz pokazane
    const counter = $('[data-lb-counter]', dialog);
    const category = $('[data-lb-category]', dialog);
    const prevBtn = $('[data-lb-prev]', dialog);
    const nextBtn = $('[data-lb-next]', dialog);
    const stage = $('[data-lb-stage]', dialog);
    let list = [];
    let index = 0;
    let opener = null;
    let albumName = '';
    let closing = false;
    let closeTimer = 0;
    let seq = 0; // numer ostatniej zmiany zdjęcia; starsze, spóźnione wczytania są pomijane

    // Zdjęcia realizacji leżą w ukrytym .g-album obok okładki; bez albumu podgląd pokazuje samą okładkę.
    const albumOf = (a) => {
      const links = $$('.g-album a', a.closest('.g-item'));
      return links.length ? links : [a];
    };

    const preload = (a) => {
      if (!a) return;
      const pre = new Image();
      pre.sizes = '100vw';
      pre.srcset = a.dataset.fullSrcset;
    };

    const fill = (el, a) => {
      const thumb = $('img', a);
      el.sizes = '100vw';
      el.srcset = a.dataset.fullSrcset;
      el.src = a.getAttribute('href');
      el.alt = a.dataset.alt || (thumb ? thumb.alt : '');
      el.width = Number(a.dataset.width) || 0;
      el.height = Number(a.dataset.height) || 0;
    };

    const renderMeta = () => {
      const a = list[index];
      counter.textContent = `${index + 1} / ${list.length}`;
      category.textContent = [albumName, a.dataset.badge].filter(Boolean).join(' · ');
      const single = list.length < 2;
      prevBtn.hidden = single;
      nextBtn.hidden = single;
      preload(list[(index + 1) % list.length]);
      preload(list[(index - 1 + list.length) % list.length]);
    };

    // Pierwsze zdjęcie po otwarciu podglądu.
    const render = () => {
      const el = img;
      seq += 1;
      el.classList.add('is-loading');
      el.onload = () => el.classList.remove('is-loading');
      fill(el, list[index]);
      renderMeta();
    };

    // Zmiana zdjęcia: nowe wczytuje się niewidoczne nad obecnym i dopiero gotowe przenika,
    // a poprzednie gaśnie pod nim z opóźnieniem. Bez pustej klatki i bez skoku układu.
    const swap = () => {
      renderMeta();
      const id = ++seq;
      const next = document.createElement('img');
      next.className = 'lb-img is-loading';
      next.setAttribute('aria-hidden', 'true');
      fill(next, list[index]);
      stage.append(next);
      const ready = typeof next.decode === 'function'
        ? next.decode()
        : new Promise((resolve) => { next.onload = resolve; next.onerror = resolve; });
      ready.catch(() => {}).then(() => {
        // Szybkie klikanie: pokazuje się tylko ostatnio wybrane zdjęcie.
        if (id !== seq || !dialog.open) { next.remove(); return; }
        const leaving = $$('.lb-img', stage).filter((el) => el !== next);
        img = next;
        next.removeAttribute('aria-hidden');
        next.setAttribute('data-lb-img', '');
        leaving.forEach((el) => { el.setAttribute('aria-hidden', 'true'); el.removeAttribute('data-lb-img'); });
        if (reducedMotion.matches) {
          next.classList.remove('is-loading');
          leaving.forEach((el) => el.remove());
          return;
        }
        void next.offsetWidth;
        next.classList.remove('is-loading');
        leaving.forEach((el) => {
          el.classList.add('is-leaving');
          const done = () => el.remove();
          el.addEventListener('transitionend', (e) => { if (e.propertyName === 'opacity') done(); });
          setTimeout(done, 400); // gdyby przejście się nie odbyło
        });
      });
    };

    const go = (step) => {
      if (list.length < 2 || closing) return;
      index = (index + step + list.length) % list.length;
      swap();
    };

    const open = (a) => {
      list = albumOf(a);
      index = Math.min(list.length - 1, Math.max(0, Number(a.dataset.albumStart) || 0));
      albumName = a.dataset.name || '';
      opener = a;
      render();
      // Ciemny podgląd pojawia się płynnie zamiast skokiem z jasnej strony.
      dialog.classList.add('is-hidden');
      dialog.showModal();
      lock('lightbox', true);
      void dialog.offsetWidth;
      dialog.classList.remove('is-hidden');
    };

    const finishClose = () => {
      if (!closing) return;
      closing = false;
      clearTimeout(closeTimer);
      dialog.removeEventListener('transitionend', onFadeEnd);
      dialog.close();
      dialog.classList.remove('is-hidden');
    };
    function onFadeEnd(e) {
      if (e.target === dialog && e.propertyName === 'opacity') finishClose();
    }
    const close = () => {
      if (!dialog.open || closing) return;
      closing = true;
      dialog.classList.add('is-hidden');
      if (reducedMotion.matches) { finishClose(); return; }
      dialog.addEventListener('transitionend', onFadeEnd);
      closeTimer = setTimeout(finishClose, 250); // gdyby przejście się nie odbyło
    };

    galleries.forEach((gallery) => gallery.addEventListener('click', (e) => {
      const a = e.target.closest('.g-link');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
      e.preventDefault();
      open(a);
    }));

    prevBtn.addEventListener('click', () => go(-1));
    nextBtn.addEventListener('click', () => go(1));
    $('[data-lb-close]', dialog).addEventListener('click', close);
    // Esc: zamknięcie z tym samym wygaszeniem co przycisk.
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    dialog.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    });
    // Kliknięcie w tło (poza zdjęciem) zamyka podgląd.
    stage.addEventListener('click', (e) => { if (e.target === stage) close(); });
    dialog.addEventListener('close', () => {
      // Zamknięte w inny sposób w trakcie wygaszania: wyczyść stan, żeby nie zamknąć kolejnego otwarcia.
      closing = false;
      clearTimeout(closeTimer);
      dialog.removeEventListener('transitionend', onFadeEnd);
      dialog.classList.remove('is-hidden');
      lock('lightbox', false);
      seq += 1; // spóźnione wczytanie nie pokaże się już po zamknięciu
      $$('.lb-img', stage).forEach((el) => { if (el !== img) el.remove(); });
      img.classList.remove('is-leaving');
      img.removeAttribute('src');
      img.removeAttribute('srcset');
      if (opener) opener.focus({ preventScroll: true });
    });

    // Przesuwanie palcem.
    let startX = 0;
    let startY = 0;
    stage.addEventListener('pointerdown', (e) => { startX = e.clientX; startY = e.clientY; });
    stage.addEventListener('pointerup', (e) => {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
    });
  }

  /* ---------- Formularz kontaktowy ---------- */
  function initForm() {
    const form = $('[data-contact-form]');
    if (!form) return;
    const result = $('[data-sms-result]', form);
    const resultTitle = $('[data-sms-title]', result);
    const smsTextEl = $('[data-sms-text]', result);
    const numberEl = $('[data-sms-number]', result);
    const copyHelp = $('[data-copy-help]', result);
    const copyLive = $('[data-copy-live]', result);
    numberEl.textContent = PHONE_LABEL;

    const fields = {
      name: $('#f-name'),
      contact: $('#f-contact'),
      message: $('#f-message'),
    };

    const rules = {
      name: (v) => (v.trim().length < 2 ? 'Podaj imię i nazwisko' : ''),
      contact: (v) => {
        const s = v.trim();
        if (!s) return 'Podaj numer telefonu lub adres e-mail';
        if (s.includes('@')) {
          return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? '' : 'Ten adres e-mail wygląda na niepełny';
        }
        const digits = s.replace(/\D/g, '');
        return /^[+\d\s()./-]+$/.test(s) && digits.length >= 9 && digits.length <= 15
          ? ''
          : 'Podaj poprawny numer telefonu (min. 9 cyfr) albo adres e-mail';
      },
      message: (v) => (v.trim().length < 10 ? 'Napisz kilka słów o zleceniu (co najmniej 10 znaków)' : ''),
    };

    const showError = (name, msg) => {
      const input = fields[name];
      const err = $(`#f-${name}-err`);
      input.setAttribute('aria-invalid', msg ? 'true' : 'false');
      err.textContent = msg;
      err.hidden = !msg;
    };

    const validate = (name) => {
      const msg = rules[name](fields[name].value);
      showError(name, msg);
      return !msg;
    };

    Object.keys(fields).forEach((name) => {
      fields[name].addEventListener('blur', () => { if (fields[name].value) validate(name); });
      fields[name].addEventListener('input', () => {
        if (fields[name].getAttribute('aria-invalid') === 'true') validate(name);
      });
    });

    // Treść SMS-a: imię i nazwisko, kontakt, rodzaj drzwi (jeśli wybrany), wiadomość.
    const smsText = () => {
      const type = $('#f-type');
      const lines = [
        'Zapytanie ze strony ALIS',
        `Imię i nazwisko: ${fields.name.value.trim()}`,
        `Kontakt: ${fields.contact.value.trim()}`,
      ];
      if (type && type.value) lines.push(`Rodzaj drzwi: ${type.options[type.selectedIndex].text}`);
      lines.push(`Wiadomość: ${fields.message.value.trim()}`);
      return lines.join('\n');
    };

    result.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-copy]');
      if (!btn) return;
      const isNumber = btn.dataset.copy === 'number';
      const ok = isNumber
        ? await copyText(cleanPhone(numberEl.textContent), numberEl)
        : await copyText(smsTextEl.textContent, smsTextEl);
      clearTimeout(btn._reset);
      btn.textContent = btn.dataset.label;
      copyLive.textContent = '';
      if (ok) {
        copyHelp.hidden = true;
        btn.textContent = 'Skopiowano';
        copyLive.textContent = 'Skopiowano';
        btn._reset = setTimeout(() => { btn.textContent = btn.dataset.label; copyLive.textContent = ''; }, 2000);
      } else {
        copyHelp.textContent = `Nie udało się skopiować automatycznie. ${isNumber ? 'Numer' : 'Tekst wiadomości'} jest zaznaczony, skopiuj go ręcznie (Ctrl+C albo przytrzymaj palcem i wybierz „Kopiuj”).`;
        copyHelp.hidden = false;
      }
    });

    // Strona niczego nie wysyła: pokazuje tylko gotową treść i numer do samodzielnego SMS-a.
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const results = Object.keys(fields).map((n) => [n, validate(n)]);
      const firstBad = results.find(([, ok]) => !ok);
      if (firstBad) {
        result.hidden = true;
        fields[firstBad[0]].focus();
        return;
      }
      smsTextEl.textContent = smsText();
      copyHelp.hidden = true;
      result.hidden = false;
      resultTitle.focus({ preventScroll: true });
      result.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
    });

    // Po zmianie danych stara treść znika, żeby nie skopiować nieaktualnej wersji.
    const hideResult = () => { if (!result.hidden) result.hidden = true; };
    form.addEventListener('input', hideResult);
    form.addEventListener('change', hideResult);
  }

  /* ---------- Numer telefonu: kliknięcie kopiuje go do schowka ---------- */
  // Linki tel: kopiują tylko na komputerze (mysz); na telefonie zostaje zwykłe wybieranie numeru.
  // Numer pokazany jako zwykły tekst ([data-copy-phone]) kopiuje się na każdym urządzeniu.
  // Do schowka trafia numer z tekstu bez spacji i myślników; wyświetlany tekst się nie zmienia.
  function initCopyPhone() {
    const telLinks = $$('a[href^="tel:"]');
    const textNums = $$('[data-copy-phone]');
    if (!telLinks.length && !textNums.length) return;
    const desktop = window.matchMedia('(hover: hover) and (pointer: fine)');
    const PHONE_RE = /\+?\(?\d[\d\s().-]{7,}\d/;

    // Zakres tekstu z numerem w elemencie (do etykiety i zaznaczenia), albo null, gdy numeru nie widać.
    const numberRange = (el) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const m = n.data.match(PHONE_RE);
        if (m) {
          const range = document.createRange();
          range.setStart(n, m.index);
          range.setEnd(n, m.index + m[0].length);
          return range;
        }
      }
      return null;
    };
    const shown = (el) => {
      const range = numberRange(el);
      return (range ? range.toString() : PHONE_LABEL).replace(/\s+/g, ' ').trim();
    };
    // Nazwa zawiera też widoczny tekst elementu (WCAG 2.5.3), a gdy numeru nie widać – sam numer.
    const label = (el) => {
      const text = el.textContent.replace(/\s+/g, ' ').trim();
      return `Skopiuj numer telefonu${numberRange(el) ? '' : ` ${PHONE_LABEL}`} – ${text}`;
    };

    // Krótka etykieta „Skopiowano” nad numerem + komunikat dla czytników ekranu.
    const live = document.createElement('p');
    live.className = 'sr-only';
    live.setAttribute('aria-live', 'polite');
    document.body.append(live);
    let tip = null;
    let timer = 0;
    const hideTip = () => { if (tip) tip.classList.remove('is-shown'); };
    const showTip = (el, text) => {
      if (!tip) {
        tip = document.createElement('span');
        tip.className = 'copy-tip';
        tip.setAttribute('aria-hidden', 'true');
        document.body.append(tip);
      }
      tip.textContent = text;
      // Etykieta przesuwa się razem z numerem: w przypiętym elemencie (nagłówek, menu, pasek)
      // stoi w miejscu ekranu, w treści strony – w miejscu dokumentu.
      let fixed = false;
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        if (getComputedStyle(n).position === 'fixed') { fixed = true; break; }
      }
      const range = numberRange(el);
      const r = (range || el).getBoundingClientRect();
      const w = tip.offsetWidth;
      const h = tip.offsetHeight;
      const above = r.top - h - 8;
      const below = above < 8;
      const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), document.documentElement.clientWidth - w - 8);
      tip.style.position = fixed ? 'fixed' : 'absolute';
      tip.style.left = `${Math.round(left + (fixed ? 0 : window.scrollX))}px`;
      tip.style.top = `${Math.round((below ? r.bottom + 8 : above) + (fixed ? 0 : window.scrollY))}px`;
      tip.classList.toggle('is-below', below);
      tip.classList.add('is-shown');
      live.textContent = '';
      live.textContent = text;
      clearTimeout(timer);
      timer = setTimeout(() => { hideTip(); live.textContent = ''; }, 2000);
    };
    window.addEventListener('resize', hideTip);

    const copyPhone = async (el) => {
      const ok = await copyText(cleanPhone(shown(el)));
      if (!ok) {
        // Nie udało się: numer zostaje zaznaczony do ręcznego skopiowania.
        const range = numberRange(el);
        if (range) { const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range); }
      }
      showTip(el, ok ? 'Skopiowano' : 'Nie udało się skopiować');
    };
    const onKey = (el, keys) => (e) => {
      if (!keys.includes(e.key) || (el.matches('a') && !desktop.matches)) return;
      e.preventDefault();
      if (!e.repeat) copyPhone(el);
    };

    // Linki tel: na komputerze zachowują się jak przycisk „Skopiuj numer telefonu”.
    const setMode = () => telLinks.forEach((a) => {
      if (desktop.matches) {
        a.setAttribute('role', 'button');
        a.setAttribute('aria-label', label(a));
      } else {
        a.removeAttribute('role');
        a.removeAttribute('aria-label');
      }
    });
    setMode();
    desktop.addEventListener('change', setMode);
    telLinks.forEach((a) => {
      a.addEventListener('click', (e) => {
        if (!desktop.matches) return; // telefon: zwykłe wybieranie numeru
        e.preventDefault();
        copyPhone(a);
      });
      a.addEventListener('keydown', onKey(a, [' '])); // Enter na linku i tak wywołuje kliknięcie
    });

    textNums.forEach((el) => {
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
      el.setAttribute('aria-label', label(el));
      el.addEventListener('click', () => copyPhone(el));
      el.addEventListener('keydown', onKey(el, ['Enter', ' ']));
    });
  }

  /* ---------- Start ---------- */
  const start = () => {
    initHero();
    initHeader();
    initMenu();
    initActiveNav();
    initCallBar();
    initDoorTypeLinks();
    initFilters();
    initReveal();
    initLightbox();
    initForm();
    initCopyPhone();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
