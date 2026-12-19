/* ============================================================
   PSV CAMPAIGN KIT — v1.0
   Basis-JavaScript voor campagnepagina's in Playable.

   Plak dit ONGEWIJZIGD in het JavaScript-veld.
   Pagina-specifieke code zet je eronder in een eigen IIFE.

   Elk onderdeel start alleen als de bijbehorende markup bestaat,
   dus je kunt secties weglaten zonder iets aan te passen.
   ============================================================ */

(function () {
  'use strict';

  var ROOT_ID = 'psvk-app';
  var booted = false;

  var reduceMotion = window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Kleine hulpjes ---------- */

  function alle(root, selector) {
    return Array.prototype.slice.call(root.querySelectorAll(selector));
  }

  /* Maakt tekst vergelijkbaar: kleine letters, zonder accenten.
     Zo vindt "kovar" ook Kovář. */
  function normaliseer(tekst) {
    var t = String(tekst || '').toLowerCase();
    if (t.normalize) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return t;
  }

  function headerHoogte(root) {
    var header = root.querySelector('.psvk-header');
    return header ? header.offsetHeight : 0;
  }

  function scrollNaar(root, el, marge) {
    var top = el.getBoundingClientRect().top + window.pageYOffset
            - headerHoogte(root) - (marge || 0);
    window.scrollTo({
      top: top < 0 ? 0 : top,
      behavior: reduceMotion ? 'auto' : 'smooth'
    });
  }

  /* ---------- Beeld: verberg wat niet laadt ----------
     Zolang een src een placeholder is of faalt, blijft het
     rode vlak eronder zichtbaar in plaats van een kapot icoon.
     Markup: <img data-psvk-photo> */

  function initBeeld(root) {
    alle(root, '[data-psvk-photo]').forEach(function (img) {
      function verberg() { img.style.display = 'none'; }
      img.addEventListener('error', verberg);
      if (img.complete && img.naturalWidth === 0) verberg();
    });
  }

  /* ---------- Ankerlinks binnen de pagina ----------
     Markup: <a href="#sectie-id" data-psvk-scroll> */

  function initScroll(root) {
    alle(root, '[data-psvk-scroll]').forEach(function (link) {
      link.addEventListener('click', function (event) {
        var id = (link.getAttribute('href') || '').replace('#', '');
        var doel = id ? root.querySelector('#' + id) : null;
        if (!doel) return;
        event.preventDefault();
        scrollNaar(root, doel, 12);
      });
    });
  }

  /* ---------- Tellers ----------
     Telt op zodra het cijfer in beeld komt.
     Markup: <span data-psvk-count="28">28</span> */

  function initTellers(root) {
    var tellers = alle(root, '[data-psvk-count]');
    if (!tellers.length) return;

    function tel(el) {
      var doel = parseInt(el.getAttribute('data-psvk-count'), 10) || 0;
      if (reduceMotion) { el.textContent = String(doel); return; }

      var start = null;
      var duur = 1100;

      function stap(nu) {
        if (start === null) start = nu;
        var voortgang = Math.min((nu - start) / duur, 1);
        var eased = 1 - Math.pow(1 - voortgang, 3);
        el.textContent = String(Math.round(doel * eased));
        if (voortgang < 1) window.requestAnimationFrame(stap);
      }

      el.textContent = '0';
      window.requestAnimationFrame(stap);
    }

    if ('IntersectionObserver' in window) {
      var kijker = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          tel(entry.target);
          kijker.unobserve(entry.target);
        });
      }, { threshold: 0.4 });
      tellers.forEach(function (el) { kijker.observe(el); });
    } else {
      tellers.forEach(tel);
    }
  }

  /* ---------- Filteren en zoeken ----------
     Markup:
       filterknop  <button data-psvk-filter="keepers">
       vrije vlag  <button data-psvk-filter="nieuw">   (kijkt naar data-psvk-flag)
       item        <article data-psvk-group="keepers"
                            data-psvk-flag="nieuw"
                            data-psvk-search="Nick Olij">
       zoekveld    <input id="psvk-search">
       wisknop     <button id="psvk-search-clear">
       lege staat  <p id="psvk-empty">
     De waarde "alles" toont alles. */

  var filterState = { groep: 'alles', zoek: '' };
  var filterApi = null;

  function initFilters(root) {
    var knoppen = alle(root, '[data-psvk-filter]');
    var items = alle(root, '[data-psvk-group]');
    if (!knoppen.length && !items.length) return;

    var leeg = root.querySelector('#psvk-empty');
    var zoekveld = root.querySelector('#psvk-search');
    var wisknop = root.querySelector('#psvk-search-clear');

    function pasToe() {
      var zichtbaar = 0;

      items.forEach(function (item) {
        var groep = item.getAttribute('data-psvk-group');
        var vlag = item.getAttribute('data-psvk-flag') || '';
        var naam = normaliseer(item.getAttribute('data-psvk-search') || item.textContent);

        var groepMatch;
        if (filterState.groep === 'alles') {
          groepMatch = true;
        } else if (groep === filterState.groep) {
          groepMatch = true;
        } else {
          groepMatch = (' ' + vlag + ' ').indexOf(' ' + filterState.groep + ' ') !== -1;
        }

        var zoekMatch = filterState.zoek === '' || naam.indexOf(filterState.zoek) !== -1;
        var match = groepMatch && zoekMatch;

        item.hidden = !match;
        if (match) zichtbaar++;
      });

      knoppen.forEach(function (knop) {
        var aan = knop.getAttribute('data-psvk-filter') === filterState.groep;
        knop.classList.toggle('psvk-filter-on', aan);
        knop.setAttribute('aria-pressed', aan ? 'true' : 'false');
      });

      if (leeg) {
        leeg.hidden = zichtbaar > 0;
        leeg.textContent = filterState.zoek
          ? 'Niets gevonden voor deze zoekterm.'
          : 'Niets in deze categorie.';
      }

      if (wisknop) wisknop.hidden = filterState.zoek === '';
    }

    knoppen.forEach(function (knop) {
      knop.setAttribute('aria-pressed', knop.classList.contains('psvk-filter-on') ? 'true' : 'false');
      knop.addEventListener('click', function () {
        filterState.groep = knop.getAttribute('data-psvk-filter') || 'alles';
        pasToe();
      });
    });

    if (zoekveld) {
      zoekveld.addEventListener('input', function () {
        filterState.zoek = normaliseer(zoekveld.value.trim());
        pasToe();
      });
      zoekveld.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape') return;
        zoekveld.value = '';
        filterState.zoek = '';
        pasToe();
      });
    }

    if (wisknop) {
      wisknop.addEventListener('click', function () {
        if (!zoekveld) return;
        zoekveld.value = '';
        filterState.zoek = '';
        pasToe();
        zoekveld.focus();
      });
    }

    filterApi = {
      reset: function () {
        if (filterState.groep === 'alles' && filterState.zoek === '') return;
        filterState.groep = 'alles';
        filterState.zoek = '';
        if (zoekveld) zoekveld.value = '';
        pasToe();
      }
    };

    pasToe();
  }

  /* ---------- Springen van tegel naar item ----------
     Markup:
       tegel  <button data-psvk-jump="24">24</button>
       doel   <article data-psvk-anchor="24">
     Actieve filters worden losgelaten zodat het doel zeker in beeld staat. */

  function initSprong(root) {
    var tegels = alle(root, '[data-psvk-jump]');
    if (!tegels.length) return;

    var timer = null;

    function markeer(doel) {
      alle(root, '[data-psvk-anchor]').forEach(function (el) {
        el.classList.remove('psvk-flash');
      });
      if (timer) window.clearTimeout(timer);

      void doel.offsetWidth; /* forceert herstart van de animatie */
      doel.classList.add('psvk-flash');

      timer = window.setTimeout(function () {
        doel.classList.remove('psvk-flash');
      }, 3000);
    }

    tegels.forEach(function (tegel) {
      tegel.addEventListener('click', function () {
        var sleutel = tegel.getAttribute('data-psvk-jump');
        var doel = root.querySelector('[data-psvk-anchor="' + sleutel + '"]');
        if (!doel) return;

        tegels.forEach(function (andere) {
          andere.classList.toggle('psvk-tile-on', andere === tegel);
        });

        if (filterApi) filterApi.reset();

        scrollNaar(root, doel, 24);
        markeer(doel);
      });
    });
  }

  /* ---------- Uitklappers ----------
     Markup:
       <div class="psvk-accordion-item">
         <button class="psvk-accordion-head" data-psvk-accordion aria-expanded="false">…</button>
         <div class="psvk-accordion-body" hidden>…</div>
       </div> */

  function initAccordion(root) {
    alle(root, '[data-psvk-accordion]').forEach(function (kop) {
      kop.addEventListener('click', function () {
        var item = kop.closest('.psvk-accordion-item');
        if (!item) return;
        var body = item.querySelector('.psvk-accordion-body');
        var open = kop.getAttribute('aria-expanded') === 'true';

        kop.setAttribute('aria-expanded', open ? 'false' : 'true');
        if (body) body.hidden = open;
      });
    });
  }

  /* ---------- Sticky actiebalk ----------
     Markup: zie de starter-HTML.
     Wegklikken onthouden we per tabsessie. Vervang sessionStorage
     door localStorage als de balk permanent weg moet blijven. */

  function initPromobar(root) {
    var balk = root.querySelector('#psvk-promobar');
    if (!balk) return;

    var sluit = root.querySelector('#psvk-promobar-close');
    var SLEUTEL = 'psvk-promobar-weg';

    var alWeg = false;
    try { alWeg = window.sessionStorage.getItem(SLEUTEL) === '1'; } catch (e) {}

    if (alWeg) {
      if (balk.parentNode) balk.parentNode.removeChild(balk);
      return;
    }

    root.classList.add('psvk-has-promobar');
    window.setTimeout(function () { balk.classList.add('psvk-promobar-in'); }, 400);

    if (!sluit) return;
    sluit.addEventListener('click', function () {
      balk.classList.remove('psvk-promobar-in');
      root.classList.remove('psvk-has-promobar');
      try { window.sessionStorage.setItem(SLEUTEL, '1'); } catch (e) {}
      window.setTimeout(function () { balk.style.display = 'none'; }, 320);
    });
  }

  /* ---------- Start ---------- */

  function boot(root) {
    if (booted) return;
    booted = true;

    initBeeld(root);
    initScroll(root);
    initTellers(root);
    initFilters(root);
    initSprong(root);
    initAccordion(root);
    initPromobar(root);

    /* Haak voor pagina-specifieke code:
       window.addEventListener('psvk:ready', function (e) { e.detail.root … }); */
    try {
      root.dispatchEvent(new CustomEvent('psvk:ready', {
        bubbles: true,
        detail: { root: root, scrollNaar: scrollNaar, normaliseer: normaliseer }
      }));
    } catch (e) {}
  }

  /* Playable rendert het blok soms pas later, of bouwt de DOM opnieuw op.
     Vandaar de observer met een interval als vangnet. */
  function probeer() {
    var root = document.getElementById(ROOT_ID);
    if (!root) return false;
    boot(root);
    return true;
  }

  if (probeer()) return;

  var observer = new MutationObserver(function () {
    if (probeer()) observer.disconnect();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  var pogingen = 0;
  var timer = setInterval(function () {
    pogingen++;
    if (probeer() || pogingen > 40) clearInterval(timer);
  }, 250);
})();


