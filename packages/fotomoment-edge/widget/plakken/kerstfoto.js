/* ============================================================
   PSV CAMPAIGN KIT - v1.0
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
     Zo vindt "kovar" ook Kovar. */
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
         <button class="psvk-accordion-head" data-psvk-accordion aria-expanded="false">...</button>
         <div class="psvk-accordion-body" hidden>...</div>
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
       window.addEventListener('psvk:ready', function (e) { e.detail.root ... }); */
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
   PAGINA: KERSTFOTO 2026 - pagina-eigen JS.
   Zet dit ONDER de PSV Campaign Kit (de Playable loader doet dat zelf).

   Praat alleen met het script op Bunny (packages/fotomoment-edge).
   Hier staat geen enkele sleutel.
   ============================================================ */

var PSVK_KF = {
  /* TODO: het adres van het Edge Script op Bunny, zonder / aan het eind. */
  script: 'https://fotomoment-xxxxx.bunny.run',
  /* De sleutel van het event in PSV Tools (Fotomoment). */
  event: 'kerstfoto-2026',
  /* Begin van de bestandsnaam bij downloaden. */
  bestandsnaam: 'psv-kerstfoto-2026'
};

(function () {
  'use strict';

  /* Zelfde regels als normaliseerCode() in lib/fotomoment/code.ts:
     6 tot 24 letters en cijfers; spaties, streepjes en punten tellen niet. */
  var CODE = /^[A-Z0-9]{6,24}$/;
  var ALFABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var EIGEN = new RegExp('^[' + ALFABET + ']{8}$');
  var OPSLAG = 'psvk-kf-code';
  var STORING = 'Er ging iets mis. Controleer je internetverbinding en probeer het opnieuw.';

  /* Zelfde regels als normaliseerCode() in lib/fotomoment/code.ts */
  function normaliseer(tekst) {
    var t = String(tekst || '').trim();
    var uitLink = /[#?&]code=([A-Za-z0-9.\s-]+)/.exec(t);
    if (uitLink) t = uitLink[1];
    t = t.toUpperCase().replace(/[\s.-]+/g, '');
    return CODE.test(t) ? t : null;
  }

  /* Codes van Tools als ABCD-EFGH, andere codes zoals ze zijn. */
  function toon(code) { return EIGEN.test(code) ? code.slice(0, 4) + '-' + code.slice(4) : code; }

  function meet(naam, extra) {
    try {
      window.dataLayer = window.dataLayer || [];
      var data = { event: naam };
      for (var k in extra || {}) data[k] = extra[k];
      window.dataLayer.push(data);
    } catch (e) {}
  }

  function adres(pad) {
    return PSVK_KF.script + '/fotomoment/' + encodeURIComponent(PSVK_KF.event) + '/' + pad;
  }

  /* POST naar het script. Geeft { ok, status, body } en gooit alleen bij een netwerkfout. */
  function stuur(pad, body) {
    return fetch(adres(pad), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (b) {
        return { ok: res.ok, status: res.status, body: b };
      });
    });
  }

  /* Welk blok al gestart is, houden we bij in JavaScript en niet met een
     attribuut in de HTML: Playable bouwt de pagina na het laden opnieuw op
     uit de HTML, en dan zou een attribuut meekopieren. De knoppen in de
     nieuwe kopie kregen dan geen klik-afhandeling, en er gebeurde niets. */
  var eersteRoot = null;

  function start(root) {
    if (!root || root.__psvkKf) return;
    var form = root.querySelector('#psvk-kf-form');
    if (!form) return;
    root.__psvkKf = true;
    if (!eersteRoot) eersteRoot = root;
    else uitklappers(root);

    var invoer = root.querySelector('#psvk-kf-code');
    var akkoord = root.querySelector('#psvk-kf-akkoord');
    var foutVak = root.querySelector('#psvk-kf-fout');
    var openKnop = root.querySelector('#psvk-kf-open');
    var resultaat = root.querySelector('#psvk-kf-resultaat');
    var titel = root.querySelector('#psvk-kf-titel');
    var meta = root.querySelector('#psvk-kf-meta');
    var fotosVak = root.querySelector('#psvk-kf-fotos');
    var promotie = root.querySelector('#psvk-kf-promotie');
    var promotieStatus = root.querySelector('#psvk-kf-promotie-status');
    var verwijderKnop = root.querySelector('#psvk-kf-verwijder');
    var wegVak = root.querySelector('#psvk-kf-weg');
    var dialoog = root.querySelector('#psvk-kf-dialoog');
    var jaKnop = root.querySelector('#psvk-kf-ja');

    var sessie = null;
    var urls = [];

    /* ---------- Code uit de QR-link, en weer uit de adresbalk ---------- */
    var uitLink = normaliseer(window.location.hash);
    var bewaard = null;
    try { bewaard = window.sessionStorage.getItem(OPSLAG); } catch (e) {}
    if (uitLink) {
      invoer.value = toon(uitLink);
      try {
        /* Zo staat de code niet in de geschiedenis, en niet in een gedeelde link. */
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch (e) {}
    } else if (bewaard && normaliseer(bewaard)) {
      invoer.value = toon(normaliseer(bewaard));
    }

    invoer.addEventListener('input', function () {
      invoer.removeAttribute('aria-invalid');
    });

    function zetFout(tekst, veld) {
      foutVak.textContent = tekst;
      foutVak.hidden = !tekst;
      if (veld) {
        veld.setAttribute('aria-invalid', 'true');
        veld.focus();
      }
    }

    function bezig(knop, aan) {
      knop.disabled = aan;
      knop.setAttribute('aria-busy', aan ? 'true' : 'false');
    }

    function ruimOp() {
      urls.forEach(function (u) { URL.revokeObjectURL(u); });
      urls = [];
      fotosVak.innerHTML = '';
    }

    function terugNaarCode(melding) {
      sessie = null;
      ruimOp();
      resultaat.hidden = true;
      wegVak.hidden = true;
      form.hidden = false;
      zetFout(melding || '');
      invoer.focus();
    }

    /* ---------- Een foto ophalen, tonen en downloaden ---------- */
    function maakFoto(foto, nummer, totaal) {
      var figuur = document.createElement('figure');
      figuur.className = 'psvk-kf-foto';

      var beeld = document.createElement('div');
      beeld.className = 'psvk-kf-beeld';
      beeld.style.aspectRatio = foto.breedte + ' / ' + foto.hoogte;
      var laden = document.createElement('span');
      laden.className = 'psvk-kf-laden';
      laden.textContent = 'Foto laden\u2026';
      beeld.appendChild(laden);

      var onder = document.createElement('figcaption');
      onder.className = 'psvk-kf-onder';
      var label = document.createElement('span');
      label.className = 'psvk-meta';
      label.textContent = totaal > 1 ? 'Foto ' + nummer + ' van ' + totaal : 'Jouw foto';
      var knop = document.createElement('a');
      knop.className = 'psvk-btn psvk-btn-primary psvk-btn-flat';
      knop.textContent = 'Download';
      knop.setAttribute('role', 'button');
      knop.setAttribute('aria-disabled', 'true');
      onder.appendChild(label);
      onder.appendChild(knop);

      figuur.appendChild(beeld);
      figuur.appendChild(onder);
      fotosVak.appendChild(figuur);

      var naam = PSVK_KF.bestandsnaam + (totaal > 1 ? '-' + nummer : '') + '.jpg';

      /* Met fetch, niet als <img src>: zonder Origin-header weigert het script. */
      fetch(adres('foto/' + encodeURIComponent(sessie) + '/' + encodeURIComponent(foto.id)))
        .then(function (res) {
          if (res.status === 401) throw new Error('sessie');
          if (!res.ok) throw new Error('foto');
          return res.blob();
        })
        .then(function (blob) {
          var url = URL.createObjectURL(blob);
          urls.push(url);
          var img = document.createElement('img');
          img.alt = totaal > 1 ? 'Jouw foto in de PSV Snowglobe, ' + nummer : 'Jouw foto in de PSV Snowglobe';
          img.src = url;
          img.decoding = 'async';
          beeld.replaceChild(img, laden);

          knop.href = url;
          knop.setAttribute('download', naam);
          knop.removeAttribute('aria-disabled');

          /* Op een telefoon: het deelmenu, met "Bewaar afbeelding" ertussen. */
          var bestand = null;
          try { bestand = new File([blob], naam, { type: 'image/jpeg' }); } catch (e) {}
          var kanDelen = bestand && navigator.canShare && navigator.canShare({ files: [bestand] })
            && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
          if (kanDelen) knop.textContent = 'Bewaar foto';

          knop.addEventListener('click', function (event) {
            meet('psv_kerstfoto_download');
            if (!kanDelen) return;
            event.preventDefault();
            navigator.share({ files: [bestand] }).catch(function () {});
          });
        })
        .catch(function (err) {
          if (err && err.message === 'sessie') { terugNaarCode('Je sessie is verlopen. Vul je code opnieuw in.'); return; }
          laden.textContent = 'Foto niet geladen. Ververs de pagina.';
        });
    }

    function toonFotos(data) {
      sessie = data.sessie;
      ruimOp();
      form.hidden = true;
      resultaat.hidden = false;
      wegVak.hidden = true;
      titel.textContent = data.fotos.length > 1 ? 'Jouw foto\u2019s' : 'Jouw foto';
      meta.textContent = 'Code ' + data.code;
      promotie.checked = data.promotie === true;
      promotieStatus.textContent = '';
      data.fotos.forEach(function (f, i) { maakFoto(f, i + 1, data.fotos.length); });
      titel.focus();
      titel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    /* ---------- Stap 1: code openen ----------
       Geen submit-event: er is geen eigen <form> (zie de HTML). De knop en
       Enter in het codeveld starten het openen. preventDefault op Enter
       voorkomt dat een formulier van Playable eromheen de pagina verstuurt. */
    openKnop.addEventListener('click', function (event) {
      event.preventDefault();
      open();
    });
    invoer.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      open();
    });
    akkoord.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') event.preventDefault();
    });

    function open() {
      if (openKnop.disabled) return;
      zetFout('');
      var code = normaliseer(invoer.value);
      if (!code) { zetFout('Vul de code van je kaartje in, precies zoals hij erop staat.', invoer); return; }
      if (!akkoord.checked) { zetFout('Vink eerst aan dat je 16 jaar of ouder bent.', akkoord); return; }

      bezig(openKnop, true);
      stuur('open', { code: code, akkoord: true })
        .then(function (r) {
          if (!r.ok) {
            zetFout(r.body.melding || STORING, r.body.code === 'code' ? invoer : null);
            return;
          }
          try { window.sessionStorage.setItem(OPSLAG, code); } catch (e) {}
          meet('psv_kerstfoto_open', { aantal_fotos: r.body.fotos.length });
          toonFotos(r.body);
        })
        .catch(function () { zetFout(STORING); })
        .then(function () { bezig(openKnop, false); });
    }

    /* ---------- Promotie: aparte opt-in, direct opgeslagen ---------- */
    promotie.addEventListener('change', function () {
      var aan = promotie.checked;
      promotie.disabled = true;
      promotieStatus.textContent = 'Opslaan\u2026';
      stuur('promotie', { sessie: sessie, aan: aan, bevestig: aan })
        .then(function (r) {
          if (r.status === 401) { terugNaarCode(r.body.melding); return; }
          if (!r.ok) throw new Error('mislukt');
          promotie.checked = r.body.promotie === true;
          promotieStatus.textContent = r.body.promotie
            ? 'Opgeslagen. Bedankt! Je kunt het altijd weer uitzetten.'
            : 'Opgeslagen. PSV gebruikt je foto niet.';
          meet('psv_kerstfoto_promotie', { promotie: r.body.promotie ? 'aan' : 'uit' });
        })
        .catch(function () {
          promotie.checked = !aan;
          promotieStatus.textContent = 'Opslaan lukte niet. Probeer het opnieuw.';
        })
        .then(function () { promotie.disabled = false; });
    });

    /* ---------- Verwijderen, met bevestiging ---------- */
    function sluitDialoog() {
      if (typeof dialoog.close === 'function' && dialoog.open) dialoog.close();
      else dialoog.removeAttribute('open');
    }

    verwijderKnop.addEventListener('click', function () {
      if (typeof dialoog.showModal === 'function') dialoog.showModal();
      else dialoog.setAttribute('open', '');
    });
    dialoog.addEventListener('click', function (event) {
      if (event.target === dialoog || (event.target.closest && event.target.closest('[data-psvk-kf-sluit]'))) sluitDialoog();
    });
    dialoog.addEventListener('close', function () { verwijderKnop.focus(); });

    jaKnop.addEventListener('click', function () {
      bezig(jaKnop, true);
      stuur('verwijder', { sessie: sessie, bevestig: true })
        .then(function (r) {
          if (r.status === 401) { sluitDialoog(); terugNaarCode(r.body.melding); return; }
          if (!r.ok) throw new Error('mislukt');
          sluitDialoog();
          ruimOp();
          sessie = null;
          try { window.sessionStorage.removeItem(OPSLAG); } catch (e) {}
          resultaat.hidden = true;
          wegVak.hidden = false;
          var kop = wegVak.querySelector('h2');
          if (kop) kop.focus();
          meet('psv_kerstfoto_verwijder');
        })
        .catch(function () {
          sluitDialoog();
          promotieStatus.textContent = 'Verwijderen lukte niet. Probeer het opnieuw.';
        })
        .then(function () { bezig(jaKnop, false); });
    });

    /* Nog een kaartje: terug naar het formulier, leeg. */
    root.addEventListener('click', function (event) {
      if (!event.target.closest || !event.target.closest('[data-psvk-kf-andere]')) return;
      invoer.value = '';
      try { window.sessionStorage.removeItem(OPSLAG); } catch (e) {}
      terugNaarCode('');
    });

    /* Een nieuwe QR-link in hetzelfde tabblad herlaadt de pagina niet. */
    window.addEventListener('hashchange', function () {
      var code = normaliseer(window.location.hash);
      if (!code || !document.contains(root)) return;
      try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) {}
      terugNaarCode('');
      invoer.value = toon(code);
      akkoord.focus();
    });

    /* Kwam je via de QR-code, zet dan de focus op het vinkje: de code staat er al. */
    if (uitLink) akkoord.focus({ preventScroll: true });
  }

  /* De Kit kan zijn psvk:ready al gestuurd hebben voordat deze code draait,
     en Playable bouwt het blok soms opnieuw op. Daarom starten we ook zelf,
     en opnieuw zodra er een nieuw #psvk-app verschijnt. */
  /* De Kit start maar een keer, op het eerste blok. Is het blok opnieuw
     opgebouwd, dan zetten we de uitklappers bij Vragen hier zelf aan. */
  function uitklappers(root) {
    /* Via de Playable loader start de bundel de Kit zelf opnieuw. */
    if (root.closest && root.closest('[data-psvk-bundel]')) return;
    Array.prototype.forEach.call(root.querySelectorAll('[data-psvk-accordion]'), function (kop) {
      kop.addEventListener('click', function () {
        var item = kop.closest('.psvk-accordion-item');
        var body = item && item.querySelector('.psvk-accordion-body');
        var open = kop.getAttribute('aria-expanded') === 'true';
        kop.setAttribute('aria-expanded', open ? 'false' : 'true');
        if (body) body.hidden = open;
      });
    });
  }

  function probeer() { start(document.getElementById('psvk-app')); }
  document.addEventListener('psvk:ready', function (e) { start(e.detail && e.detail.root); });
  probeer();
  new MutationObserver(probeer).observe(document.documentElement, { childList: true, subtree: true });
})();
