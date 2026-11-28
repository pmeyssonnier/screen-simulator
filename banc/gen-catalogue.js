#!/usr/bin/env node
/* Régénère appareils.js (catalogue unique, lu par le simulateur ET par le banc).
   Source : les descripteurs d'appareils de Playwright (viewport, écran, densité,
   user-agent) pour la liste choisie ci-dessous, complétés d'entrées saisies à la
   main (iPad récents, PC…). Usage : node banc/gen-catalogue.js [--verifier] */
'use strict';
const fs = require('fs');
const path = require('path');
const { devices } = require('playwright');

// [nom Playwright, marque, type, os, pouces, sélection par défaut du banc]
const CHOIX = [
  ['iPhone SE (3rd gen)', 'Apple', 'gsm', 'ios', 4.7, true],
  ['iPhone 12 Mini', 'Apple', 'gsm', 'ios', 5.4],
  ['iPhone 13', 'Apple', 'gsm', 'ios', 6.1],
  ['iPhone 14', 'Apple', 'gsm', 'ios', 6.1],
  ['iPhone 14 Plus', 'Apple', 'gsm', 'ios', 6.7],
  ['iPhone 14 Pro Max', 'Apple', 'gsm', 'ios', 6.7],
  ['iPhone 15', 'Apple', 'gsm', 'ios', 6.1, true],
  ['iPhone 15 Pro Max', 'Apple', 'gsm', 'ios', 6.7],
  ['iPhone 16', 'Apple', 'gsm', 'ios', 6.1],
  ['iPhone 16 Pro', 'Apple', 'gsm', 'ios', 6.3],
  ['iPhone 16 Pro Max', 'Apple', 'gsm', 'ios', 6.9],
  ['iPhone 17', 'Apple', 'gsm', 'ios', 6.3],
  ['iPhone Air', 'Apple', 'gsm', 'ios', 6.5],
  ['iPhone 17 Pro Max', 'Apple', 'gsm', 'ios', 6.9, true],
  ['Galaxy S8', 'Samsung', 'gsm', 'android', 5.8],
  ['Galaxy S24', 'Samsung', 'gsm', 'android', 6.2, true],
  ['Galaxy A55', 'Samsung', 'gsm', 'android', 6.6],
  ['Galaxy Z Flip 7', 'Samsung', 'gsm', 'android', 6.9],
  ['Galaxy Z Fold 7 Cover', 'Samsung', 'gsm', 'android', 6.5],
  ['Galaxy Z Fold 7', 'Samsung', 'tablette', 'android', 8.0],
  ['Pixel 5', 'Google', 'gsm', 'android', 6.0],
  ['Pixel 7', 'Google', 'gsm', 'android', 6.3, true],
  ['Pixel 8', 'Google', 'gsm', 'android', 6.2],
  ['Pixel 9', 'Google', 'gsm', 'android', 6.3],
  ['Pixel 9 Pro XL', 'Google', 'gsm', 'android', 6.8],
  ['Pixel 10', 'Google', 'gsm', 'android', 6.3],
  ['Moto G4', 'Motorola', 'gsm', 'android', 5.5],
  ['Galaxy Tab S4', 'Samsung', 'tablette', 'android', 10.5],
  ['Galaxy Tab S9', 'Samsung', 'tablette', 'android', 11, true],
];

const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';

