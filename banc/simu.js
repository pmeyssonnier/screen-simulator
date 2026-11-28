#!/usr/bin/env node
/* Banc d'essai : ouvre une URL sur une série d'appareils émulés (viewport, densité,
   tactile, user-agent), prend une capture par appareil, lance les contrôles de rendu
   et écrit un rapport HTML + JSON.

   node banc/simu.js <url> [options]      —   node banc/simu.js --aide */
'use strict';
const fs = require('fs');
const path = require('path');
const APPAREILS = require('../appareils.js');
const { controlesDansLaPage } = require('./controles.js');
const { ecrireRapport } = require('./rapport.js');

const AIDE = `Usage : node banc/simu.js <url> [options]

Choix des appareils (sans option : la sélection par défaut du catalogue)
  --appareils "a,b"   identifiants ou morceaux de nom (« iphone 15, pixel »)
  --type gsm,tablette,pc
  --os ios,android,windows,macos
  --marque apple,samsung
  --tous              tout le catalogue
  --taille 400x800    taille libre (répétable par virgules : 400x800,1280x720)
  --liste             affiche le catalogue et s'arrête

Rendu
  --paysage           teste en paysage (GSM / tablettes) ; --les-deux : portrait ET paysage
  --navigateur        hauteur visible dans le navigateur (barres déduites) au lieu de l'écran entier
  --pleine-page       capture toute la hauteur de la page, pas seulement l'écran
  --attente 500       délai (ms) après le chargement avant capture et contrôles (défaut : 300 ; 0 = aucun)
  --sombre            émule le thème sombre

Sortie
  --sortie rapport    dossier du rapport (défaut : rapport/)
  --strict            code de sortie 1 si au moins un appareil est en échec
  --chromium /chemin  exécutable Chromium à utiliser (sinon celui de Playwright)`;

// Options sans valeur : elles ne doivent pas avaler l'argument suivant (« --strict https://site »).
const BOOLEENS = new Set(['tous', 'liste', 'paysage', 'les-deux', 'navigateur', 'pleine-page', 'sombre', 'strict', 'aide', 'help']);

// Options qui attendent une valeur.
const VALUEES = new Set(['appareils', 'type', 'os', 'marque', 'taille', 'attente', 'sortie', 'chromium']);

function lireArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const cle = a.slice(2);
    if (BOOLEENS.has(cle)) { o[cle] = true; continue; }
    // Une faute de frappe (« --pleinepage ») ne doit pas passer inaperçue.
    if (!VALUEES.has(cle)) throw new Error('Option inconnue : ' + a + ' (voir --aide).');
    const suivant = argv[i + 1];
    if (suivant === undefined || suivant.startsWith('--')) throw new Error('L\'option ' + a + ' attend une valeur.');
    o[cle] = suivant; i++;
  }
  if (o.attente !== undefined) {
    if (!/^\d{1,6}$/.test(o.attente)) throw new Error('Délai invalide « ' + o.attente + ' » (attendu : un nombre de millisecondes, par exemple 500).');
    o.attente = Number(o.attente);
  }
  return o;
}

const liste = (v) => String(v).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const sansAccent = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function choisirAppareils(o) {
  let sel = [];
  const filtre = o.type || o.os || o.marque;
  if (o.appareils) {
    for (const q of liste(o.appareils)) {
      const exact = APPAREILS.filter((a) => a.id === q);
      const trouve = exact.length ? exact
        : APPAREILS.filter((a) => sansAccent(a.marque + ' ' + a.modele + ' ' + a.id).includes(sansAccent(q)));
      if (!trouve.length) throw new Error('Aucun appareil ne correspond à « ' + q + ' » (voir --liste).');
      sel.push(...trouve);
    }
  } else if (o.tous || filtre) sel = APPAREILS.slice();
  else if (!o.taille) sel = APPAREILS.filter((a) => a.defaut);

  if (o.type) sel = sel.filter((a) => liste(o.type).includes(a.type));
  if (o.os) sel = sel.filter((a) => liste(o.os).includes(a.os));
  if (o.marque) sel = sel.filter((a) => liste(o.marque).includes(a.marque.toLowerCase()));

  if (o.taille) {
    for (const t of liste(o.taille)) {
      const m = /^(\d{2,5})x(\d{2,5})$/.exec(t);
      if (!m) throw new Error('Taille invalide « ' + t + ' » (attendu : 400x800).');
      const w = Number(m[1]), h = Number(m[2]);
      sel.push({ id: 'taille-' + w + 'x' + h, marque: 'Libre', modele: w + ' × ' + h, type: w < 600 ? 'gsm' : w < 1100 ? 'tablette' : 'pc', os: 'libre', w, h, dpr: 1, libre: true });
    }
  }
  return [...new Map(sel.map((a) => [a.id, a])).values()];
}

/* Un « essai » = un appareil dans une orientation. */
function essais(appareils, o) {
  const out = [];
  for (const a of appareils) {
    const pivotable = a.type !== 'pc' && !a.libre;
    const sens = !pivotable ? ['natif'] : o['les-deux'] ? ['portrait', 'paysage'] : [o.paysage ? 'paysage' : 'portrait'];
    for (const s of sens) {
      const h = (o.navigateur && a.hNav && s !== 'paysage') ? a.hNav : a.h;
      const [largeur, hauteur] = s === 'paysage' ? [a.h, a.w] : [a.w, h];
      out.push({ appareil: a, sens: s, largeur, hauteur, cle: a.id + (s === 'paysage' ? '-paysage' : '') });
    }
  }
  return out;
}

const SEUILS = { cibleConseillee: 44, cibleMinimale: 24, texteMinimal: 12 };

