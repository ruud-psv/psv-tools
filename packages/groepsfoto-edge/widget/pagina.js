/* ============================================================
   Groepsfoto-kerstkaart — pagina-eigen JS (de loader zet de huisstijlset erbij).

   Praat alleen met het script op Bunny (zie packages/groepsfoto-edge).
   Hier staat geen enkele sleutel: de Turnstile site key is openbaar.
   ============================================================ */

var PSVK_GF = {
  /* Het adres van het Edge Script op Bunny (kerstkaart26), zonder / aan het eind. */
  script: 'https://kerstkaart26-qesy7.bunny.run',
  /* De sleutel van de campagne in PSV Tools (tabblad Campagnes). */
  campagne: 'kerstkaart-2026',
  turnstileSiteKey: '0x4AAAAAAGSEje6q0YHijq2a',
  /* Het kader met het AI-label dat over de kaart komt. De kaart krijgt precies
     de afmetingen van dit beeld. Bunny moet er CORS-headers op zetten (zie de
     README); anders valt de widget terug op een eigen label. */
  overlay: 'https://psveindhoven.b-cdn.net/kerstkaart2026/5463%2050%2B%20Mobiel%20kerstkaart%20-%20KAART%20layover.png',
  /* Alleen als de overlay niet laadt. */
  aiLabel: 'Gemaakt met AI',
  /* Hoeveel kaarten iemand per sessie mag maken. Hoeveel sessies iemand
     krijgt, stel je in Playable in (bijv. 4 sessies × 5 = 20 kaarten). */
  maxPerSessie: 5,
  /* Lange kant van de selfie; groter wordt hij niet, kleiner als de camera minder geeft. */
  selfieZijde: 1280,
  /* Eerst vaak kijken of de kaart klaar is, daarna rustiger: zo voelt een
     snelle kaart snel, en vragen veel fans tegelijk de helft minder. */
  pollMs: 1500,
  pollMsLater: 3000,
  pollSnelMs: 10000,
  maxWachtMs: 180000
};

