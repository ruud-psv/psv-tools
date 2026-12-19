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