function classer(e) {
  const m = e.mesures;
  const echecs = [], avertissements = [];
  if (e.erreur) echecs.push('Chargement impossible : ' + e.erreur);
  if (e.statut && e.statut >= 400) echecs.push('Réponse HTTP ' + e.statut);
  if (m) {
    const mobile = e.appareil.type !== 'pc';
    if (m.deborde) echecs.push('Débordement horizontal : page de ' + m.largeurPage + ' px pour un écran de ' + m.largeurFenetre + ' px');
    if (mobile && m.viewport === null) echecs.push('Balise <meta name="viewport"> absente : la page s\'affiche en largeur « bureau » réduite');
    if (mobile && m.viewport !== null && m.viewportInadapte) echecs.push('Viewport inadapté : largeur de ' + m.largeurFenetre + ' px pour un écran de ' + e.largeur + ' px');
    if (m.ciblesCritiques) echecs.push(m.ciblesCritiques + ' cible(s) tactile(s) sous ' + SEUILS.cibleMinimale + ' px (minimum WCAG 2.2)');
    const moyennes = m.ciblesTotal - m.ciblesCritiques;
    if (moyennes) avertissements.push(moyennes + ' cible(s) tactile(s) sous ' + SEUILS.cibleConseillee + ' px (taille conseillée)');
    if (m.petitsTotal) avertissements.push(m.petitsTotal + ' texte(s) sous ' + SEUILS.texteMinimal + ' px');
    if (m.champsZoomTotal) avertissements.push(m.champsZoomTotal + ' champ(s) de saisie sous 16 px : Safari iOS zoomera à la saisie');
    if (mobile && m.zoomBloque) avertissements.push('Le zoom de l\'utilisateur est bloqué par la balise viewport');
  }
  if (e.console.length) avertissements.push(e.console.length + ' erreur(s) JavaScript / console');
  e.echecs = echecs;
  e.avertissements = avertissements;
  e.etat = echecs.length ? 'echec' : avertissements.length ? 'avert' : 'ok';
}

async function lancerEssai(navigateur, e, url, o, dossier) {
  const a = e.appareil;
  const mobile = a.type !== 'pc';
  const contexte = await navigateur.newContext({
    viewport: { width: e.largeur, height: e.hauteur },
    deviceScaleFactor: a.dpr,
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: o.sombre ? 'dark' : 'light',
    ...(a.ua ? { userAgent: a.ua } : {}),
  });
  const page = await contexte.newPage();
  e.console = [];
  page.on('pageerror', (err) => e.console.push(String(err.message || err).slice(0, 300)));
  page.on('console', (msg) => { if (msg.type() === 'error') e.console.push(msg.text().slice(0, 300)); });
  try {
    const rep = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    e.statut = rep ? rep.status() : null;
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(o.attente === undefined ? 300 : o.attente);
    e.mesures = await page.evaluate(controlesDansLaPage, { ...SEUILS, largeur: e.largeur, tactile: mobile, ios: a.os === 'ios' });
    e.capture = e.cle + '.jpg';
    await page.screenshot({ path: path.join(dossier, e.capture), type: 'jpeg', quality: 82, fullPage: Boolean(o['pleine-page']) });
  } catch (err) {
    e.erreur = String(err.message || err).split('\n')[0].slice(0, 300);
  } finally {
    await contexte.close();
  }
  classer(e);
}

async function enParallele(taches, n) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, taches.length) }, async () => {
    while (i < taches.length) await taches[i++]();
  }));
}

async function main() {
  const o = lireArgs(process.argv.slice(2));
  if (o.aide || o.help) { console.log(AIDE); return 0; }
  if (o.liste) {
    for (const a of APPAREILS) {
      console.log((a.defaut ? '* ' : '  ') + a.id.padEnd(24) + a.type.padEnd(9) + a.os.padEnd(8) + (a.w + ' × ' + a.h).padEnd(13) + '@' + String(a.dpr).padEnd(6) + a.marque + ' ' + a.modele);
    }
    console.log('\n* = sélection par défaut');
    return 0;
  }
  const url = o._[0];
  if (!url) { console.error(AIDE); return 2; }
  if (!/^(https?|file):\/\//.test(url)) throw new Error('URL attendue (http://, https:// ou file://) : ' + url);

  const lot = essais(choisirAppareils(o), o);
  if (!lot.length) throw new Error('Aucun appareil sélectionné.');

  const dossier = path.resolve(o.sortie || 'rapport');
  fs.mkdirSync(dossier, { recursive: true });

  const { chromium } = require('playwright');
  const exe = o.chromium || process.env.CHROMIUM_PATH;
  const navigateur = await chromium.launch(exe ? { executablePath: exe } : {});
  console.log(lot.length + ' essai(s) sur ' + url);
  try {
    await enParallele(lot.map((e) => async () => {
      await lancerEssai(navigateur, e, url, o, dossier);
      const signe = { ok: '✓', avert: '!', echec: '✗' }[e.etat];
      console.log(' ' + signe + ' ' + (e.appareil.marque + ' ' + e.appareil.modele).padEnd(44) + (e.largeur + ' × ' + e.hauteur).padEnd(13) +
        [...e.echecs, ...e.avertissements].join(' ; '));
    }), 4);
  } finally {
    await navigateur.close();
  }

  const fichier = ecrireRapport(dossier, { url, date: new Date(), options: o, seuils: SEUILS, essais: lot });
  const n = (etat) => lot.filter((e) => e.etat === etat).length;
  console.log('\n' + n('ok') + ' sans remarque, ' + n('avert') + ' avec avertissement, ' + n('echec') + ' en échec');
  console.log('Rapport : ' + fichier);
  return o.strict && n('echec') ? 1 : 0;
}

main().then((code) => { process.exitCode = code; }, (err) => { console.error('Erreur : ' + err.message); process.exitCode = 2; });
