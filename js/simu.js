/* Simulateur d'écrans — logique de la page. Script classique (pas de module) pour que la
   page s'ouvre aussi en double-clic (file://). Lit le catalogue global APPAREILS. */
/* global APPAREILS */
(function () {
  'use strict';

  var CLE = 'simulateur-ecrans';
  var TITRES = { gsm: 'GSM', tablette: 'Tablettes', pc: 'PC', libre: 'Tailles libres' };
  var $ = function (id) { return document.getElementById(id); };

  var etat = {
    url: '',
    sel: APPAREILS.filter(function (a) { return a.defaut && a.type !== 'pc'; }).map(function (a) { return a.id; }),
    libres: [],            // [{ w, h }]
    paysage: false,
    zoom: 'auto',
    nav: false,
    relais: false,
    relaisAdresse: 'http://localhost:8081',
    types: { gsm: true, tablette: true, pc: true },
    os: '',
    q: '',
    volet: true
  };

  var adresseRejetee = '';
  var selectionInitiale = etat.sel.slice();

  /* ---------- Mémoire : adresse de la page (partageable) puis stockage local ---------- */
  function charger() {
    adresseRejetee = '';
    try {
      var m = JSON.parse(localStorage.getItem(CLE) || 'null');
      if (m && typeof m === 'object') {
        ['url', 'paysage', 'zoom', 'nav', 'volet', 'relais', 'relaisAdresse'].forEach(function (k) { if (k in m) etat[k] = m[k]; });
        if (Array.isArray(m.sel)) etat.sel = m.sel;
        if (Array.isArray(m.libres)) etat.libres = m.libres;
      }
    } catch (e) { /* stockage indisponible */ }
    var p = new URLSearchParams(location.hash.slice(1));
    var partage = ['url', 'a', 'sens', 'zoom', 'nav', 'volet', 'relais', 'relaisAdresse'].some(function (k) { return p.has(k); });
    if (partage) {
      // Un lien constitue une configuration complète, indépendante du destinataire.
      // Les anciens liens sans réglage explicite retrouvent les valeurs par défaut.
      etat.url = p.get('url') || '';
      etat.sel = selectionInitiale.slice();
      etat.libres = [];
      etat.paysage = p.get('sens') === 'paysage';
      etat.zoom = p.get('zoom') || 'auto';
      etat.nav = p.get('nav') === '1';
      etat.volet = p.get('volet') !== '0';
      etat.relais = p.get('relais') === '1';
      etat.relaisAdresse = p.get('relaisAdresse') || 'http://localhost:8081';
      if (p.has('a')) {
        etat.sel = [];
        p.get('a').split(',').forEach(function (x) {
          var t = /^(\d{3,4})x(\d{3,4})$/.exec(x);
          if (t) etat.libres.push({ w: +t[1], h: +t[2] }); else etat.sel.push(x);
        });
      }
    }
    if (typeof etat.url !== 'string' || (etat.url && !adresseValide(etat.url))) {
      adresseRejetee = typeof etat.url === 'string' ? etat.url : '(valeur non textuelle)';
      etat.url = '';
    }
    etat.paysage = etat.paysage === true;
    etat.nav = etat.nav === true;
    etat.relais = etat.relais === true;
    etat.relaisAdresse = normaliserRelais(etat.relaisAdresse) || 'http://localhost:8081';
    etat.volet = etat.volet !== false;
    if ((typeof etat.zoom !== 'string' && typeof etat.zoom !== 'number') ||
        ['auto', '1', '0.75', '0.5', '0.33', '0.25'].indexOf(String(etat.zoom)) === -1) etat.zoom = 'auto';
    etat.zoom = String(etat.zoom);
    etat.sel = etat.sel.filter(function (id, i, ids) {
      return typeof id === 'string' && ids.indexOf(id) === i && APPAREILS.some(function (a) { return a.id === id; });
    });
    etat.libres = etat.libres.filter(function (l, i, libres) {
      return l && Number.isInteger(l.w) && Number.isInteger(l.h) && l.w >= 200 && l.h >= 200 && l.w <= 5000 && l.h <= 5000 &&
        libres.findIndex(function (autre) { return autre && autre.w === l.w && autre.h === l.h; }) === i;
    });
  }

  function memoriser() {
    try {
      localStorage.setItem(CLE, JSON.stringify({ url: etat.url, sel: etat.sel, libres: etat.libres, paysage: etat.paysage, zoom: etat.zoom, nav: etat.nav, volet: etat.volet, relais: etat.relais, relaisAdresse: etat.relaisAdresse }));
    } catch (e) { /* idem */ }
    var p = new URLSearchParams();
    p.set('url', etat.url);
    var a = etat.sel.concat(etat.libres.map(function (l) { return l.w + 'x' + l.h; }));
    p.set('a', a.join(','));
    p.set('sens', etat.paysage ? 'paysage' : 'portrait');
    p.set('zoom', etat.zoom);
    p.set('nav', etat.nav ? '1' : '0');
    p.set('volet', etat.volet ? '1' : '0');
    p.set('relais', etat.relais ? '1' : '0');
    p.set('relaisAdresse', etat.relaisAdresse);
    history.replaceState(null, '', '#' + p.toString());
  }

  /* ---------- Appareils affichés ---------- */
  function parId(id) { return APPAREILS.filter(function (a) { return a.id === id; })[0]; }

  function choisis() {
    var out = APPAREILS.filter(function (a) { return etat.sel.indexOf(a.id) !== -1; });
    etat.libres.forEach(function (l) {
      out.push({ id: l.w + 'x' + l.h, marque: 'Libre', modele: l.w + ' × ' + l.h, type: 'libre', w: l.w, h: l.h, dpr: 1, libre: true });
    });
    return out;
  }

  /* Taille du cadre selon l'orientation et l'option « barres du navigateur ». */
  function taille(a) {
    var pivote = etat.paysage && a.type !== 'pc' && !a.libre;
    var h = (etat.nav && a.hNav && !pivote) ? a.hNav : a.h;
    return pivote ? { w: a.h, h: a.w } : { w: a.w, h: h };
  }

  function echelle(t) {
    if (etat.zoom !== 'auto') return Number(etat.zoom);
    var scene = $('scene');
    var z = Math.min(1, (scene.clientHeight - 110) / t.h, (scene.clientWidth - 70) / t.w);
    return Math.max(0.2, z);
  }

  /* ---------- Adresse ---------- */
  function adresseValide(u) {
    try { return /^(https?|file):$/.test(new URL(u).protocol); } catch (e) { return false; }
  }

  function normaliser(saisie) {
    var u = saisie.trim();
    if (!u) return '';
    u = u.replace(/^"(.*)"$/, '$1');
    // Chemin de fichier collé tel quel (C:\\dossier\\page.html, /home/moi/page.html) → file://
    if (/^[a-z]:[\\/]/i.test(u)) u = 'file:///' + u.replace(/\\/g, '/');
    else if (/^\/[^/]/.test(u)) u = 'file://' + u;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) {
      u = (/^(localhost|127\.|192\.168\.|10\.|\[::1\])/i.test(u) ? 'http://' : 'https://') + u;
    }
    return adresseValide(u) ? u : '';
  }

  // Le relais fourni écoute en HTTP sur la boucle locale IPv4, à la racine.
  function normaliserRelais(saisie) {
    if (typeof saisie !== 'string') return '';
    try {
      var u = new URL(normaliser(saisie));
      if (u.protocol !== 'http:' || ['localhost', '127.0.0.1'].indexOf(u.hostname) === -1 ||
          u.username || u.password || u.pathname !== '/' || u.search || u.hash || u.port === '0') return '';
      return u.origin;
    } catch (e) { return ''; }
  }

  function urlApercu() {
    if (!etat.relais || !etat.url) return etat.url;
    var u = new URL(etat.url);
    return etat.relaisAdresse + u.pathname + u.search + u.hash;
  }

  function rendreRelais() {
    $('relais').checked = etat.relais;
    $('relais-panneau').hidden = !etat.relais;
    $('relais-adresse').value = etat.relaisAdresse;
    var cible = etat.url && new URL(etat.url);
    var disponible = cible && /^https?:$/.test(cible.protocol);
    // Une chaîne entre apostrophes échappées reste littérale dans PowerShell,
    // même si l'URL contient &, $, des accents graves ou des apostrophes.
    var commande = disponible ? "node banc/servir.js '" + cible.href.replace(/'/g, "''") + "' " +
      (new URL(etat.relaisAdresse).port || '80') : '';
    $('relais-commande').value = commande;
    $('relais-copier').disabled = !commande;
    $('relais-message').textContent = disponible ?
      'Dans PowerShell, depuis le dossier screen-simulator, lancez la commande ci-dessous puis cliquez sur Recharger. Si vous changez de site ou de port, arrêtez le précédent relais avec Ctrl+C et relancez la commande.' :
      'Saisissez une adresse http:// ou https:// dans le champ du site, puis cliquez sur Afficher pour préparer le relais.';
    $('relais-copie').textContent = '';
  }

  function message() {
    if (adresseRejetee) return 'Adresse enregistrée ou partagée invalide. Saisissez une adresse http://, https:// ou file://, puis « Afficher ».';
    if (!choisis().length) return 'Cochez un ou plusieurs appareils dans le volet « Appareils ».';
    if (!etat.url) return 'Saisissez l\'adresse de la page à tester, puis « Afficher ».';
    if (etat.relais && !/^https?:$/.test(new URL(etat.url).protocol)) return 'Le relais accepte uniquement une adresse http:// ou https://. Désactivez « Relais local » pour ouvrir un fichier local.';
    var u = new URL(urlApercu());
    if (u.protocol === 'file:' && location.protocol !== 'file:') {
      return 'Un fichier local ne peut s\'afficher que si le simulateur est lui-même ouvert en local (double-clic sur index.html).';
    }
    if (location.protocol === 'https:' && u.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname)) {
      return 'Cette adresse est en http:// alors que le simulateur est servi en https:// : le navigateur la bloquera. Utilisez une adresse https://, ou ouvrez le simulateur en local.';
    }
    return '';
  }

  /* ---------- Rendu de la scène (les cadres existants sont conservés : pas de rechargement) ---------- */
  var cadres = {};   // id -> { fig, ecran, iframe, mesure, src }

  function creerCadre(a) {
    var fig = document.createElement('figure');
    fig.className = 'appareil';
    fig.dataset.type = a.type;
    var cap = document.createElement('figcaption');
    var titre = document.createElement('span');
    titre.className = 'titre';
    titre.textContent = a.libre ? 'Taille libre' : a.marque + ' ' + a.modele;
    var mesure = document.createElement('span');
    mesure.className = 'mesure';
    var fermer = document.createElement('button');
    fermer.type = 'button';
    fermer.className = 'fermer';
    fermer.textContent = '×';
    fermer.setAttribute('aria-label', 'Retirer ' + titre.textContent);
    fermer.addEventListener('click', function () { retirer(a.id); });
    cap.append(titre, mesure, fermer);
    var chassis = document.createElement('div');
    chassis.className = 'chassis';
    var ecran = document.createElement('div');
    ecran.className = 'ecran';
    var iframe = document.createElement('iframe');
    iframe.title = 'Aperçu ' + titre.textContent;
    // Sans « allow-top-navigation » : la page testée ne peut pas remplacer le simulateur.
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads');
    ecran.append(iframe);
    chassis.append(ecran);
    fig.append(cap, chassis);
    return { fig: fig, ecran: ecran, iframe: iframe, mesure: mesure, src: '' };
  }

  function rendreScene() {
    var scene = $('scene');
    var liste = choisis();
    var msg = message();
    var montrer = msg ? [] : liste;
    var vus = {};
    montrer.forEach(function (a, index) {
      vus[a.id] = true;
      var c = cadres[a.id] || (cadres[a.id] = creerCadre(a));
      var t = taille(a), z = echelle(t);
      c.iframe.style.width = t.w + 'px';
      c.iframe.style.height = t.h + 'px';
      c.iframe.style.transform = 'scale(' + z + ')';
      c.ecran.style.width = Math.round(t.w * z) + 'px';
      c.ecran.style.height = Math.round(t.h * z) + 'px';
      c.mesure.textContent = t.w + ' × ' + t.h + (a.dpr && !a.libre ? ' · @' + a.dpr : '') + ' · ' + Math.round(z * 100) + ' %';
      var source = urlApercu();
      if (c.src !== source || c.cible !== etat.url) { c.src = source; c.cible = etat.url; c.iframe.src = source; }
      // Déplacer une iframe attachée recharge son document : insérer seulement les nouveaux cadres.
      if (c.fig.parentNode !== scene) {
        var suivant = montrer.slice(index + 1).map(function (b) { return cadres[b.id]; })
          .find(function (cadre) { return cadre && cadre.fig.parentNode === scene; });
        scene.insertBefore(c.fig, suivant ? suivant.fig : null);
      }
    });
    Object.keys(cadres).forEach(function (id) {
      if (!vus[id]) { cadres[id].fig.remove(); delete cadres[id]; }
    });
    $('vide').textContent = msg;
<<<<<<< Updated upstream
    $('aide-cadre').hidden = Boolean(msg) || !montrer.length;
    // Même origine : « allow-same-origin » + « allow-scripts » ne protègent plus le simulateur.
    // (En file://, chaque document a une origine opaque : pas concerné.)
    $('alerte-origine').hidden = Boolean(msg) || !montrer.length || location.protocol === 'file:' ||
      new URL(etat.url).origin !== location.origin;
=======
    $('aide-cadre').hidden = Boolean(msg) || !montrer.length || etat.relais;
>>>>>>> Stashed changes
    $('compte').textContent = liste.length + (liste.length > 1 ? ' appareils' : ' appareil');
  }

  /* ---------- Volet : liste filtrée ---------- */
  function sansAccent(s) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

  function rendreListe() {
    var boite = $('liste');
    boite.textContent = '';
    var q = sansAccent(etat.q.trim());
    var total = 0;
    ['gsm', 'tablette', 'pc'].forEach(function (type) {
      if (!etat.types[type]) return;
      var lot = APPAREILS.filter(function (a) {
        if (a.type !== type || (etat.os && a.os !== etat.os)) return false;
        return !q || sansAccent(a.marque + ' ' + a.modele + ' ' + a.w + 'x' + a.h + ' ' + a.w + ' ' + (a.pouces || '')).indexOf(q) !== -1;
      });
      if (!lot.length) return;
      total += lot.length;
      var h = document.createElement('h2');
      h.textContent = TITRES[type];
      boite.append(h);
      lot.forEach(function (a) {
        var lab = document.createElement('label');
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = etat.sel.indexOf(a.id) !== -1;
        cb.addEventListener('change', function () {
          if (cb.checked) etat.sel.push(a.id); else etat.sel = etat.sel.filter(function (x) { return x !== a.id; });
          appliquer(false);
        });
        var nom = document.createElement('span');
        nom.className = 'nom';
        nom.textContent = (a.marque === 'PC' ? '' : a.marque + ' ') + a.modele;
        nom.title = nom.textContent;
        var dim = document.createElement('span');
        dim.className = 'dim';
        dim.textContent = a.w + ' × ' + a.h;
        lab.append(cb, nom, dim);
        boite.append(lab);
      });
    });
    if (!total) {
      var p = document.createElement('p');
      p.className = 'rien';
      p.textContent = 'Aucun appareil ne correspond à ces filtres.';
      boite.append(p);
    }
  }

  function retirer(id) {
    etat.sel = etat.sel.filter(function (x) { return x !== id; });
    etat.libres = etat.libres.filter(function (l) { return l.w + 'x' + l.h !== id; });
    appliquer(true);
  }

  /* ---------- Synchronisation des commandes ---------- */
  function rendreCommandes() {
    $('url').value = adresseRejetee || etat.url;
    $('b-portrait').setAttribute('aria-pressed', String(!etat.paysage));
    $('b-paysage').setAttribute('aria-pressed', String(etat.paysage));
    $('zoom').value = String(etat.zoom);
    $('nav').checked = etat.nav;
    $('volet').hidden = !etat.volet;
    $('b-volet').setAttribute('aria-expanded', String(etat.volet));
    rendreRelais();
  }

  function appliquer(avecListe) {
    memoriser();
    rendreCommandes();
    if (avecListe) rendreListe();
    rendreScene();
  }

  /* ---------- Événements ---------- */
  function brancher() {
    $('form-url').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var u = normaliser($('url').value);
      if (!u && $('url').value.trim()) { $('url').setCustomValidity('Adresse non reconnue (http://, https:// ou file://).'); $('url').reportValidity(); return; }
      adresseRejetee = '';
      etat.url = u;
      appliquer(false);
    });
    $('url').addEventListener('input', function () { $('url').setCustomValidity(''); });
    $('relais').addEventListener('change', function () { etat.relais = $('relais').checked; appliquer(false); });
    $('b-activer-relais').addEventListener('click', function () {
      etat.relais = true; appliquer(false); $('relais-adresse').focus();
    });
    $('form-relais').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var adresse = normaliserRelais($('relais-adresse').value);
      if (!adresse) {
        $('relais-adresse').setCustomValidity('Utilisez http://localhost:PORT ou http://127.0.0.1:PORT, sans chemin ni identifiants.');
        $('relais-adresse').reportValidity(); return;
      }
      etat.relaisAdresse = adresse;
      appliquer(false);
    });
    $('relais-adresse').addEventListener('input', function () { $('relais-adresse').setCustomValidity(''); });
    $('relais-copier').addEventListener('click', function () {
      var champ = $('relais-commande');
      function selectionner() {
        champ.focus(); champ.select();
        $('relais-copie').textContent = 'Commande sélectionnée : copiez-la avec Ctrl+C.';
      }
      if (!navigator.clipboard || !navigator.clipboard.writeText) { selectionner(); return; }
      navigator.clipboard.writeText(champ.value).then(function () {
        $('relais-copie').textContent = 'Commande copiée.';
      }, selectionner);
    });
    $('b-portrait').addEventListener('click', function () { etat.paysage = false; appliquer(false); });
    $('b-paysage').addEventListener('click', function () { etat.paysage = true; appliquer(false); });
    $('zoom').addEventListener('change', function () { etat.zoom = $('zoom').value; appliquer(false); });
    $('nav').addEventListener('change', function () { etat.nav = $('nav').checked; appliquer(false); });
    $('b-volet').addEventListener('click', function () { etat.volet = !etat.volet; appliquer(false); });
    $('b-recharger').addEventListener('click', function () {
      Object.keys(cadres).forEach(function (id) {
        // Une affectation de src avec #fragment peut rester dans le même document.
        // Le bouton explicite recrée le cadre pour garantir un vrai rechargement.
        var c = cadres[id], iframe = c.iframe.cloneNode(false);
        iframe.src = urlApercu();
        c.iframe.replaceWith(iframe);
        c.iframe = iframe;
      });
    });
    $('q').addEventListener('input', function () { etat.q = $('q').value; rendreListe(); });
    $('os').addEventListener('change', function () { etat.os = $('os').value; rendreListe(); });
    document.querySelectorAll('.puces button').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.dataset.type;
        etat.types[t] = !etat.types[t];
        b.setAttribute('aria-pressed', String(etat.types[t]));
        rendreListe();
      });
    });
    $('form-libre').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var w = Math.round(+$('lw').value), h = Math.round(+$('lh').value);
      if (!etat.libres.some(function (l) { return l.w === w && l.h === h; })) etat.libres.push({ w: w, h: h });
      $('lw').value = ''; $('lh').value = '';
      appliquer(false);
    });
    $('b-defaut').addEventListener('click', function () {
      // La même sélection qu'à la première ouverture (GSM et tablettes type, sans les PC).
      etat.sel = selectionInitiale.slice();
      appliquer(true);
    });
    $('b-vider').addEventListener('click', function () { etat.sel = []; etat.libres = []; appliquer(true); });
    window.addEventListener('hashchange', function () { charger(); appliquer(true); });
    window.addEventListener('resize', function () { if (etat.zoom === 'auto') rendreScene(); });
  }

  charger();
  brancher();
  appliquer(true);

  // Pour les tests et le débogage.
  window.Simulateur = { etat: etat, parId: parId, taille: taille, normaliser: normaliser };
})();