(function () {
  var turnstileLaden = null;

  function laadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (turnstileLaden) return turnstileLaden;
    turnstileLaden = new Promise(function (klaar, mis) {
      var s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.onload = function () { klaar(window.turnstile); };
      s.onerror = function () { turnstileLaden = null; mis(new Error('turnstile')); };
      document.head.appendChild(s);
    });
    return turnstileLaden;
  }

  function wacht(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function laadBeeld(src) {
    return new Promise(function (klaar, mis) {
      var img = new Image();
      img.onload = function () { klaar(img); };
      img.onerror = function () { mis(new Error('beeld')); };
      img.src = src;
    });
  }

  /* Alleen de camera: geen upload, zodat er geen bestaande foto van een
     ander in kan, en elke selfie dezelfde opbouw heeft (3:4, gezicht in het
     kader). Wat in beeld is, wordt het beeld: het midden in 3:4, verkleind tot
     hooguit 1024px en opnieuw als JPEG, zonder metadata. Het spiegelbeeld is
     alleen voor het scherm; het model krijgt de foto zoals de camera hem ziet. */
  function vraagCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.reject({ melding: 'Je browser kan hier de camera niet gebruiken. Open deze pagina in Safari of Chrome.' });
    }
    return navigator.mediaDevices.getUserMedia({
      /* Zo hoog mogelijk vragen: telefoons geven vaak een liggend beeld, en de
         staande uitsnede daaruit wordt anders klein. */
      video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1920 } },
      audio: false
    }).catch(function (err) {
      var naam = err && err.name;
      if (naam === 'NotAllowedError' || naam === 'SecurityError') {
        throw { melding: 'Je gaf geen toestemming voor de camera. Sta de camera toe in je browser en probeer het opnieuw.' };
      }
      if (naam === 'NotFoundError' || naam === 'OverconstrainedError') {
        throw { melding: 'We vinden geen camera. Maak je kaart op je telefoon.' };
      }
      if (naam === 'NotReadableError') {
        throw { melding: 'Je camera is bezet door een andere app. Sluit die en probeer het opnieuw.' };
      }
      throw { melding: 'De camera start niet. Probeer het opnieuw of open de pagina in Safari of Chrome.' };
    });
  }

  function legVast(video) {
    var vb = video.videoWidth;
    var vh = video.videoHeight;
    var cw = vb;
    var ch = vh;
    if (vb / vh > 3 / 4) cw = Math.round(vh * 3 / 4);
    else ch = Math.round(vb * 4 / 3);
    var schaal = Math.min(1, PSVK_GF.selfieZijde / ch);
    var c = document.createElement('canvas');
    c.width = Math.round(cw * schaal);
    c.height = Math.round(ch * schaal);
    c.getContext('2d').drawImage(video, (vb - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, c.width, c.height);
    /* Handig bij het testen: hoe groot het camerabeeld en de selfie waren. */
    try { console.info('[psvk] selfie ' + c.width + 'x' + c.height + ' uit camerabeeld ' + vb + 'x' + vh); } catch (e) {}
    return c.toDataURL('image/jpeg', 0.92);
  }

  function api(pad, init) {
    var url = PSVK_GF.script + '/groepsfoto/' + encodeURIComponent(PSVK_GF.campagne) + '/' + pad;
    return fetch(url, init).catch(function () {
      throw { melding: 'Geen verbinding. Controleer je internet en probeer het opnieuw.' };
    });
  }

  function leesFout(res) {
    return res.json().catch(function () { return {}; }).then(function (b) {
      throw { melding: (b && b.melding) || 'Er ging iets mis. Probeer het opnieuw.', code: b && b.code };
    });
  }

  /* Laadt de overlay één keer. Met crossOrigin, zodat het canvas daarna nog
     als bestand te downloaden is; zonder CORS-headers geeft dit null. */
  var overlayLaden = null;
  function laadOverlay() {
    if (!PSVK_GF.overlay) return Promise.resolve(null);
    if (!overlayLaden) {
      overlayLaden = new Promise(function (klaar) {
        var img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = function () { klaar(img); };
        img.onerror = function () {
          try { console.warn('[psvk] overlay laadt niet (CORS?): ' + PSVK_GF.overlay); } catch (e) {}
          overlayLaden = null;
          klaar(null);
        };
        img.src = PSVK_GF.overlay;
      });
    }
    return overlayLaden;
  }

  /* De kaart: de foto vult het formaat van de overlay (het midden, als de
     verhouding iets afwijkt) en de overlay komt eroverheen. Zonder overlay:
     de foto in de verhouding van de gekozen foto, met een eigen AI-label. */
  function tekenKaart(canvas, foto, verhouding, overlay) {
    var fb = foto.naturalWidth;
    var fh = foto.naturalHeight;
    var doel = overlay ? overlay.naturalWidth / overlay.naturalHeight : verhouding || fb / fh;
    var sb = fb;
    var sh = fh;
    if (Math.abs(fb / fh - doel) > 0.005) {
      if (fb / fh > doel) sb = Math.round(fh * doel);
      else sh = Math.round(fb / doel);
    }
    if (overlay) {
      canvas.width = overlay.naturalWidth;
      canvas.height = overlay.naturalHeight;
    } else {
      var schaal = Math.min(1, 2048 / Math.max(sb, sh));
      canvas.width = Math.round(sb * schaal);
      canvas.height = Math.round(sh * schaal);
    }
    var b = canvas.width;
    var h = canvas.height;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(foto, (fb - sb) / 2, (fh - sh) / 2, sb, sh, 0, 0, b, h);

    if (overlay) {
      ctx.drawImage(overlay, 0, 0, b, h);
      return;
    }
    var grootte = Math.max(12, Math.round(Math.min(b, h) * 0.028));
    ctx.font = '400 ' + grootte + 'px "PSV Sans", Arial, sans-serif';
    var lw = ctx.measureText(PSVK_GF.aiLabel).width + grootte * 1.4;
    var lh = grootte * 1.9;
    var marge = grootte;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(b - lw - marge, h - lh - marge, lw, lh);
    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.fillText(PSVK_GF.aiLabel, b - lw - marge + grootte * 0.7, h - lh / 2 - marge);
  }

  /* Aantal gemaakte kaarten in deze sessie (deze tab), per campagne. */
  function sessieSleutel() { return 'psvk-gf-kaarten-' + PSVK_GF.campagne; }
  function aantalInSessie() {
    try { return Number(window.sessionStorage.getItem(sessieSleutel())) || 0; } catch (e) { return 0; }
  }
  var aantalZonderOpslag = 0;
  function telKaart() {
    aantalZonderOpslag += 1;
    try {
      window.sessionStorage.setItem(sessieSleutel(), String(aantalInSessie() + 1));
    } catch (e) {}
  }
  function kaartenGemaakt() { return Math.max(aantalInSessie(), aantalZonderOpslag); }

  function start(root) {
    if (root.getAttribute('data-psvk-gf') === 'aan') return;
    var form = root.querySelector('#psvk-gf-form');
    if (!form) return;
    root.setAttribute('data-psvk-gf', 'aan');

    var el = function (id) { return root.querySelector('#' + id); };
    var fotoStap = el('psvk-gf-foto-stap');
    var fotoKeuzes = el('psvk-gf-fotos');
    var cameraVak = el('psvk-gf-camera');
    var video = el('psvk-gf-video');
    var startKnop = el('psvk-gf-start');
    var snapKnop = el('psvk-gf-snap');
    var opnieuwFoto = el('psvk-gf-retake');
    var selfieVak = el('psvk-gf-selfie');
    var selfieImg = el('psvk-gf-selfie-img');
    var akkoord = el('psvk-gf-ok');
    var knop = el('psvk-gf-go');
    var bericht = el('psvk-gf-message');
    var plek = el('psvk-gf-placeholder');
    var bezigVak = el('psvk-gf-busy');
    var bezigTekst = el('psvk-gf-busy-text');
    var canvas = el('psvk-gf-canvas');
    var klaarVak = el('psvk-gf-done');
    var download = el('psvk-gf-download');
    var deel = el('psvk-gf-share');
    var opnieuw = el('psvk-gf-again');

    var selfie = null;
    var gekozenFoto = null;
    /* Verhouding (breedte / hoogte) per foto-id, voor de kaart. */
    var verhoudingen = {};
    var gesloten = false;
    var token = '';
    var widget = null;
    var bezig = false;


    function toon(tekst) {
      bericht.textContent = tekst;
      bericht.hidden = !tekst;
    }

    function werkKnopBij() {
      knop.disabled = bezig || gesloten || opMaximum() || !selfie || !gekozenFoto || !akkoord.checked || !token;
    }

    /* Nummers voor de zichtbare stappen: zonder fotokeuze begint het bij de selfie. */
    function nummer() {
      var n = 0;
      Array.prototype.forEach.call(form.querySelectorAll('.psvk-gf-step'), function (stap) {
        var nr = stap.querySelector('.psvk-gf-nr');
        if (!nr) return;
        if (stap.hidden) { nr.textContent = ''; return; }
        n += 1;
        nr.textContent = n + '. ';
      });
    }

    function kiesFoto(id) {
      gekozenFoto = id;
      Array.prototype.forEach.call(fotoKeuzes.children, function (knopFoto) {
        var aan = knopFoto.getAttribute('data-foto') === id;
        knopFoto.setAttribute('aria-checked', aan ? 'true' : 'false');
        knopFoto.tabIndex = aan ? 0 : -1;
      });
      werkKnopBij();
    }

    /* De foto's van de campagne ophalen; de voorbeelden komen als blob,
       want het script geeft ze alleen aan de campagnepagina. */
    function laadFotos() {
      return api('fotos').then(function (res) {
        return res.ok ? res.json() : leesFout(res);
      }).then(function (b) {
        if (!b.actief) {
          gesloten = true;
          toon('Deze actie is gesloten. Bedankt voor je interesse!');
        }
        fotoKeuzes.textContent = '';
        b.fotos.forEach(function (f) {
          if (f.breedte > 0 && f.hoogte > 0) verhoudingen[f.id] = f.breedte / f.hoogte;
          var k = document.createElement('button');
          k.type = 'button';
          k.className = 'psvk-gf-foto';
          k.setAttribute('role', 'radio');
          k.setAttribute('data-foto', f.id);
          k.setAttribute('aria-label', f.label);
          var img = document.createElement('img');
          img.alt = '';
          k.appendChild(img);
          k.addEventListener('click', function () { kiesFoto(f.id); });
          fotoKeuzes.appendChild(k);
          api('foto/' + encodeURIComponent(f.id)).then(function (res) {
            return res.ok ? res.blob() : null;
          }).then(function (blob) {
            if (blob) img.src = URL.createObjectURL(blob);
          }).catch(function () {});
        });
        fotoStap.hidden = b.fotos.length < 2;
        nummer();
        if (b.fotos.length) kiesFoto(b.fotos[0].id);
      }).catch(function (err) {
        toon((err && err.melding) || 'De actie kon niet worden geladen. Ververs de pagina.');
      });
    }

    /* Pijltjestoetsen binnen de fotokeuze, zoals bij keuzerondjes. */
    fotoKeuzes.addEventListener('keydown', function (e) {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.key) < 0) return;
      var knoppen = Array.prototype.slice.call(fotoKeuzes.children);
      var i = knoppen.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      var stap = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
      var volgende = knoppen[(i + stap + knoppen.length) % knoppen.length];
      kiesFoto(volgende.getAttribute('data-foto'));
      volgende.focus();
    });

    function zetTurnstile() {
      laadTurnstile().then(function (ts) {
        var vak = el('psvk-gf-turnstile');
        if (widget !== null) { ts.reset(widget); return; }
        widget = ts.render(vak, {
          sitekey: PSVK_GF.turnstileSiteKey,
          language: 'nl',
          callback: function (t) {
            token = t;
            werkKnopBij();
            if (wachtOpToken && !bezig) maak();
          },
          'expired-callback': function () { token = ''; werkKnopBij(); },
          'error-callback': function () { token = ''; werkKnopBij(); }
        });
      }).catch(function () {
        toon('De beveiligingscontrole laadt niet. Ververs de pagina of probeer een andere browser.');
      });
    }

    var stroom = null;

    function stopCamera() {
      if (stroom) stroom.getTracks().forEach(function (t) { t.stop(); });
      stroom = null;
      video.srcObject = null;
      cameraVak.hidden = true;
      snapKnop.hidden = true;
    }

    function startCamera() {
      toon('');
      startKnop.disabled = true;
      vraagCamera().then(function (s) {
        stroom = s;
        video.srcObject = s;
        cameraVak.hidden = false;
        selfieVak.hidden = true;
        startKnop.hidden = true;
        opnieuwFoto.hidden = true;
        snapKnop.hidden = false;
        /* Even wachten tot de camera belichting en scherpte heeft ingeregeld. */
        snapKnop.disabled = true;
        setTimeout(function () { snapKnop.disabled = false; }, 1200);
        return video.play();
      }).catch(function (err) {
        stopCamera();
        startKnop.hidden = false;
        toon((err && err.melding) || 'De camera start niet. Probeer het opnieuw.');
      }).then(function () {
        startKnop.disabled = false;
      });
    }

    startKnop.addEventListener('click', startCamera);
    opnieuwFoto.addEventListener('click', function () {
      selfie = null;
      werkKnopBij();
      startCamera();
    });

    snapKnop.addEventListener('click', function () {
      if (!stroom || !video.videoWidth) return;
      selfie = legVast(video);
      stopCamera();
      selfieImg.src = selfie;
      selfieVak.hidden = false;
      opnieuwFoto.hidden = false;
      werkKnopBij();
    });

    /* Camera uit zodra de pagina niet meer in beeld is. */
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && stroom) {
        stopCamera();
        if (!selfie) startKnop.hidden = false;
        else opnieuwFoto.hidden = false;
      }
    });

    akkoord.addEventListener('change', werkKnopBij);

    var podium = el('psvk-gf-stage');
    var foutVak = el('psvk-gf-error');
    var foutTekst = el('psvk-gf-error-tekst');
    var opnieuwProberen = el('psvk-gf-retry');
    var nieuweSelfie = el('psvk-gf-newselfie');
    function zetFase(fase) {
      podium.classList.toggle('psvk-gf-stage-klaar', fase === 'klaar');
      foutVak.hidden = fase !== 'fout';
      plek.hidden = fase !== 'leeg';
      bezigVak.hidden = fase !== 'bezig';
      canvas.hidden = fase !== 'klaar';
      klaarVak.hidden = fase !== 'klaar';
    }

    /* Fouten waarbij opnieuw proberen nu niet helpt. */
    var NIET_OPNIEUW = ['vol', 'te-vaak', 'gesloten', 'onbekend', 'herkomst'];
    var wachtOpToken = false;

    function inBeeld(element) {
      var r = element.getBoundingClientRect();
      if (r.top < 0 || r.bottom > (window.innerHeight || document.documentElement.clientHeight)) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    function toonFout(err) {
      var code = err && err.code;
      el('psvk-gf-error').querySelector('.psvk-gf-error-titel').textContent = 'Dat lukte niet';
      foutTekst.textContent = (err && err.melding) || 'Er ging iets mis bij het maken van je kaart. Probeer het opnieuw.';
      opnieuwProberen.hidden = NIET_OPNIEUW.indexOf(code) >= 0;
      opnieuwProberen.disabled = false;
      opnieuwProberen.textContent = 'Probeer opnieuw';
      nieuweSelfie.hidden = NIET_OPNIEUW.indexOf(code) >= 0;
      zetFase('fout');
      inBeeld(podium);
    }

    /* Opnieuw met dezelfde selfie en foto. Turnstile geeft per poging een
       nieuw token; is dat er nog niet, dan start het zodra het binnen is. */
    opnieuwProberen.addEventListener('click', function () {
      if (bezig || !selfie) return;
      if (token) { maak(); return; }
      wachtOpToken = true;
      opnieuwProberen.disabled = true;
      opnieuwProberen.textContent = 'Even wachten…';
    });

    nieuweSelfie.addEventListener('click', function () {
      zetFase('leeg');
      selfie = null;
      selfieVak.hidden = true;
      werkKnopBij();
      startCamera();
      cameraVak.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    /* De status van een kaart. Een tijdelijke fout (netwerk, drukte) is geen
       mislukte kaart: dan geeft dit null en kijkt de widget straks opnieuw.
       Alleen een onbekend of verlopen ticket is definitief. */
    function fetchStatus(ticket) {
      return api('status/' + ticket).then(function (res) {
        if (res.ok) return res.json();
        if (res.status === 404) return leesFout(res);
        return null;
      }, function () { return null; });
    }

    function opMaximum() {
      return PSVK_GF.maxPerSessie > 0 && kaartenGemaakt() >= PSVK_GF.maxPerSessie;
    }

    function toonMaximum() {
      foutTekst.textContent = 'Je hebt het maximum van ' + PSVK_GF.maxPerSessie +
        ' kaarten voor deze deelname bereikt. Download de kaarten die je wilt bewaren.';
      opnieuwProberen.hidden = true;
      nieuweSelfie.hidden = true;
      zetFase('fout');
      el('psvk-gf-error').querySelector('.psvk-gf-error-titel').textContent = 'Maximum bereikt';
    }

    function maak() {
      if (opMaximum()) { toonMaximum(); werkKnopBij(); return Promise.resolve(); }
      wachtOpToken = false;
      bezig = true;
      werkKnopBij();
      toon('');
      zetFase('bezig');
      inBeeld(podium);
      bezigTekst.textContent = 'Je kaart wordt gemaakt…';
      var gebruiktToken = token;
      var fotoVanKaart = gekozenFoto;
      token = '';

      return api('maak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selfie: selfie, toestemming: true, foto: gekozenFoto, turnstile: gebruiktToken })
      }).then(function (res) {
        return res.ok ? res.json() : leesFout(res);
      }).then(function (b) {
        var begin = Date.now();
        function peil() {
          if (Date.now() - begin > PSVK_GF.maxWachtMs) {
            throw { melding: 'Het duurt te lang. Probeer het over een paar minuten opnieuw.' };
          }
          var verstreken = Date.now() - begin;
          if (verstreken > 20000) bezigTekst.textContent = 'Bijna klaar…';
          var tussenpoos = verstreken < PSVK_GF.pollSnelMs ? PSVK_GF.pollMs : PSVK_GF.pollMsLater;
          return fetchStatus(b.ticket).then(function (s) {
            if (s && s.status === 'klaar') return b.ticket;
            if (s && s.status === 'mislukt') throw { melding: s.melding, code: s.code || 'mislukt' };
            /* Nog bezig, of een tijdelijke fout: gewoon opnieuw kijken. */
            return wacht(tussenpoos).then(peil);
          });
        }
        return wacht(PSVK_GF.pollMs).then(peil);
      }).then(function (ticket) {
        return api('beeld/' + ticket).then(function (res) {
          return res.ok ? res.blob() : leesFout(res);
        });
      }).then(function (blob) {
        var url = URL.createObjectURL(blob);
        var fonts = document.fonts && document.fonts.load
          ? document.fonts.load('400 32px "PSV Sans"').catch(function () {})
          : Promise.resolve();
        /* Bij het beeld hoort de foto die bij het maken gekozen was. */
        return Promise.all([laadBeeld(url), fonts, laadOverlay()]).then(function (r) {
          tekenKaart(canvas, r[0], verhoudingen[fotoVanKaart], r[2]);
          telKaart();
          URL.revokeObjectURL(url);
          zetFase('klaar');
          deel.hidden = !(navigator.canShare && window.File && navigator.canShare({
            files: [new File([new Blob()], 'kaart.jpg', { type: 'image/jpeg' })]
          }));
        });
      }).catch(function (err) {
        toonFout(err);
      }).then(function () {
        bezig = false;
        zetTurnstile();
        werkKnopBij();
      });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!knop.disabled) maak();
    });

    function alsBestand() {
      return new Promise(function (klaar) {
        canvas.toBlob(function (b) { klaar(b); }, 'image/jpeg', 0.92);
      });
    }

    download.addEventListener('click', function () {
      alsBestand().then(function (b) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(b);
        a.download = 'psv-kerstkaart.jpg';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
      });
    });

    deel.addEventListener('click', function () {
      alsBestand().then(function (b) {
        return navigator.share({
          files: [new File([b], 'psv-kerstkaart.jpg', { type: 'image/jpeg' })],
          title: 'Mijn PSV-kerstkaart'
        });
      }).catch(function () {});
    });

    opnieuw.addEventListener('click', function () {
      if (opMaximum()) { toonMaximum(); return; }
      zetFase('leeg');
      toon('');
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    zetFase('leeg');
    nummer();
    laadFotos();
    laadOverlay();
    zetTurnstile();
    werkKnopBij();
    if (opMaximum()) toonMaximum();
  }

  /* De huisstijlset kan zijn psvk:ready al gestuurd hebben voordat deze code draait,
     en Playable bouwt het blok soms opnieuw op. Daarom starten we ook zelf,
     en opnieuw zodra er een nieuw #psvk-app verschijnt. */
  function probeer() {
    var root = document.getElementById('psvk-app');
    if (root) start(root);
  }
  document.addEventListener('psvk:ready', function (e) { start(e.detail.root); });
  probeer();
  new MutationObserver(probeer).observe(document.documentElement, { childList: true, subtree: true });
})();
