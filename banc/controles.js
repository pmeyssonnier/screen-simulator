/* Contrôles de rendu exécutés DANS la page testée (fonction sérialisée par Playwright :
   elle ne doit rien utiliser d'extérieur à elle-même).
   Renvoie des mesures brutes ; le classement échec / avertissement se fait dans simu.js. */
'use strict';

function controlesDansLaPage(opt) {
  const doc = document.documentElement;
  // Tout se mesure dans le repère VISUEL de la racine, pas avec window.innerWidth :
  //  - sur mobile, quand la page déborde, Chrome dézoome et innerWidth grandit avec elle ;
  //  - une page sous « zoom » CSS (html { zoom: .9 }) annonce scrollWidth ET clientWidth
  //    divisés par ce zoom : seul leur rapport dit s'il y a débordement.
  const cadre = doc.getBoundingClientRect();
  const vw = Math.round(cadre.width) || opt.largeur;
  // La réduction initiale du navigateur est distincte du zoom CSS.
  const echelleVisuelle = opt.tactile && window.visualViewport ? Math.min(1, window.visualViewport.scale) : 1;
  const viewportInadapte = opt.tactile && vw > opt.largeur + 1;
  const zoomRacine = doc.clientWidth ? cadre.width / doc.clientWidth : 1;
  // Taille de police réellement affichée (le zoom CSS ne change pas la valeur calculée).
  const police = (el) => parseFloat(getComputedStyle(el).fontSize) * (el.currentCSSZoom || 1);

  const decrire = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cls = (el.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
    if (cls.length) s += '.' + cls.join('.');
    const txt = (el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || '')
      .trim().replace(/\s+/g, ' ').slice(0, 30);
    return txt ? s + ' « ' + txt + ' »' : s;
  };

  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility !== 'visible') return false;
    // L'opacité ne s'hérite pas dans le style calculé de l'enfant.
    for (let p = el; p; p = p.parentElement) {
      const style = getComputedStyle(p);
      if (style.display === 'none' || Number(style.opacity) === 0 || style.contentVisibility === 'hidden') return false;
    }
    // Hors de la page (menus repliés hors écran, « sr-only »…) : ignoré.
    if (r.bottom + window.scrollY < 0 || r.right + window.scrollX < 0) return false;
    return true;
  };

  // Un ancêtre qui rogne ou fait défiler horizontalement absorbe le dépassement de ses enfants.
  const rogne = (el) => {
    for (let p = el.parentElement; p && p !== document.body && p !== doc; p = p.parentElement) {
      if (getComputedStyle(p).overflowX !== 'visible') return true;
    }
    return false;
  };

  // Masqué visuellement mais lu par les lecteurs d'écran (« sr-only », lien d'évitement) :
  // rien à toucher du doigt, donc pas une cible tactile.
  const masque = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 1.5 && r.height <= 1.5) return true;
    const cs = getComputedStyle(el);
    return /^(absolute|fixed)$/.test(cs.position) &&
      (/^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(cs.clip) || cs.clipPath === 'inset(50%)');
  };

  // 1. Débordement horizontal de la page.
  const deborde = doc.scrollWidth > doc.clientWidth + 1;
  const largeurPage = Math.round(doc.scrollWidth * zoomRacine);
  const fautifs = [];
  if (deborde) {
    const depasse = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > cadre.right + 1 || r.left < cadre.left - 1); };
    for (const el of document.body.querySelectorAll('*')) {
      if (!depasse(el) || !visible(el) || rogne(el)) continue;
      // On ne garde que l'élément le plus profond : c'est lui la cause, pas ses conteneurs.
      if ([...el.children].some((c) => depasse(c) && visible(c))) continue;
      const r = el.getBoundingClientRect();
      fautifs.push({ el: decrire(el), depassement: Math.round(Math.max(r.right - cadre.right, cadre.left - r.left)) });
    }
    fautifs.sort((a, b) => b.depassement - a.depassement);
  }

  // 2. Cibles tactiles trop petites.
  const cibles = [];
  if (opt.tactile) {
    const sel = 'a[href], button, select, textarea, summary, input:not([type=hidden]), [role=button], [role=link], [role=tab], [onclick]';
    for (const el of document.querySelectorAll(sel)) {
      if (!visible(el) || el.disabled) continue;
      // Lien au fil du texte : exception prévue par WCAG 2.5.8.
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.parentElement &&
          el.parentElement.innerText.trim().length > el.innerText.trim().length) continue;
      let r = el.getBoundingClientRect();
      // Case à cocher / bouton radio : la zone utile est celle du libellé associé.
      if (el.tagName === 'INPUT' && /^(checkbox|radio)$/.test(el.type)) {
        const lab = el.closest('label') || (el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]'));
        if (lab) r = lab.getBoundingClientRect();
        else if (masque(el)) continue;
      } else if (masque(el)) continue;
      const largeur = r.width * echelleVisuelle, hauteur = r.height * echelleVisuelle;
      const min = Math.min(largeur, hauteur);
      if (min < opt.cibleConseillee) {
        cibles.push({ el: decrire(el), l: Math.round(largeur), h: Math.round(hauteur), critique: min < opt.cibleMinimale });
      }
    }
  }

  // 3. Texte trop petit.
  const petits = new Map();
  const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const p = n.parentElement;
    if (!p || /^(SCRIPT|STYLE|NOSCRIPT|OPTION)$/.test(p.tagName) || petits.has(p) || !visible(p)) continue;
    const taille = police(p) * echelleVisuelle;
    if (taille < opt.texteMinimal) petits.set(p, { el: decrire(p), taille: Math.round(taille * 10) / 10 });
  }

  // 4. Champs de saisie sous 16 px : Safari iOS zoome la page à la prise de focus.
  const champsZoom = [];
  if (opt.ios) {
    for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=range]):not([type=color]), select, textarea')) {
      if (!visible(el)) continue;
      const taille = police(el);
      if (taille < 15.95) champsZoom.push({ el: decrire(el), taille: Math.round(taille * 10) / 10 });
    }
  }

  // 5. Balise <meta name="viewport">.
  const meta = document.querySelector('meta[name=viewport]');
  const contenu = meta ? (meta.getAttribute('content') || '') : null;

  return {
    largeurFenetre: vw,
    largeurEcran: opt.largeur,
    echelleVisuelle,
    viewportInadapte,
    hauteurFenetre: window.innerHeight,
    largeurPage,
    hauteurPage: doc.scrollHeight,
    deborde,
    fautifs: fautifs.slice(0, 8),
    cibles: cibles.slice(0, 40),
    ciblesTotal: cibles.length,
    ciblesCritiques: cibles.filter((c) => c.critique).length,
    petits: [...petits.values()].slice(0, 20),
    petitsTotal: petits.size,
    champsZoom: champsZoom.slice(0, 20),
    champsZoomTotal: champsZoom.length,
    viewport: contenu,
    zoomBloque: contenu !== null && /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0*)?\s*(,|$)/i.test(contenu),
  };
}

module.exports = { controlesDansLaPage };