/* ============================================================
   PAGINA: nieuwe speler + winactie gesigneerd shirt
   Komt ONDER de ongewijzigde psv-framework.js in het JS-veld.

   - teller voor de schiftingsvraag
   - formulier: controleren, versturen, bevestigen
   - actiebalk verdwijnt zolang het formulier in beeld is

   Het formulier stuurt JSON naar data-endpoint op #psvk-ns-form
   (bijv. een Cloudflare Worker). Zet hier NOOIT een API-sleutel neer.
   Is data-endpoint leeg, dan draait de demostand: je ziet de
   bevestiging, maar er wordt niets verstuurd.
   ============================================================ */

(function () {
  'use strict';

  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function start(root) {
    if (!root || root.getAttribute('data-psvk-ns') === '1') return;
    root.setAttribute('data-psvk-ns', '1');
    initTeller(root);
    initFormulier(root);
    initActiebalk(root);
  }

  /* ---------- Teller schiftingsvraag ---------- */

  function initTeller(root) {
    var veld = root.querySelector('#psvk-ns-goals');
    if (!veld) return;
    var min = Number(veld.min) || 0;
    var max = Number(veld.max) || 99;

    function zet(waarde) {
      var n = Math.round(Number(waarde));
      if (isNaN(n)) n = min;
      veld.value = Math.min(max, Math.max(min, n));
    }

    Array.prototype.forEach.call(root.querySelectorAll('[data-psvk-ns-step]'), function (knop) {
      knop.addEventListener('click', function () {
        zet(Number(veld.value) + Number(knop.getAttribute('data-psvk-ns-step')));
      });
    });
    veld.addEventListener('blur', function () { zet(veld.value); });
  }

  /* ---------- Formulier ---------- */

  function initFormulier(root) {
    var form = root.querySelector('#psvk-ns-form');
    var klaar = root.querySelector('#psvk-ns-done');
    if (!form || !klaar) return;

    var knop = form.querySelector('.psvk-ns-submit');
    var foutVerzenden = form.querySelector('.psvk-ns-error-send');

    function foutmelding(input) {
      var houder = input.closest('.psvk-ns-field') || input.closest('.psvk-ns-checks');
      if (!houder) return null;
      if (input.type === 'checkbox') return houder.querySelector('.psvk-ns-check + .psvk-ns-error');
      return houder.querySelector('.psvk-ns-error');
    }

    function markeer(input, fout) {
      input.setAttribute('aria-invalid', fout ? 'true' : 'false');
      var melding = foutmelding(input);
      if (melding) melding.hidden = !fout;
    }

    function controleer(input) {
      var ok = true;
      if (input.type === 'checkbox') ok = !input.required || input.checked;
      else if (input.type === 'email') ok = EMAIL.test(input.value.trim());
      else if (input.required) ok = input.value.trim() !== '';
      markeer(input, !ok);
      return ok;
    }

    var verplicht = Array.prototype.slice.call(form.querySelectorAll('[required]'));

    verplicht.forEach(function (input) {
      var wanneer = input.type === 'checkbox' ? 'change' : 'blur';
      input.addEventListener(wanneer, function () { controleer(input); });
      input.addEventListener('input', function () {
        if (input.getAttribute('aria-invalid') === 'true') controleer(input);
      });
    });

    function gegevens() {
      return {
        voornaam: form.voornaam.value.trim(),
        achternaam: form.achternaam.value.trim(),
        email: form.email.value.trim(),
        schifting: Number(form.schifting.value),
        nieuwsbrief: form.nieuwsbrief.checked,
        campagne: 'nieuwe-speler-2026-2027'
      };
    }

    function toonKlaar(voornaam) {
      var naam = root.querySelector('#psvk-ns-done-naam');
      if (naam) naam.textContent = voornaam ? ', ' + voornaam : '';
      form.hidden = true;
      klaar.hidden = false;
      klaar.focus({ preventScroll: true });
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      foutVerzenden.hidden = true;

      var eersteFout = null;
      verplicht.forEach(function (input) {
        if (!controleer(input) && !eersteFout) eersteFout = input;
      });
      if (eersteFout) { eersteFout.focus(); return; }

      /* Bot vulde het verborgen veld: doe alsof het gelukt is */
      if (form.website && form.website.value) { toonKlaar(''); return; }

      var data = gegevens();
      var endpoint = form.getAttribute('data-endpoint');
      knop.disabled = true;

      if (!endpoint) {
        if (window.console) console.warn('[psvk-ns] demostand: geen data-endpoint, er is niets verstuurd.', data);
        window.setTimeout(function () { toonKlaar(data.voornaam); }, 500);
        return;
      }

      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      }).then(function (res) {
        if (!res.ok) throw new Error('status ' + res.status);
        toonKlaar(data.voornaam);
        if (window.dataLayer) window.dataLayer.push({ event: 'winactie_inzending', campagne: data.campagne });
      }).catch(function () {
        foutVerzenden.hidden = false;
        knop.disabled = false;
      });
    });
  }

  /* ---------- Actiebalk weg bij het formulier ---------- */

  function initActiebalk(root) {
    var win = root.querySelector('#psvk-win');
    if (!win || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (items) {
      var balk = root.querySelector('#psvk-promobar');
      if (!balk) { io.disconnect(); return; }
      balk.classList.toggle('psvk-ns-promobar-weg', items[0].isIntersecting);
    }, { threshold: 0.15 });
    io.observe(win);
  }

  /* Het framework kan al gestart zijn voordat dit script draait,
     dus ook direct kijken, niet alleen op psvk:ready wachten. */
  document.addEventListener('psvk:ready', function (e) { start(e.detail && e.detail.root); });
  start(document.getElementById('psvk-app'));
})();
