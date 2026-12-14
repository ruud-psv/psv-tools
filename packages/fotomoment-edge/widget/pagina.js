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
