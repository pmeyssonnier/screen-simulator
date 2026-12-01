/* Page de mesure : affiche les valeurs à reporter dans le catalogue (banc/gen-catalogue.js). */
(function () {
  'use strict';
  function arrondi(n) { return Math.round(n * 1000) / 1000; }

  function mesurer() {
    // Toujours exprimé en portrait, comme le catalogue (GSM / tablettes).
    var l = screen.width, h = screen.height;
    var portrait = { w: Math.min(l, h), h: Math.max(l, h) };
    var dpr = arrondi(window.devicePixelRatio);
    var lignes = [
      ['Écran (px CSS)', l + ' × ' + h],
      ['Fenêtre du navigateur', window.innerWidth + ' × ' + window.innerHeight],
      ['Densité (devicePixelRatio)', String(dpr).replace('.', ',')],
      ['Dalle (px physiques)', Math.round(l * dpr) + ' × ' + Math.round(h * dpr)],
      ['Tactile', navigator.maxTouchPoints > 0 ? 'oui' : 'non'],
      ['User-agent', navigator.userAgent]
    ];
    var dl = document.getElementById('valeurs');
    dl.textContent = '';
    lignes.forEach(function (x) {
      var div = document.createElement('div');
      var dt = document.createElement('dt'); dt.textContent = x[0];
      var dd = document.createElement('dd'); dd.textContent = x[1];
      if (x[0] === 'User-agent') { dd.className = 'ua'; div.className = 'bloc'; }
      div.append(dt, dd); dl.append(div);
    });
    var hNav = window.innerHeight < portrait.h && window.innerWidth === portrait.w ? ', hNav: ' + window.innerHeight : '';
    document.getElementById('ligne').textContent =
      "{ marque: '…', modele: '…', type: '" + (portrait.w >= 600 ? 'tablette' : 'gsm') + "', os: '…', w: " + portrait.w + ', h: ' + portrait.h + ', dpr: ' + dpr + hNav + ' },';
  }

  document.getElementById('copier').addEventListener('click', function () {
    var b = document.getElementById('copier');
    var texte = document.getElementById('ligne').textContent;
    (navigator.clipboard ? navigator.clipboard.writeText(texte) : Promise.reject()).then(
      function () { b.textContent = 'Copié'; },
      function () { b.textContent = 'Copie impossible : sélectionnez le texte'; });
  });
  window.addEventListener('resize', mesurer);
  mesurer();
})();