// Entrées saisies à la main : { id, marque, modele, type, os, w, h, dpr, pouces, defaut?, ua? }
// w × h = écran en pixels CSS, en portrait pour GSM / tablette, en paysage pour un PC.
// apres : identifiant derrière lequel ranger l'entrée (sinon en fin de liste).
const MANUEL = [
  // Galaxy S26 : dalle 1080 × 2340 comme le S24 (360 × 780 @3). S26 Ultra : dalle 1440 × 3120,
  // viewport relevé à 412 × 891 @3,5 — valeurs de sites de référence, à confirmer sur l'appareil
  // (window.innerWidth / devicePixelRatio) : elles varient avec le réglage « Zoom de l'écran ».
  { marque: 'Samsung', modele: 'Galaxy S26', type: 'gsm', os: 'android', w: 360, h: 780, dpr: 3, pouces: 6.3, ua: UA_ANDROID, apres: 'galaxy-s24' },
  { marque: 'Samsung', modele: 'Galaxy S26 Ultra', type: 'gsm', os: 'android', w: 412, h: 891, dpr: 3.5, pouces: 6.9, ua: UA_ANDROID, apres: 'galaxy-s26' },
  { marque: 'Xiaomi', modele: 'Redmi Note 13', type: 'gsm', os: 'android', w: 393, h: 873, dpr: 2.75, pouces: 6.67, ua: UA_ANDROID },
  { marque: 'Apple', modele: 'iPad mini (8,3")', type: 'tablette', os: 'ios', w: 744, h: 1133, dpr: 2, pouces: 8.3, defaut: true, ua: UA_IPAD },
  { marque: 'Apple', modele: 'iPad 9 (10,2")', type: 'tablette', os: 'ios', w: 810, h: 1080, dpr: 2, pouces: 10.2, ua: UA_IPAD },
  { marque: 'Apple', modele: 'iPad 10 / Air (10,9")', type: 'tablette', os: 'ios', w: 820, h: 1180, dpr: 2, pouces: 10.9, defaut: true, ua: UA_IPAD },
  { marque: 'Apple', modele: 'iPad Pro 11"', type: 'tablette', os: 'ios', w: 834, h: 1194, dpr: 2, pouces: 11, ua: UA_IPAD },
  { marque: 'Apple', modele: 'iPad Pro 12,9"', type: 'tablette', os: 'ios', w: 1024, h: 1366, dpr: 2, pouces: 12.9, ua: UA_IPAD },
  { marque: 'PC', modele: 'Portable HD (1366 × 768)', type: 'pc', os: 'windows', w: 1366, h: 768, dpr: 1, pouces: 15.6, defaut: true },
  { marque: 'PC', modele: 'Portable Full HD à 125 % (1536 × 864)', type: 'pc', os: 'windows', w: 1536, h: 864, dpr: 1.25, pouces: 15.6 },
  { marque: 'PC', modele: 'Écran Full HD (1920 × 1080)', type: 'pc', os: 'windows', w: 1920, h: 1080, dpr: 1, pouces: 24, defaut: true },
  { marque: 'PC', modele: 'Écran QHD (2560 × 1440)', type: 'pc', os: 'windows', w: 2560, h: 1440, dpr: 1, pouces: 27 },
  { marque: 'Apple', modele: 'MacBook Air 13"', type: 'pc', os: 'macos', w: 1440, h: 900, dpr: 2, pouces: 13.3 },
  { marque: 'Apple', modele: 'MacBook Pro 14"', type: 'pc', os: 'macos', w: 1512, h: 982, dpr: 2, pouces: 14.2 },
];

const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const liste = [];
for (const [nom, marque, type, os, pouces, defaut] of CHOIX) {
  const d = devices[nom];
  if (!d) throw new Error('Appareil absent de Playwright : ' + nom);
  const ecran = d.screen || d.viewport;
  const e = { id: slug(nom), marque, modele: nom, type, os, w: ecran.width, h: ecran.height, dpr: d.deviceScaleFactor, pouces };
  // Hauteur réellement visible dans le navigateur (barres d'adresse / d'outils déduites), si connue.
  if (d.screen && d.viewport.height < d.screen.height) e.hNav = d.viewport.height;
  if (defaut) e.defaut = true;
  e.ua = d.userAgent;
  liste.push(e);
}
for (const { apres, ...m } of MANUEL) {
  const e = { id: slug(m.marque === 'PC' ? 'pc ' + m.w + 'x' + m.h : m.modele), ...m };
  const i = apres ? liste.findIndex((x) => x.id === apres) : -1;
  if (apres && i < 0) throw new Error('« apres » inconnu : ' + apres);
  if (i >= 0) liste.splice(i + 1, 0, e); else liste.push(e);
}

const ids = new Set();
for (const e of liste) { if (ids.has(e.id)) throw new Error('Identifiant en double : ' + e.id); ids.add(e.id); }

const corps = liste.map((e) => '  ' + JSON.stringify(e)).join(',\n');
const src = `/* Catalogue des appareils — GÉNÉRÉ par banc/gen-catalogue.js, ne pas éditer à la main.
   w × h : écran en pixels CSS (portrait pour GSM / tablette, paysage pour PC) ;
   dpr : densité ; hNav : hauteur visible dans le navigateur (barres déduites) si connue ;
   defaut : fait partie de la sélection par défaut du banc. */
(function (racine) {
  'use strict';
  var APPAREILS = [
${corps}
  ];
  if (typeof module === 'object' && module.exports) module.exports = APPAREILS;
  else racine.APPAREILS = APPAREILS;
})(typeof self !== 'undefined' ? self : this);
`;
const fichier = path.join(__dirname, '..', 'appareils.js');
if (process.argv.includes('--verifier')) {
  // Sans rien écrire : le catalogue enregistré correspond-il à la version installée de Playwright ?
  if (fs.readFileSync(fichier, 'utf8') === src) console.log('appareils.js est à jour (' + liste.length + ' appareils).');
  else { console.error('appareils.js n\'est plus à jour : lancer « npm run catalogue ».'); process.exitCode = 1; }
} else {
  fs.writeFileSync(fichier, src);
  console.log(liste.length + ' appareils écrits dans appareils.js');
}
